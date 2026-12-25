import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getCachedResearch } from '@/lib/research-service';
import { getCachedChart } from '@/lib/scanner-service';
import { formatCompactUsd, SITE_NAME, SITE_URL } from '@/lib/site';
import type { SessionMode } from '@/lib/types';

export const dynamic = 'force-dynamic';

interface TickerPageProps {
  params: Promise<{ symbol: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function cleanSymbol(raw: string): string {
  const s = decodeURIComponent(raw || '')
    .trim()
    .toUpperCase();
  return /^[A-Z]{1,5}([.-][A-Z])?$/.test(s) ? s : '';
}

export async function generateMetadata({ params }: TickerPageProps): Promise<Metadata> {
  const { symbol: raw } = await params;
  const sym = cleanSymbol(raw);
  if (!sym) {
    return { title: `Ticker Not Found | ${SITE_NAME}` };
  }
  try {
    const chart = await getCachedChart({ symbol: sym, sessionMode: 'rth' });
    const rsiStr = chart.latestRsi !== null ? chart.latestRsi.toFixed(2) : 'N/A';
    const title = `${chart.symbol} $${chart.latestPrice.toFixed(2)} · 2H Wilder RSI(14) ${rsiStr} | ${SITE_NAME}`;
    const description = `Live 30-day 2-hour 14-period Wilder RSI(14) technical snapshot for ${chart.name} (${chart.symbol}): Price $${chart.latestPrice.toFixed(2)}, RSI(14) ${rsiStr}, VWAP, Bollinger Bands (20,2), Donchian (20), upcoming earnings, and SEC Form 4 insider activity.`;
    return {
      title,
      description,
      alternates: {
        canonical: `${SITE_URL}/ticker/${chart.symbol}`,
        types: {
          'text/markdown': `${SITE_URL}/api/markdown?path=/ticker/${chart.symbol}`,
          'application/json': `${SITE_URL}/api/chart/${chart.symbol}`,
        },
      },
    };
  } catch {
    return { title: `${sym} Technical Snapshot | ${SITE_NAME}` };
  }
}

export default async function TickerPage({ params, searchParams }: TickerPageProps) {
  const { symbol: raw } = await params;
  const sp = await searchParams;
  const sym = cleanSymbol(raw);
  if (!sym) notFound();

  const sessionParam = Array.isArray(sp.session) ? sp.session[0] : sp.session;
  const sessionMode: SessionMode = sessionParam === 'ext' ? 'ext' : 'rth';

  const [chart, research] = await Promise.all([
    getCachedChart({ symbol: sym, sessionMode }),
    getCachedResearch(sym).catch(() => null),
  ]);

  const lastBar = chart.bars[chart.bars.length - 1];
  const lastVwap = chart.vwap[chart.vwap.length - 1]?.value;
  const lastBbLo = chart.bbLower[chart.bbLower.length - 1]?.value;
  const lastBbMid = chart.bbMiddle[chart.bbMiddle.length - 1]?.value;
  const lastBbUp = chart.bbUpper[chart.bbUpper.length - 1]?.value;
  const lastDcLo = chart.donchianLower[chart.donchianLower.length - 1]?.value;
  const lastDcUp = chart.donchianUpper[chart.donchianUpper.length - 1]?.value;
  const high30d = chart.bars.length > 0 ? Math.max(...chart.bars.map((b) => b.high)) : null;
  const low30d = chart.bars.length > 0 ? Math.min(...chart.bars.map((b) => b.low)) : null;
  const insiderNet = research
    ? research.insiders.buyValue - research.insiders.sellValue
    : 0;

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 text-[#eef2f6]">
      <nav className="mb-6 flex flex-wrap items-center gap-3 font-mono text-xs text-[#8e9ab0]">
        <Link href={`/?sym=${chart.symbol}`} className="text-[#00d4ff] hover:underline">
          ← Open {chart.symbol} Interactive Chart
        </Link>
        <span>·</span>
        <Link href="/signals" className="hover:text-white hover:underline">
          All Live Signals
        </Link>
        <span>·</span>
        <a href={`/api/chart/${chart.symbol}`} className="hover:text-white hover:underline">
          Chart JSON
        </a>
        <span>·</span>
        <a href={`/api/research/${chart.symbol}`} className="hover:text-white hover:underline">
          Research JSON
        </a>
        <span>·</span>
        <Link href="/docs" className="hover:text-white hover:underline">
          Agent Docs
        </Link>
      </nav>

      <header className="mb-6 border-b border-[#1b212d] pb-5">
        <h1 className="font-mono text-2xl font-bold text-white">
          {chart.symbol} — {chart.name}
        </h1>
        <p className="mt-1 text-sm text-[#8e9ab0]">
          {chart.sector} · {chart.marketStatus.label} · 30-Day 2-Hour{' '}
          <strong className="text-[#d7e3f4]">14-Period Wilder RSI(14)</strong> (
          {chart.sessionMode === 'ext' ? 'Extended Hours' : 'Regular Trading Hours 9:30–16:00 ET'})
        </p>
      </header>

      <section className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded border border-[#1b212d] bg-[#080b12] p-3 font-mono">
          <div className="text-[10px] uppercase text-[#7c8799]">Latest Price</div>
          <div className="mt-1 text-xl font-bold text-white">${chart.latestPrice.toFixed(2)}</div>
          <div
            className={`text-xs ${chart.changePct >= 0 ? 'text-[#00e676]' : 'text-[#ff5c77]'}`}
          >
            {chart.changePct >= 0 ? '+' : ''}
            {chart.changePct.toFixed(2)}% (prev ${chart.prevClose.toFixed(2)})
          </div>
        </div>

        <div className="rounded border border-[#1b212d] bg-[#080b12] p-3 font-mono">
          <div className="text-[10px] uppercase text-[#7c8799]">2H Wilder RSI(14)</div>
          <div className="mt-1 text-xl font-bold text-[#00d4ff]">
            {chart.latestRsi !== null ? chart.latestRsi.toFixed(2) : '—'}
          </div>
          <div className="text-xs text-[#8e9ab0]">
            Prev 2H: {chart.prevRsi !== null ? chart.prevRsi.toFixed(2) : '—'}
          </div>
        </div>

        <div className="rounded border border-[#1b212d] bg-[#080b12] p-3 font-mono">
          <div className="text-[10px] uppercase text-[#7c8799]">Session VWAP</div>
          <div className="mt-1 text-xl font-bold text-white">
            {lastVwap !== undefined ? `$${lastVwap.toFixed(2)}` : '—'}
          </div>
          <div className="text-xs text-[#8e9ab0]">
            Avg Vol: {(chart.avgVolume / 1_000_000).toFixed(2)}M
          </div>
        </div>

        <div className="rounded border border-[#1b212d] bg-[#080b12] p-3 font-mono">
          <div className="text-[10px] uppercase text-[#7c8799]">Earnings Risk</div>
          <div
            className={`mt-1 text-base font-bold ${research?.erWithin7d ? 'text-[#ffb300]' : 'text-[#00e676]'}`}
          >
            {research?.earnings
              ? research.erWithin7d
                ? `ER in ${research.earnings.daysAway}d`
                : research.earnings.date
              : 'Clear'}
          </div>
          <div className="text-xs text-[#8e9ab0]">
            {research?.erWithin7d ? 'High gap risk (< 7d)' : 'No imminent ER'}
          </div>
        </div>
      </section>

      <section className="mb-6 rounded border border-[#1b212d] bg-[#080b12] p-4 font-mono text-xs">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-white">
          30-Day 2-Hour Technical Indicators
        </h2>
        <ul className="space-y-1.5 text-[#c8d3e3]">
          {lastBar ? (
            <li>
              Latest 2H Candle OHLCV: Open ${lastBar.open.toFixed(2)} · High $
              {lastBar.high.toFixed(2)} · Low ${lastBar.low.toFixed(2)} · Close $
              {lastBar.close.toFixed(2)} · Volume {lastBar.volume.toLocaleString()}
            </li>
          ) : null}
          {low30d !== null && high30d !== null ? (
            <li>
              30-Day 2H Price Range: ${low30d.toFixed(2)} – ${high30d.toFixed(2)}
            </li>
          ) : null}
          {lastBbLo !== undefined && lastBbMid !== undefined && lastBbUp !== undefined ? (
            <li>
              Bollinger Bands (20, 2): Lower ${lastBbLo.toFixed(2)} · Middle $
              {lastBbMid.toFixed(2)} · Upper ${lastBbUp.toFixed(2)}
            </li>
          ) : null}
          {lastDcLo !== undefined && lastDcUp !== undefined ? (
            <li>
              Donchian Channels (20): Lower ${lastDcLo.toFixed(2)} · Upper ${lastDcUp.toFixed(2)}
            </li>
          ) : null}
          <li>Data Timestamp: {chart.cachedAt}</li>
        </ul>
      </section>

      {research ? (
        <section className="mb-6 rounded border border-[#1b212d] bg-[#080b12] p-4 font-mono text-xs">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-white">
            Fundamentals, SEC Form 4 Insiders &amp; Headlines
          </h2>
          <ul className="space-y-1.5 text-[#c8d3e3]">
            {research.metrics.week52Low && research.metrics.week52High ? (
              <li>
                52-Week Range: ${research.metrics.week52Low.toFixed(2)} – $
                {research.metrics.week52High.toFixed(2)}
                {research.metrics.peRatio ? ` · P/E ${research.metrics.peRatio.toFixed(1)}x` : ''}
                {research.metrics.beta ? ` · Beta ${research.metrics.beta.toFixed(2)}` : ''}
              </li>
            ) : null}
            <li>
              6-Month Open-Market SEC Form 4 Insiders: {research.insiders.buysCount} Buys (
              {formatCompactUsd(research.insiders.buyValue)}) / {research.insiders.sellsCount} Sells
              ({formatCompactUsd(-research.insiders.sellValue)}) · Net{' '}
              {formatCompactUsd(insiderNet)}
            </li>
          </ul>
          {research.news.length > 0 ? (
            <div className="mt-4">
              <h3 className="mb-2 text-[11px] uppercase text-[#8e9ab0]">Recent Headlines</h3>
              <ul className="space-y-1.5 font-sans text-xs">
                {research.news.slice(0, 5).map((n) => (
                  <li key={n.id}>
                    <a
                      href={n.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#00d4ff] hover:underline"
                    >
                      {n.headline}
                    </a>{' '}
                    <span className="text-[#7c8799]">({n.source})</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      <footer className="border-t border-[#1b212d] pt-4 text-xs text-[#7c8799]">
        Informational market data only — not investment or financial advice.
      </footer>
    </main>
  );
}
