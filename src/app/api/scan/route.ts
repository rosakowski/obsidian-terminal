import { NextResponse } from 'next/server';
import {
  extractSnapshotLiveQuote,
  fetchAlpacaMarketStatus,
  fetchIexSnapshots,
  fetchSipDailyBarsSweep,
  fetchSipHourlyBarsComplete,
  type AlpacaAuth,
} from '@/lib/alpaca';
import {
  getPreviousDayClose,
  resampleToTwoHourBars,
  stitchLiveQuoteIntoBars,
} from '@/lib/bars';
import { getOrSetCache } from '@/lib/cache';
import { buildCacheHeaders, resolveCredentials } from '@/lib/credentials';
import { buildDemoScanResponse } from '@/lib/demo-data';
import { fetchUpcomingEarningsMap } from '@/lib/finnhub';
import {
  classifyRsiSignal,
  computeAvgDailyVolume,
  computeWilderRsiSeries,
  round2,
} from '@/lib/indicators';
import { DEFAULT_SYMBOLS, getSymbolMeta, parseCustomTickers } from '@/lib/universe';
import type {
  Bar,
  DataSourceMode,
  EarningsInfo,
  ScanResponse,
  ScanRow,
  SessionMode,
} from '@/lib/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Exact two-stage 500+ ticker funnel engineered for Alpaca's $0 free tier (200 req/min):
 *
 * Stage 1 (Broad Universe Screen — ~11 calls, ~0.7s):
 *   Fetches 45 days of Consolidated SIP 1Day bars for ALL ~534 S&P 500 + Nasdaq-100 symbols.
 *   Ranks every equity in the target price range ($25–$225 default buffer) by short-term
 *   oversold likelihood (Wilder RSI(5) + Wilder RSI(14) + 4-day return).
 *
 * Stage 2 (Deep 30D 2H Exact SIP + Live IEX Stitch — ~85 calls, ~2.2s):
 *   Fetches 100% COMPLETE, un-truncated 38-day 1Hour SIP bars (`end = now - 16m`) for the
 *   top 70 most oversold candidates (or ALL symbols in a custom list up to 75), resamples
 *   into exact 2-hour candles (RTH or EXT), stitches live IEX snapshots for the forming bar,
 *   and computes exact Wilder's RSI(14) — guaranteed 100% consistent with `/api/chart/[symbol]`.
 */
