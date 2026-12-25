import {
  extractSnapshotLiveQuote,
  fetchAlpacaCalendar,
  fetchAlpacaMarketStatus,
  fetchIexSnapshots,
  fetchSip30MinBarsComplete,
  fetchSipDailyBarsSweep,
  type AlpacaAuth,
} from './alpaca';
import {
  getPreviousDayClose,
  resampleToTwoHourBars,
  stitchLiveQuoteIntoBars,
  type MarketCalendarMap,
} from './bars';
import { getOrSetCache } from './cache';
import type { ResolvedCredentials } from './credentials';
import { buildDemoChartResponse, buildDemoScanResponse } from './demo-data';
import { fetchFinnhubQuote, fetchUpcomingEarningsMap } from './finnhub';
import {
  classifyRsiSignal,
  computeAvgDailyVolume,
  computeBollingerBands,
  computeDonchianChannels,
  computeSessionVwap,
  computeWilderRsiSeries,
  computeWilderRsiWithState,
  round2,
} from './indicators';
import { peekCachedInsiderSummaries } from './insiders-cache';
import { getEtParts } from './market-hours';
import { DEFAULT_SYMBOLS, getSymbolMeta } from './universe';
import { fetchUpstreamJson } from './upstream-proxy';
import type {
  Bar,
  ChartResponse,
  DataSourceMode,
  EarningsInfo,
  ScanResponse,
  ScanRow,
  SessionMode,
} from './types';

export function getServerEnvCredentials(): ResolvedCredentials {
  const envAlpacaId = process.env.APCA_API_KEY_ID?.trim() || '';
  const envAlpacaSecret = process.env.APCA_API_SECRET_KEY?.trim() || '';
  const envFinnhub = process.env.FINNHUB_API_KEY?.trim() || '';
  const hasAlpaca = Boolean(envAlpacaId && envAlpacaSecret);
  const hasFinnhub = Boolean(envFinnhub);

  return {
    alpacaKeyId: hasAlpaca ? envAlpacaId : null,
    alpacaSecretKey: hasAlpaca ? envAlpacaSecret : null,
    finnhubKey: hasFinnhub ? envFinnhub : null,
    hasAlpaca,
    hasFinnhub,
    isByok: false,
    dataMode: hasAlpaca ? 'shared_live' : 'demo',
  };
}

async function getCachedCalendar(
  alpacaAuth: AlpacaAuth,
  isByok: boolean
): Promise<MarketCalendarMap> {
  const res = await getOrSetCache<MarketCalendarMap>(
    'alpaca:calendar-v1',
    86400,
    ['calendar'],
    () => fetchAlpacaCalendar(alpacaAuth),
    isByok
  );
  return res.data;
}

/**
 * Finds the official consolidated SIP previous trading day close from daily SIP bars
 * relative to the latest bar's Eastern date.
 */
