import type { Metadata } from 'next';
import { cache } from 'react';
import {
  ObsidianTerminalApp,
  type InitialChartSummary,
} from '@/components/ObsidianTerminalApp';
import { getPresetById } from '@/lib/presets';
import { getCachedChart, getCachedScan } from '@/lib/scanner-service';
import { REPO_URL, SITE_NAME, SITE_URL } from '@/lib/site';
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
    explicitSymbol: string;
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

    return {
      initialScan,
      initialChart,
      activeSymbol,
      explicitSymbol: requestedSym,
    };
  }
);

function buildChartSummary(chart: ChartResponse | null): InitialChartSummary | null {
  if (!chart) return null;
  const lastBar = chart.bars[chart.bars.length - 1] ?? null;
  const high30d =
    chart.bars.length > 0 ? Math.max(...chart.bars.map((b) => b.high)) : null;
  const low30d =
    chart.bars.length > 0 ? Math.min(...chart.bars.map((b) => b.low)) : null;

  return {
    symbol: chart.symbol,
    name: chart.name,
    sector: chart.sector,
    sessionMode: chart.sessionMode,
    marketStatusLabel: chart.marketStatus.label,
    latestPrice: chart.latestPrice,
    prevClose: chart.prevClose,
    changePct: chart.changePct,
    latestRsi: chart.latestRsi,
    prevRsi: chart.prevRsi,
    vwap: chart.vwap[chart.vwap.length - 1]?.value ?? null,
    bbLower: chart.bbLower[chart.bbLower.length - 1]?.value ?? null,
    bbMiddle: chart.bbMiddle[chart.bbMiddle.length - 1]?.value ?? null,
    bbUpper: chart.bbUpper[chart.bbUpper.length - 1]?.value ?? null,
    donchianLower: chart.donchianLower[chart.donchianLower.length - 1]?.value ?? null,
    donchianUpper: chart.donchianUpper[chart.donchianUpper.length - 1]?.value ?? null,
    low30d,
    high30d,
    avgVolume: chart.avgVolume,
    lastBar: lastBar
      ? {
          open: lastBar.open,
          high: lastBar.high,
          low: lastBar.low,
          close: lastBar.close,
          volume: lastBar.volume,
        }
      : null,
    cachedAt: chart.cachedAt,
  };
}