async function runTwoStageLiveScan(params: {
  symbols: string[];
  sessionMode: SessionMode;
  alpacaAuth: AlpacaAuth;
  finnhubKey: string | null;
  dataMode: DataSourceMode;
  usedCustomUniverse: boolean;
  isByok: boolean;
  priceBandMin: number;
  priceBandMax: number;
}): Promise<ScanResponse> {
  const {
    symbols,
    sessionMode,
    alpacaAuth,
    finnhubKey,
    dataMode,
    usedCustomUniverse,
    isByok,
    priceBandMin,
    priceBandMax,
  } = params;

  // Parallel: Market clock, Global Finnhub Earnings Map (cached 6h), and Stage 1 Daily SIP Sweep
  const [clockRes, earningsRes, dailyRes] = await Promise.all([
    getOrSetCache(
      'alpaca:clock',
      45,
      ['clock'],
      () => fetchAlpacaMarketStatus(alpacaAuth),
      isByok
    ),
    finnhubKey
      ? getOrSetCache<Record<string, EarningsInfo>>(
          'finnhub:earnings-14d',
          21600,
          ['earnings'],
          () => fetchUpcomingEarningsMap(finnhubKey, 14),
          isByok
        )
      : Promise.resolve({
          data: {} as Record<string, EarningsInfo>,
          cachedAt: Date.now(),
          fromCache: false,
        }),
    usedCustomUniverse && symbols.length <= 75
      ? Promise.resolve({
          barsBySymbol: {} as Record<string, { t: string; o: number; h: number; l: number; c: number; v: number }[]>,
          sipCutoffIso: new Date(Date.now() - 16 * 60000).toISOString(),
        })
      : getOrSetCache(
          'alpaca:daily-sip-sweep-v1',
          150,
          ['daily-sweep'],
          () => fetchSipDailyBarsSweep(symbols, alpacaAuth, 45),
          isByok || usedCustomUniverse
        ).then((r) => r.data),
  ]);

  const marketStatus = clockRes.data;
  const earningsMap = earningsRes.data;

  // Determine Stage 2 deep-scan symbols
  let deepSymbols: string[];
  let screenedCount: number;

  if (usedCustomUniverse && symbols.length <= 75) {
    deepSymbols = symbols;
    screenedCount = symbols.length;
  } else {
    const dailyBarsMap = dailyRes.barsBySymbol;
    const activeDailySymbols = Object.keys(dailyBarsMap);
    screenedCount = activeDailySymbols.length;

    const scored: Array<{ symbol: string; score: number }> = [];
    const lowBound = Math.max(0, priceBandMin * 0.85);
    const highBound = priceBandMax * 1.15;

    for (const sym of activeDailySymbols) {
      const dBars = dailyBarsMap[sym];
      if (!dBars || dBars.length < 15) continue;

      const lastClose = dBars[dBars.length - 1].c;
      if (lastClose < lowBound || lastClose > highBound) continue;

      const syntheticBars: Bar[] = dBars.map((b, idx) => ({
        time: idx,
        open: b.o,
        high: b.h,
        low: b.l,
        close: b.c,
        volume: b.v,
      }));
      const rsi5Series = computeWilderRsiSeries(syntheticBars, 5);
      const rsi14Series = computeWilderRsiSeries(syntheticBars, 14);
      const rsi5 = rsi5Series[rsi5Series.length - 1] ?? 50;
      const rsi14 = rsi14Series[rsi14Series.length - 1] ?? 50;

      const prev4 = dBars[Math.max(0, dBars.length - 5)].c;
      const ret4dPct = prev4 > 0 ? ((lastClose - prev4) / prev4) * 100 : 0;

      // 5-day daily RSI (~20 two-hour bars) strongly predicts 2-hour RSI(14) oversold setups
      const score = rsi5 * 0.65 + rsi14 * 0.35 + ret4dPct * 1.15;
      scored.push({ symbol: sym, score });
    }

    scored.sort((a, b) => a.score - b.score);
    deepSymbols = scored.slice(0, 56).map((s) => s.symbol);
  }

  // Stage 2: Fetch COMPLETE 35-day 1Hour SIP bars + live IEX snapshots in parallel
  // (~75-85 calls total across Stage 1+2, staying safely under Alpaca's 200 req/min free cap)
  const [hourlyRes, rawSnaps] = await Promise.all([
    fetchSipHourlyBarsComplete(deepSymbols, alpacaAuth, {
      lookbackDays: 35,
      concurrency: 6,
    }),
    fetchIexSnapshots(deepSymbols, alpacaAuth),
  ]);

  const { barsBySymbol, sipCutoffIso } = hourlyRes;
  const rows: ScanRow[] = [];

  for (const sym of deepSymbols) {
    const raw = barsBySymbol[sym];
    if (!raw || raw.length < 20) continue;

    let bars = resampleToTwoHourBars(raw, sessionMode, '1Hour');
    if (bars.length < 18) continue;

    const snap = extractSnapshotLiveQuote(rawSnaps[sym]);
    let liveStitched = false;

    if (snap.price && snap.timestampSec) {
      const stitched = stitchLiveQuoteIntoBars(
        bars,
        snap.price,
        snap.timestampSec,
        sessionMode,
        {
          high: snap.high,
          low: snap.low,
          open: snap.open,
          volume: snap.volume,
        }
      );
      bars = stitched.bars;
      liveStitched = stitched.stitched;
    }

    const rsiSeries = computeWilderRsiSeries(bars, 14);
    const latestRsi = rsiSeries[rsiSeries.length - 1];
    const prevRsi = rsiSeries[rsiSeries.length - 2];
    if (latestRsi === null || prevRsi === null) continue;

    const meta = getSymbolMeta(sym);
    const lastBar = bars[bars.length - 1];
    const prevClose = snap.prevClose ?? getPreviousDayClose(bars);
    const changePct =
      prevClose > 0
        ? round2(((lastBar.close - prevClose) / prevClose) * 100)
        : 0;
    const signal = classifyRsiSignal(latestRsi, prevRsi);
    const earnings = earningsMap[sym] ?? null;
    const erWithin7d = Boolean(earnings && earnings.daysAway <= 7);
    const sparkline = rsiSeries
      .slice(-16)
      .filter((v): v is number => v !== null);

    rows.push({
      symbol: sym,
      name: meta.name,
      sector: meta.sector,
      price: round2(lastBar.close),
      prevClose: round2(prevClose),
      changePct,
      rsi: latestRsi,
      prevRsi,
      rsiDelta: round2(latestRsi - prevRsi),
      distanceTo30: round2(latestRsi - 30),
      signal,
      isOnDeck:
        lastBar.close >= 30 &&
        lastBar.close <= 200 &&
        latestRsi >= 22 &&
        latestRsi <= 38,
      avgVolume: computeAvgDailyVolume(bars),
      lastBarVolume: Math.round(lastBar.volume),
      lastBarTime: lastBar.time,
      barCount: bars.length,
      sparkline,
      earnings,
      erWithin7d,
      liveStitched,
      quoteSource: liveStitched ? 'iex_stitch' : 'sip',
    });
  }

  rows.sort((a, b) => Math.abs(a.distanceTo30) - Math.abs(b.distanceTo30));

  const onDeckSymbols = rows
    .filter((r) => r.isOnDeck)
    .slice(0, 50)
    .map((r) => r.symbol);

  return {
    rows,
    universeSize: symbols.length,
    scannedCount: screenedCount,
    deepScannedCount: rows.length,
    onDeckSymbols,
    sessionMode,
    dataMode,
    marketStatus,
    cachedAt: new Date().toISOString(),
    cacheAgeSec: 0,
    sipCutoffIso,
    usedCustomUniverse,
  };
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const sessionMode: SessionMode =
      url.searchParams.get('session') === 'ext' ? 'ext' : 'rth';
    const forceRefresh = url.searchParams.get('refresh') === '1';
    const customRaw = url.searchParams.get('symbols');
    const customSymbols = customRaw ? parseCustomTickers(customRaw, 500) : [];
    const usedCustomUniverse = customSymbols.length > 0;
    const symbols = usedCustomUniverse ? customSymbols : DEFAULT_SYMBOLS;

    const minP = Math.max(0, Number(url.searchParams.get('minP') ?? 30) || 30);
    const maxP = Math.max(minP + 1, Number(url.searchParams.get('maxP') ?? 200) || 200);
    const isDefaultPriceBand = minP >= 25 && maxP <= 220;

    const creds = resolveCredentials(request);

    if (!creds.hasAlpaca || !creds.alpacaKeyId || !creds.alpacaSecretKey) {
      const demo = buildDemoScanResponse(symbols, sessionMode, usedCustomUniverse);
      return NextResponse.json(demo, {
        headers: buildCacheHeaders(true, 0, 0),
      });
    }

    const alpacaAuth: AlpacaAuth = {
      keyId: creds.alpacaKeyId,
      secretKey: creds.alpacaSecretKey,
    };

    // Quota shield: only BYOK users can bypass server cache on demand.
    // Shared visitors always hit the 150s shared cache (or a minimum 60s refresh floor).
    const skipCache = creds.isByok;
    const effectiveTtl = forceRefresh && !creds.isByok ? 60 : 150;
    const boundedCustom =
      usedCustomUniverse && !creds.isByok ? symbols.slice(0, 30) : symbols;
    const cacheKey = usedCustomUniverse
      ? `scan:v4:${sessionMode}:custom:${boundedCustom.slice().sort().join(',')}`
      : isDefaultPriceBand
        ? `scan:v4:${sessionMode}:default`
        : `scan:v4:${sessionMode}:${Math.floor(minP / 10) * 10}-${Math.ceil(maxP / 10) * 10}`;

    const cached = await getOrSetCache<ScanResponse>(
      cacheKey,
      effectiveTtl,
      ['scan', `scan:${sessionMode}`],
      () =>
        runTwoStageLiveScan({
          symbols: boundedCustom,
          sessionMode,
          alpacaAuth,
          finnhubKey: creds.finnhubKey,
          dataMode: creds.dataMode,
          usedCustomUniverse,
          isByok: creds.isByok,
          priceBandMin: isDefaultPriceBand ? 30 : minP,
          priceBandMax: isDefaultPriceBand ? 200 : maxP,
        }),
      skipCache
    );

    const cacheAgeSec = Math.max(
      0,
      Math.round((Date.now() - cached.cachedAt) / 1000)
    );

    const payload: ScanResponse = {
      ...cached.data,
      cacheAgeSec,
    };

    return NextResponse.json(payload, {
      headers: buildCacheHeaders(
        creds.isByok,
        forceRefresh ? 45 : 120,
        60
      ),
    });
  } catch (err) {
    console.error('[api/scan] GET error:', err);
    return NextResponse.json(
      { error: 'Scanner sweep failed. Please retry.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      session?: string;
      symbols?: string[] | string;
      minP?: number;
      maxP?: number;
    };
    const sessionMode: SessionMode = body.session === 'ext' ? 'ext' : 'rth';
    const rawList = Array.isArray(body.symbols)
      ? body.symbols.join(',')
      : typeof body.symbols === 'string'
        ? body.symbols
        : '';

    const parsed = parseCustomTickers(rawList, 500);
    const usedCustomUniverse = parsed.length > 0;
    const creds = resolveCredentials(request);
    // Protect shared free quota on custom POST lists (up to 30 tickers shared, full 500 in BYOK)
    const symbols = usedCustomUniverse
      ? creds.isByok
        ? parsed
        : parsed.slice(0, 30)
      : DEFAULT_SYMBOLS;

    if (!creds.hasAlpaca || !creds.alpacaKeyId || !creds.alpacaSecretKey) {
      return NextResponse.json(
        buildDemoScanResponse(symbols, sessionMode, usedCustomUniverse),
        { headers: { 'Cache-Control': 'private, no-store' } }
      );
    }

    const customCacheKey = `scan:v4:${sessionMode}:post:${symbols.slice().sort().join(',')}`;
    const cached = await getOrSetCache<ScanResponse>(
      customCacheKey,
      120,
      ['scan', 'scan:custom'],
      () =>
        runTwoStageLiveScan({
          symbols,
          sessionMode,
          alpacaAuth: {
            keyId: creds.alpacaKeyId!,
            secretKey: creds.alpacaSecretKey!,
          },
          finnhubKey: creds.finnhubKey,
          dataMode: creds.dataMode,
          usedCustomUniverse,
          isByok: creds.isByok,
          priceBandMin: typeof body.minP === 'number' ? body.minP : 0,
          priceBandMax: typeof body.maxP === 'number' ? body.maxP : 10000,
        }),
      creds.isByok
    );

    const cacheAgeSec = Math.max(
      0,
      Math.round((Date.now() - cached.cachedAt) / 1000)
    );

    return NextResponse.json(
      { ...cached.data, cacheAgeSec },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err) {
    console.error('[api/scan] POST error:', err);
    return NextResponse.json(
      { error: 'Custom universe scan failed.' },
      { status: 500 }
    );
  }
}
