import { NextResponse } from 'next/server';
import {
  extractSnapshotLiveQuote,
  fetchAlpacaMarketStatus,
  fetchIexSnapshots,
  fetchSipHourlyBarsComplete,
} from '@/lib/alpaca';
import {
  getPreviousDayClose,
  resampleToTwoHourBars,
  stitchLiveQuoteIntoBars,
} from '@/lib/bars';
import { getOrSetCache } from '@/lib/cache';
import { buildCacheHeaders, resolveCredentials } from '@/lib/credentials';
import { buildDemoChartResponse } from '@/lib/demo-data';
import { fetchFinnhubQuote } from '@/lib/finnhub';
import {
  computeAvgDailyVolume,
  computeBollingerBands,
  computeDonchianChannels,
  computeSessionVwap,
  computeWilderRsiSeries,
  round2,
} from '@/lib/indicators';
import { getSymbolMeta } from '@/lib/universe';
import type { ChartResponse, SessionMode } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: Promise<{ symbol: string }> }
) {
  try {
    const { symbol: rawSym } = await context.params;
    const symbol = decodeURIComponent(rawSym || '')
      .trim()
      .toUpperCase();

    if (!symbol || !/^[A-Z]{1,5}([.-][A-Z])?$/.test(symbol)) {
      return NextResponse.json({ error: 'Invalid ticker symbol' }, { status: 400 });
    }

    const url = new URL(request.url);
    const sessionMode: SessionMode =
      url.searchParams.get('session') === 'ext' ? 'ext' : 'rth';

    const creds = resolveCredentials(request);

    if (!creds.hasAlpaca || !creds.alpacaKeyId || !creds.alpacaSecretKey) {
      return NextResponse.json(buildDemoChartResponse(symbol, sessionMode), {
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }

    const alpacaAuth = {
      keyId: creds.alpacaKeyId,
      secretKey: creds.alpacaSecretKey,
    };

    const cached = await getOrSetCache<ChartResponse>(
      `chart:v3:${symbol}:${sessionMode}`,
      45,
      ['chart', `chart:${symbol}`],
      async () => {
        const [clockRes, sipRes, snaps, finnhubQuote] = await Promise.all([
          getOrSetCache(
            'alpaca:clock',
            45,
            ['clock'],
            () => fetchAlpacaMarketStatus(alpacaAuth),
            creds.isByok
          ),
          fetchSipHourlyBarsComplete([symbol], alpacaAuth, {
            lookbackDays: 38,
            concurrency: 1,
          }),
          fetchIexSnapshots([symbol], alpacaAuth),
          creds.finnhubKey
            ? fetchFinnhubQuote(symbol, creds.finnhubKey)
            : Promise.resolve(null),
        ]);

        const meta = getSymbolMeta(symbol);
        const rawBars = sipRes.barsBySymbol[symbol] ?? [];
        let fullBars = resampleToTwoHourBars(rawBars, sessionMode, '1Hour');

        if (fullBars.length === 0) {
          return buildDemoChartResponse(symbol, sessionMode);
        }

        const iex = extractSnapshotLiveQuote(snaps[symbol]);
        let liveStitched = false;

        // Stitch freshest forming price (prefer Finnhub real-time quote if newer than IEX, else IEX)
        const useFinnhub =
          finnhubQuote &&
          finnhubQuote.price > 0 &&
          (!iex.timestampSec || finnhubQuote.timestampSec >= iex.timestampSec);

        if (useFinnhub && finnhubQuote) {
          const st = stitchLiveQuoteIntoBars(
            fullBars,
            finnhubQuote.price,
            finnhubQuote.timestampSec,
            sessionMode,
            {
              high: iex.high ?? finnhubQuote.price,
              low: iex.low ?? finnhubQuote.price,
              open: iex.open,
              volume: iex.volume,
            }
          );
          fullBars = st.bars;
          liveStitched = st.stitched;
        } else if (iex.price && iex.timestampSec) {
          const st = stitchLiveQuoteIntoBars(
            fullBars,
            iex.price,
            iex.timestampSec,
            sessionMode,
            {
              high: iex.high,
              low: iex.low,
              open: iex.open,
              volume: iex.volume,
            }
          );
          fullBars = st.bars;
          liveStitched = st.stitched;
        }

        // Compute exact Wilder's RSI(14) & overlays on full 48D warmup, then slice to 30D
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
        const prevClose =
          finnhubQuote?.prevClose ?? iex.prevClose ?? getPreviousDayClose(fullBars);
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

    return NextResponse.json(cached.data, {
      headers: buildCacheHeaders(creds.isByok, 30, 30),
    });
  } catch (err) {
    console.error('[api/chart] error:', err);
    return NextResponse.json(
      { error: 'Failed to load chart data' },
      { status: 500 }
    );
  }
}