export async function generateMetadata({
  searchParams,
}: PageProps): Promise<Metadata> {
  const sp = await searchParams;
  const { initialScan, initialChart, activeSymbol, explicitSymbol } =
    await loadInitialServerData(
      firstParam(sp.session),
      firstParam(sp.preset),
      firstParam(sp.sym)
    );

  const topTargets = (initialScan?.rows ?? [])
    .filter((r) => r.price >= 30 && r.price <= 200)
    .slice(0, 5)
    .map((r) => `${r.symbol} ($${r.price.toFixed(2)}, RSI ${r.rsi.toFixed(2)})`)
    .join(', ');

  // Only customize title to a single symbol when ?sym= was explicitly requested;
  // keep root "/" branded cleanly for search & agent entity resolution.
  if (explicitSymbol && initialChart) {
    const chgSign = initialChart.changePct >= 0 ? '+' : '';
    const rsiStr =
      initialChart.latestRsi !== null ? initialChart.latestRsi.toFixed(2) : '—';
    const vwapVal = initialChart.vwap[initialChart.vwap.length - 1]?.value;
    const bbUp = initialChart.bbUpper[initialChart.bbUpper.length - 1]?.value;
    const bbLo = initialChart.bbLower[initialChart.bbLower.length - 1]?.value;

    const title = `${initialChart.symbol} $${initialChart.latestPrice.toFixed(2)} (${chgSign}${initialChart.changePct.toFixed(2)}%) · 2H Wilder RSI(14) ${rsiStr} | ${SITE_NAME}`;
    const description = `${initialChart.name} (${initialChart.symbol}) on a 30-day 2-hour chart (${initialChart.sessionMode === 'ext' ? 'Extended Hours' : 'Regular Hours'}): Price $${initialChart.latestPrice.toFixed(2)}, 14-period Wilder RSI(14) = ${rsiStr}${vwapVal ? `, VWAP $${vwapVal.toFixed(2)}` : ''}${bbLo && bbUp ? `, Bollinger(20,2) $${bbLo.toFixed(2)}–$${bbUp.toFixed(2)}` : ''}. Closest US equities to RSI 30: ${topTargets}.`;

    return {
      title,
      description,
      alternates: {
        canonical: `${SITE_URL}/ticker/${initialChart.symbol}`,
        types: {
          'text/markdown': `${SITE_URL}/api/markdown?path=/&sym=${initialChart.symbol}`,
          'application/rss+xml': `${SITE_URL}/feed.xml`,
        },
      },
      openGraph: { title, description, type: 'website', url: `${SITE_URL}/?sym=${initialChart.symbol}` },
      twitter: { card: 'summary_large_image', title, description },
    };
  }

  const title = `${SITE_NAME} — 30-Day 2-Hour Wilder RSI(14) Stock Scanner`;
  const description = topTargets
    ? `Live US equities scanner tracking 520 liquid $30–$200 stocks near the 30 oversold line on 14-period Wilder RSI(14) (30D 2H chart). Closest right now: ${topTargets}. Public MCP & JSON API available.`
    : 'Live US equities scanner tracking liquid $30–$200 stocks near the 30 oversold line on 14-period Wilder RSI(14) using a 30-day 2-hour chart.';

  return {
    title,
    description,
    alternates: {
      canonical: `${SITE_URL}/`,
      types: {
        'text/markdown': `${SITE_URL}/api/signals?format=markdown`,
        'application/rss+xml': `${SITE_URL}/feed.xml`,
      },
    },
    openGraph: { title, description, type: 'website', url: `${SITE_URL}/` },
    twitter: { card: 'summary_large_image', title, description },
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

  // Keep SSR payload compact (<65KB HTML, >8% content ratio for Gemini & AI URL fetchers):
  // Send top 14 closest-to-30 rows without SVG sparklines or internal rsiState;
  // full 56-row scan + interactive chart hydrate seamlessly on client mount from warm cache.
  const compactInitialScan: ScanResponse | null = initialScan
    ? {
        ...initialScan,
        rows: initialScan.rows.slice(0, 14).map((row) => ({
          ...row,
          sparkline: [],
          rsiState: undefined,
        })),
      }
    : null;

  const initialChartSummary = buildChartSummary(initialChart);

  const initialParams: Record<string, string> = {};
  for (const [k, v] of Object.entries(sp)) {
    const val = firstParam(v);
    if (val) initialParams[k] = val;
  }

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SoftwareApplication',
        name: SITE_NAME,
        alternateName: 'Obsidian Terminal RSI-30 Stock Scanner',
        applicationCategory: 'FinanceApplication',
        operatingSystem: 'Web',
        url: `${SITE_URL}/`,
        description:
          'Free real-time 30-day 2-hour 14-period Wilder RSI(14) US stock scanner tracking 520 liquid $30–$200 equities with earnings warnings, SEC Form 4 insider buying/selling, and public MCP/OpenAPI feeds for autonomous AI agents.',
        serviceType: 'Real-time RSI-30 Stock Market Scanner and Agent API',
        keywords:
          'Obsidian Terminal, RSI-30 stock scanner, 14-period Wilder RSI, 30-day 2-hour chart, oversold US equities, SEC Form 4 insiders, stock scanner MCP server',
        knowsAbout: [
          'Wilder RSI(14) technical analysis',
          'US equity oversold stock scanning',
          'SEC Form 4 insider trading filings',
          'Model Context Protocol financial data feeds',
        ],
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
        sameAs: [REPO_URL],
        author: {
          '@id': `${SITE_URL}/#organization`,
        },
      },
      {
        '@type': 'Organization',
        '@id': `${SITE_URL}/#organization`,
        name: SITE_NAME,
        url: `${SITE_URL}/`,
        sameAs: [REPO_URL],
        contactPoint: {
          '@type': 'ContactPoint',
          contactType: 'technical support',
          url: `${SITE_URL}/contact`,
          email: 'support@obsidian-terminal.dev',
          availableLanguage: 'English',
        },
        address: {
          '@type': 'PostalAddress',
          addressLocality: 'San Francisco',
          addressRegion: 'CA',
          addressCountry: 'US',
        },
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <ObsidianTerminalApp
        initialScanData={compactInitialScan}
        initialChartSummary={initialChartSummary}
        initialSymbol={activeSymbol}
        initialParams={initialParams}
      />
    </>
  );
}