function getSipPrevDailyClose(
  dailyBars: Array<{ t: string; c: number }> | undefined,
  lastBarTimeSec: number
): number | null {
  if (!dailyBars || dailyBars.length < 2) return null;
  const lastEtDate = getEtParts(new Date(lastBarTimeSec * 1000)).dateKey;
  for (let i = dailyBars.length - 1; i >= 0; i--) {
    const barEtDate = dailyBars[i].t.slice(0, 10);
    if (barEtDate < lastEtDate && dailyBars[i].c > 0) {
      return dailyBars[i].c;
    }
  }
  return null;
}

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

  const [clockRes, calendar, earningsRes, dailyRes] = await Promise.all([
    getOrSetCache(
      'alpaca:clock',
      45,
      ['clock'],
      () => fetchAlpacaMarketStatus(alpacaAuth),
      isByok
    ),
    getCachedCalendar(alpacaAuth, isByok),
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
          barsBySymbol: {} as Record<
            string,
            { t: string; o: number; h: number; l: number; c: number; v: number }[]
          >,
          sipCutoffIso: new Date(Date.now() - 16 * 60000).toISOString(),
        })
      : getOrSetCache(
          'alpaca:daily-sip-sweep-v2',
          150,
          ['daily-sweep'],
          () => fetchSipDailyBarsSweep(symbols, alpacaAuth, 45),
          isByok || usedCustomUniverse
        ).then((r) => r.data),
  ]);

  const marketStatus = clockRes.data;
  const earningsMap = earningsRes.data;
  const dailyBarsMap = dailyRes.barsBySymbol;

  let deepSymbols: string[];
  let screenedCount: number;

  if (usedCustomUniverse && symbols.length <= 75) {
    deepSymbols = symbols;
    screenedCount = symbols.length;
  } else {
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

      const score = rsi5 * 0.65 + rsi14 * 0.35 + ret4dPct * 1.15;
      scored.push({ symbol: sym, score });
    }

    scored.sort((a, b) => a.score - b.score);
    deepSymbols = scored.slice(0, 56).map((s) => s.symbol);
  }

  // Stage 2: Exact 30Min Consolidated SIP bars (~1.3 pages/ticker) + live IEX snapshots + cached 12h insider peek
  const [bars30Res, rawSnaps, cachedInsiders] = await Promise.all([
    fetchSip30MinBarsComplete(deepSymbols, alpacaAuth, {
      lookbackDays: 35,
      concurrency: 6,
    }),
    fetchIexSnapshots(deepSymbols, alpacaAuth),
    peekCachedInsiderSummaries(deepSymbols),
  ]);

  const { barsBySymbol, sipCutoffIso } = bars30Res;
  const rows: ScanRow[] = [];

  for (const sym of deepSymbols) {
    const raw = barsBySymbol[sym];
    if (!raw || raw.length < 20) continue;

    let bars = resampleToTwoHourBars(raw, sessionMode, calendar);
    if (bars.length < 18) continue;

    const snap = extractSnapshotLiveQuote(rawSnaps[sym]);
    let liveStitched = false;

    if (snap.price && snap.timestampSec) {
      const stitched = stitchLiveQuoteIntoBars(
        bars,
        snap.price,
        snap.timestampSec,
        sessionMode,
        calendar,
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

    const { series: rsiSeries, prevState: rsiState } = computeWilderRsiWithState(
      bars,
      14
    );
    const latestRsi = rsiSeries[rsiSeries.length - 1];
    const prevRsi = rsiSeries[rsiSeries.length - 2];
    if (latestRsi === null || prevRsi === null) continue;

    const meta = getSymbolMeta(sym);
    const lastBar = bars[bars.length - 1];

    // Prefer consolidated SIP official previous day's close over IEX-only prevDailyBar
    const prevClose =
      getSipPrevDailyClose(dailyBarsMap[sym], lastBar.time) ??
      getPreviousDayClose(bars) ??
      snap.prevClose ??
      lastBar.open;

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
      rsiState: rsiState ?? undefined,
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
      insiderSummary: cachedInsiders[sym],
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

export async function getCachedScan(options: {
  symbols?: string[];
  sessionMode?: SessionMode;
  minP?: number;
  maxP?: number;
  forceRefresh?: boolean;
  creds?: ResolvedCredentials;
}): Promise<ScanResponse> {
  const sessionMode: SessionMode = options.sessionMode === 'ext' ? 'ext' : 'rth';
  const creds = options.creds ?? getServerEnvCredentials();
  const customSymbols =
    options.symbols && options.symbols.length > 0 ? options.symbols : [];
  const usedCustomUniverse = customSymbols.length > 0;
  const boundedSymbols = usedCustomUniverse
    ? creds.isByok
      ? customSymbols
      : customSymbols.slice(0, 30)
    : DEFAULT_SYMBOLS;

  const minP = Math.max(0, options.minP ?? 30);
  const maxP = Math.max(minP + 1, options.maxP ?? 200);
  const isDefaultPriceBand = minP >= 25 && maxP <= 220;

  if (!creds.hasAlpaca || !creds.alpacaKeyId || !creds.alpacaSecretKey) {
    const upstreamKey = usedCustomUniverse
      ? `upstream:scan:${sessionMode}:custom:${boundedSymbols.slice().sort().join(',')}`
      : `upstream:scan:${sessionMode}:${minP}-${maxP}`;
    const proxied = await getOrSetCache<ScanResponse | null>(
      upstreamKey,
      90,
      ['scan', 'upstream'],
      () =>
        usedCustomUniverse
          ? fetchUpstreamJson<ScanResponse>('/api/scan', {
              method: 'POST',
              body: { session: sessionMode, symbols: boundedSymbols, minP, maxP },
            })
          : fetchUpstreamJson<ScanResponse>(
              `/api/scan?session=${sessionMode}&minP=${minP}&maxP=${maxP}`
            ),
      Boolean(options.forceRefresh)
    );
    if (proxied.data && Array.isArray(proxied.data.rows) && proxied.data.rows.length > 0) {
      return {
        ...proxied.data,
        cacheAgeSec: Math.max(0, Math.round((Date.now() - proxied.cachedAt) / 1000)),
      };
    }
    return buildDemoScanResponse(boundedSymbols, sessionMode, usedCustomUniverse);
  }

  const alpacaAuth: AlpacaAuth = {
    keyId: creds.alpacaKeyId,
    secretKey: creds.alpacaSecretKey,
  };

  const skipCache = creds.isByok;
  const effectiveTtl = options.forceRefresh && !creds.isByok ? 60 : 150;
  const cacheKey = usedCustomUniverse
    ? `scan:v5:${sessionMode}:custom:${boundedSymbols.slice().sort().join(',')}`
    : isDefaultPriceBand
      ? `scan:v5:${sessionMode}:default`
      : `scan:v5:${sessionMode}:${Math.floor(minP / 10) * 10}-${Math.ceil(maxP / 10) * 10}`;

  const cached = await getOrSetCache<ScanResponse>(
    cacheKey,
    effectiveTtl,
    ['scan', `scan:${sessionMode}`],
    () =>
      runTwoStageLiveScan({
        symbols: boundedSymbols,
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

  return {
    ...cached.data,
    cacheAgeSec: Math.max(0, Math.round((Date.now() - cached.cachedAt) / 1000)),
  };
}

export async function getCachedChart(options: {
  symbol: string;
  sessionMode?: SessionMode;
  creds?: ResolvedCredentials;
}): Promise<ChartResponse> {
  const symbol = options.symbol.trim().toUpperCase();
  const sessionMode: SessionMode = options.sessionMode === 'ext' ? 'ext' : 'rth';
  const creds = options.creds ?? getServerEnvCredentials();

  if (!creds.hasAlpaca || !creds.alpacaKeyId || !creds.alpacaSecretKey) {
    const proxied = await getOrSetCache<ChartResponse | null>(
      `upstream:chart:${symbol}:${sessionMode}`,
      25,
      ['chart', 'upstream'],
      () =>
        fetchUpstreamJson<ChartResponse>(
          `/api/chart/${encodeURIComponent(symbol)}?session=${sessionMode}`
        ),
      false
    );
    if (proxied.data && Array.isArray(proxied.data.bars) && proxied.data.bars.length > 0) {
      return proxied.data;
    }
    return buildDemoChartResponse(symbol, sessionMode);
  }

  const alpacaAuth: AlpacaAuth = {
    keyId: creds.alpacaKeyId,
    secretKey: creds.alpacaSecretKey,
  };

  const cached = await getOrSetCache<ChartResponse>(
    `chart:v5:${symbol}:${sessionMode}`,
    30,
    ['chart', `chart:${symbol}`],
    async () => {
      const [clockRes, calendar, sipRes, snaps] = await Promise.all([
        getOrSetCache(
          'alpaca:clock',
          45,
          ['clock'],
          () => fetchAlpacaMarketStatus(alpacaAuth),
          creds.isByok
        ),
        getCachedCalendar(alpacaAuth, creds.isByok),
        fetchSip30MinBarsComplete([symbol], alpacaAuth, {
          lookbackDays: 35,
          concurrency: 1,
        }),
        fetchIexSnapshots([symbol], alpacaAuth),
      ]);

      const meta = getSymbolMeta(symbol);
      const rawBars = sipRes.barsBySymbol[symbol] ?? [];
      let fullBars = resampleToTwoHourBars(rawBars, sessionMode, calendar);

      if (fullBars.length === 0) {
        return buildDemoChartResponse(symbol, sessionMode);
      }

      const iex = extractSnapshotLiveQuote(snaps[symbol]);
      const finnhubQuote =
        (!iex.price || !iex.timestampSec) && creds.finnhubKey
          ? await fetchFinnhubQuote(symbol, creds.finnhubKey)
          : null;
      let liveStitched = false;

      if (iex.price && iex.timestampSec) {
        const st = stitchLiveQuoteIntoBars(
          fullBars,
          iex.price,
          iex.timestampSec,
          sessionMode,
          calendar,
          {
            high: iex.high,
            low: iex.low,
            open: iex.open,
            volume: iex.volume,
          }
        );
        fullBars = st.bars;
        liveStitched = st.stitched;
      } else if (finnhubQuote && finnhubQuote.price > 0) {
        const st = stitchLiveQuoteIntoBars(
          fullBars,
          finnhubQuote.price,
          finnhubQuote.timestampSec,
          sessionMode,
          calendar,
          {
            high: finnhubQuote.price,
            low: finnhubQuote.price,
          }
        );
        fullBars = st.bars;
        liveStitched = st.stitched;
      }

      const fullRsi = computeWilderRsiSeries(fullBars, 14);
      const bb = computeBollingerBands(fullBars, 20, 2);
      const donchian = computeDonchianChannels(fullBars, 20);
      const vwap = computeSessionVwap(fullBars);

      const lastBarTime = fullBars[fullBars.length - 1].time;
      const cutoffSec = lastBarTime - 30 * 86400;
      const bars = fullBars.filter((b) => b.time >= cutoffSec);
      const firstTime = bars[0]?.time ?? 0;

      const rsi = fullBars
        .map((b, i) => ({ time: b.time, value: fullRsi[i] }))
        .filter(
          (p): p is { time: number; value: number } =>
            p.value !== null && p.time >= firstTime
        );

      const lastBar = bars[bars.length - 1];
      // Prefer consolidated SIP prior-day close (matches scanner table & official close)
      const prevClose =
        getPreviousDayClose(fullBars) ||
        finnhubQuote?.prevClose ||
        iex.prevClose ||
        lastBar?.open ||
        0;
      const changePct =
        prevClose > 0 && lastBar
          ? round2(((lastBar.close - prevClose) / prevClose) * 100)
          : 0;

      return {
        symbol,
        name: meta.name,
        sector: meta.sector,
        sessionMode,
        dataMode: creds.dataMode,
        marketStatus: clockRes.data,
        bars,
        rsi,
        bbUpper: bb.upper.filter((p) => p.time >= firstTime),
        bbMiddle: bb.middle.filter((p) => p.time >= firstTime),
        bbLower: bb.lower.filter((p) => p.time >= firstTime),
        donchianUpper: donchian.upper.filter((p) => p.time >= firstTime),
        donchianMiddle: donchian.middle.filter((p) => p.time >= firstTime),
        donchianLower: donchian.lower.filter((p) => p.time >= firstTime),
        vwap: vwap.filter((p) => p.time >= firstTime),
        latestPrice: round2(lastBar?.close ?? 0),
        prevClose: round2(prevClose),
        changePct,
        latestRsi: rsi[rsi.length - 1]?.value ?? null,
        prevRsi: rsi[rsi.length - 2]?.value ?? null,
        avgVolume: computeAvgDailyVolume(fullBars),
        liveStitched,
        sipCutoffIso: sipRes.sipCutoffIso,
        cachedAt: new Date().toISOString(),
      };
    },
    creds.isByok
  );

  return cached.data;
}
