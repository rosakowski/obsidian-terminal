import type { Metadata } from 'next';
import { cache, Suspense } from 'react';
import { ObsidianTerminalApp } from '@/components/ObsidianTerminalApp';
import { getPresetById } from '@/lib/presets';
import { getCachedChart, getCachedScan } from '@/lib/scanner-service';
import type { ChartResponse, ScanResponse, SessionMode } from '@/lib/types';

export const dynamic = 'force-dynamic';

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function firstParam(val: string | string[] | undefined): string {
  if (Array.isArray(val)) return val[0] ?? '';
  return val ?? '';
}

function cleanSymbol(raw: string): string {
  const sym = raw.trim().toUpperCase();
  return /^[A-Z]{1,5}([.-][A-Z])?$/.test(sym) ? sym : '';
}

const loadInitialServerData = cache(
  async (
    sessionParam: string,
    presetParam: string,
    symParam: string
  ): Promise<{
    initialScan: ScanResponse | null;
    initialChart: ChartResponse | null;
    activeSymbol: string;
  }> => {
    const sessionMode: SessionMode = sessionParam === 'ext' ? 'ext' : 'rth';
    const preset = getPresetById(presetParam);
    const requestedSym = cleanSymbol(symParam);

    let initialScan: ScanResponse | null = null;
    let initialChart: ChartResponse | null = null;

    try {
      initialScan = await getCachedScan({
        symbols: preset.symbols,
        sessionMode,
      });
    } catch (err) {
      console.error('[SSR] initial scan load failed:', err);
    }

    const activeSymbol =
      requestedSym ||
      initialScan?.rows.find((r) => r.price >= 30 && r.price <= 200)?.symbol ||
      initialScan?.rows[0]?.symbol ||
      '';

    if (activeSymbol) {
      try {
        initialChart = await getCachedChart({
          symbol: activeSymbol,
          sessionMode,
        });
      } catch (err) {
        console.error('[SSR] initial chart load failed:', err);
      }
    }

    return { initialScan, initialChart, activeSymbol };
  }
);

export async function generateMetadata({
  searchParams,
}: PageProps): Promise<Metadata> {
  const sp = await searchParams;
  const { initialScan, initialChart, activeSymbol } =
    await loadInitialServerData(
      firstParam(sp.session),
      firstParam(sp.preset),
      firstParam(sp.sym)
    );

  if (initialChart && activeSymbol) {
    const chgSign = initialChart.changePct >= 0 ? '+' : '';
    const rsiStr =
      initialChart.latestRsi !== null ? initialChart.latestRsi.toFixed(2) : '—';
    const vwapVal = initialChart.vwap[initialChart.vwap.length - 1]?.value;
    const bbUp = initialChart.bbUpper[initialChart.bbUpper.length - 1]?.value;
    const bbLo = initialChart.bbLower[initialChart.bbLower.length - 1]?.value;
    const topTargets = (initialScan?.rows ?? [])
      .filter((r) => r.price >= 30 && r.price <= 200)
      .slice(0, 5)
      .map((r) => `${r.symbol} ($${r.price.toFixed(2)}, RSI ${r.rsi.toFixed(2)})`)
      .join(', ');

    const title = `${initialChart.symbol} $${initialChart.latestPrice.toFixed(2)} (${chgSign}${initialChart.changePct.toFixed(2)}%) · 2H Wilder RSI(14) ${rsiStr} | Obsidian Terminal`;
    const description = `${initialChart.name} (${initialChart.symbol}) on a 30-day 2-hour chart (${initialChart.sessionMode === 'ext' ? 'Extended Hours' : 'Regular Hours'}): Price $${initialChart.latestPrice.toFixed(2)}, 14-period Wilder RSI(14) = ${rsiStr}${vwapVal ? `, VWAP $${vwapVal.toFixed(2)}` : ''}${bbLo && bbUp ? `, Bollinger(20,2) $${bbLo.toFixed(2)}–$${bbUp.toFixed(2)}` : ''}. Closest US equities to RSI 30: ${topTargets}.`;

    return {
      title,
      description,
      openGraph: { title, description, type: 'website' },
      twitter: { card: 'summary', title, description },
    };
  }

  return {
    title: 'Obsidian Terminal — 30-Day 2-Hour Wilder RSI(14) Oversold Scanner',
    description:
      'Live US equities scanner tracking liquid $30–$200 stocks near the 30 oversold level on 14-period Wilder RSI(14) using a 30-day 2-hour chart.',
  };
}

export default async function HomePage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const { initialScan, initialChart, activeSymbol } =
    await loadInitialServerData(
      firstParam(sp.session),
      firstParam(sp.preset),
      firstParam(sp.sym)
    );

  const lastBar = initialChart?.bars[initialChart.bars.length - 1];
  const lastVwap = initialChart?.vwap[initialChart.vwap.length - 1]?.value;
  const lastBbUp = initialChart?.bbUpper[initialChart.bbUpper.length - 1]?.value;
  const lastBbMid = initialChart?.bbMiddle[initialChart.bbMiddle.length - 1]?.value;
  const lastBbLo = initialChart?.bbLower[initialChart.bbLower.length - 1]?.value;
  const lastDcUp =
    initialChart?.donchianUpper[initialChart.donchianUpper.length - 1]?.value;
  const lastDcLo =
    initialChart?.donchianLower[initialChart.donchianLower.length - 1]?.value;

  const high30d =
    initialChart && initialChart.bars.length > 0
      ? Math.max(...initialChart.bars.map((b) => b.high))
      : null;
  const low30d =
    initialChart && initialChart.bars.length > 0
      ? Math.min(...initialChart.bars.map((b) => b.low))
      : null;

  return (
    <>
      {/* Semantic server-rendered snapshot for screen readers, link unfurlers, and AI web readers */}
      {initialChart && lastBar ? (
        <section
          aria-label="Active chart technical summary"
          className="sr-only"
        >
          <h1>
            Obsidian Terminal — {initialChart.symbol} ({initialChart.name}) 30-Day
            2-Hour 14-Period Wilder RSI(14) Technical Snapshot
          </h1>
          <p>
            Indicator Definition: 14-period Wilder smoothed RSI(14) evaluated on
            30-day 2-hour candlesticks ({initialChart.sessionMode === 'ext' ? 'Extended Hours 4:00–20:00 ET' : 'Regular Market Hours 9:30–16:00 ET'}), scanning for equities touching or crossing the 30 oversold line.
          </p>
          <ul>
            <li>Symbol: {initialChart.symbol} ({initialChart.name} — {initialChart.sector})</li>
            <li>Market Status: {initialChart.marketStatus.label}</li>
            <li>Latest Price: ${initialChart.latestPrice.toFixed(2)} ({initialChart.changePct >= 0 ? '+' : ''}{initialChart.changePct.toFixed(2)}% vs prev close ${initialChart.prevClose.toFixed(2)})</li>
            <li>14-Period Wilder RSI(14) on 2-Hour Chart: {initialChart.latestRsi !== null ? initialChart.latestRsi.toFixed(2) : 'N/A'} (previous 2H bar: {initialChart.prevRsi !== null ? initialChart.prevRsi.toFixed(2) : 'N/A'})</li>
            <li>Latest 2H Candle OHLCV: Open ${lastBar.open.toFixed(2)}, High ${lastBar.high.toFixed(2)}, Low ${lastBar.low.toFixed(2)}, Close ${lastBar.close.toFixed(2)}, Volume {lastBar.volume.toLocaleString()}</li>
            {high30d !== null && low30d !== null ? (
              <li>30-Day 2H Range: Low ${low30d.toFixed(2)} – High ${high30d.toFixed(2)}</li>
            ) : null}
            {lastVwap !== undefined ? (
              <li>Session VWAP: ${lastVwap.toFixed(2)}</li>
            ) : null}
            {lastBbLo !== undefined && lastBbMid !== undefined && lastBbUp !== undefined ? (
              <li>Bollinger Bands (20, 2): Lower ${lastBbLo.toFixed(2)}, Middle ${lastBbMid.toFixed(2)}, Upper ${lastBbUp.toFixed(2)}</li>
            ) : null}
            {lastDcLo !== undefined && lastDcUp !== undefined ? (
              <li>Donchian Channels (20): Lower ${lastDcLo.toFixed(2)}, Upper ${lastDcUp.toFixed(2)}</li>
            ) : null}
            <li>20-Day Average Daily Volume: {initialChart.avgVolume.toLocaleString()}</li>
            <li>Data Updated: {initialChart.cachedAt}</li>
          </ul>
        </section>
      ) : null}

      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-[#040507] font-mono text-xs text-[#00d4ff]">
            Loading Obsidian Terminal…
          </div>
        }
      >
        <ObsidianTerminalApp
          initialScanData={initialScan}
          initialChartData={initialChart}
          initialSymbol={activeSymbol}
        />
      </Suspense>
    </>
  );
}
