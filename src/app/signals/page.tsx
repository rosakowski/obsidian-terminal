import type { Metadata } from 'next';
import Link from 'next/link';
import { getLiveSignals } from '@/lib/signals';
import { formatCompactUsd, SITE_NAME, SITE_URL } from '@/lib/site';
import type { SessionMode } from '@/lib/types';

export const dynamic = 'force-dynamic';

interface SignalsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function firstParam(val: string | string[] | undefined): string {
  if (Array.isArray(val)) return val[0] ?? '';
  return val ?? '';
}

export const metadata: Metadata = {
  title: `Live RSI-30 Actionable Stock Signals | ${SITE_NAME}`,
  description:
    'Zero-JavaScript live feed of liquid $30-$200 US equities touching or crossing the 30 oversold line on 30-day 2-hour 14-period Wilder RSI(14), with deduplicated alert IDs, earnings warnings, and SEC Form 4 insider buying.',
  alternates: {
    canonical: `${SITE_URL}/signals`,
    types: {
      'text/markdown': `${SITE_URL}/api/signals?format=markdown`,
      'application/json': `${SITE_URL}/api/signals`,
      'application/rss+xml': `${SITE_URL}/feed.xml`,
    },
  },
};

export default async function SignalsPage({ searchParams }: SignalsPageProps) {
  const sp = await searchParams;
  const sessionMode: SessionMode = firstParam(sp.session) === 'ext' ? 'ext' : 'rth';
  const preset = firstParam(sp.preset) || undefined;
  const skipEr = firstParam(sp.skipEr) === '1' || firstParam(sp.hideEr) === '1';
  const signals = await getLiveSignals({ preset, sessionMode, skipEr });

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 text-[#eef2f6]">
      <nav className="mb-6 flex flex-wrap items-center gap-3 font-mono text-xs text-[#8e9ab0]">
        <Link href="/" className="text-[#00d4ff] hover:underline">
          ← Interactive Scanner
        </Link>
        <span>·</span>
        <Link href="/docs" className="hover:text-white hover:underline">
          Gemini &amp; Agent API Docs
        </Link>
        <span>·</span>
        <a href="/api/signals" className="hover:text-white hover:underline">
          JSON Feed
        </a>
        <span>·</span>
        <a href="/api/tickers" className="hover:text-white hover:underline">
          Plain Ticker List
        </a>
        <span>·</span>
        <a href="/feed.xml" className="hover:text-white hover:underline">
          RSS Feed
        </a>
        <span>·</span>
        <a href="/mcp" className="hover:text-white hover:underline">
          MCP Server
        </a>
      </nav>

      <header className="mb-6 border-b border-[#1b212d] pb-5">
        <h1 className="font-mono text-2xl font-bold tracking-tight text-white">
          {SITE_NAME} — Live 30D 2H Wilder RSI(14) Actionable Signals
        </h1>
        <p className="mt-2 text-sm text-[#b9c4d6]">{signals.summary}</p>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 font-mono text-xs text-[#8e9ab0]">
          <span>
            Market: <strong className="text-white">{signals.marketStatus.label}</strong>
          </span>
          <span>
            Updated: <strong className="text-white">{signals.generatedAt}</strong>
          </span>
          <span>
            Poll Interval:{' '}
            <strong className="text-[#00d4ff]">
              {signals.pollRecommendation.recommendedIntervalSec}s
            </strong>
          </span>
          <span>
            Scanned: <strong className="text-white">{signals.counts.universeScanned}</strong> US
            equities
          </span>
        </div>
      </header>

      <section className="mb-8">
        <h2 className="mb-3 font-mono text-sm font-semibold uppercase tracking-wider text-[#00d4ff]">
          Actionable RSI-30 Alerts ({signals.actionableAlerts.length})
        </h2>
        {signals.actionableAlerts.length === 0 ? (
          <p className="rounded border border-[#1b212d] bg-[#080b12] p-4 text-sm text-[#9aa7bd]">
            No stocks are strictly touching or crossing 2-hour Wilder RSI(14) = 30 right now.
            Review the closest on-deck equities below.
          </p>
        ) : (
          <div className="overflow-x-auto rounded border border-[#1b212d] bg-[#080b12]">
            <table className="w-full border-collapse text-left font-mono text-xs">
              <thead className="border-b border-[#1b212d] bg-[#0c1018] text-[11px] uppercase text-[#8e9ab0]">
                <tr>
                  <th className="px-3 py-2">Priority</th>
                  <th className="px-3 py-2">Ticker</th>
                  <th className="px-3 py-2 text-right">Price</th>
                  <th className="px-3 py-2 text-right">Chg %</th>
                  <th className="px-3 py-2 text-right">2H RSI(14)</th>
                  <th className="px-3 py-2">Category</th>
                  <th className="px-3 py-2">Earnings</th>
                  <th className="px-3 py-2 text-right">6M Insiders</th>
                  <th className="px-3 py-2">Alert ID</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#151b26]">
                {signals.actionableAlerts.map((a) => (
                  <tr key={a.alertId}>
                    <td className="px-3 py-2 font-semibold uppercase text-[#00d4ff]">
                      {a.priority}
                    </td>
                    <td className="px-3 py-2 font-bold">
                      <Link href={`/ticker/${a.symbol}`} className="text-white hover:text-[#00d4ff]">
                        {a.symbol}
                      </Link>
                    </td>
                    <td className="px-3 py-2 text-right">${a.price.toFixed(2)}</td>
                    <td
                      className={`px-3 py-2 text-right ${a.changePct >= 0 ? 'text-[#00e676]' : 'text-[#ff5c77]'}`}
                    >
                      {a.changePct >= 0 ? '+' : ''}
                      {a.changePct.toFixed(2)}%
                    </td>
                    <td className="px-3 py-2 text-right font-bold text-[#00d4ff]">
                      {a.rsi.toFixed(2)}
                    </td>
                    <td className="px-3 py-2">{a.category}</td>
                    <td className="px-3 py-2">
                      {a.erWithin7d ? `ER ${a.earningsDate} (${a.earningsDaysAway}d)` : 'Clear'}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {a.insiderBuys !== null
                        ? `${a.insiderBuys}B/${a.insiderSells}S (${formatCompactUsd(a.insiderNetUsd ?? 0)})`
                        : '—'}
                    </td>
                    <td className="px-3 py-2 text-[11px] text-[#7c8799]">{a.alertId}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="mb-8">
        <h2 className="mb-3 font-mono text-sm font-semibold uppercase tracking-wider text-white">
          Closest US Equities to Wilder RSI(14) = 30
        </h2>
        <div className="overflow-x-auto rounded border border-[#1b212d] bg-[#080b12]">
          <table className="w-full border-collapse text-left font-mono text-xs">
            <thead className="border-b border-[#1b212d] bg-[#0c1018] text-[11px] uppercase text-[#8e9ab0]">
              <tr>
                <th className="px-3 py-2">Ticker</th>
                <th className="px-3 py-2">Company</th>
                <th className="px-3 py-2 text-right">Price</th>
                <th className="px-3 py-2 text-right">Chg %</th>
                <th className="px-3 py-2 text-right">2H RSI(14)</th>
                <th className="px-3 py-2 text-right">Prev 2H</th>
                <th className="px-3 py-2">Signal</th>
                <th className="px-3 py-2">ER &lt; 7d</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#151b26]">
              {signals.topTargets.map((t) => (
                <tr key={t.symbol}>
                  <td className="px-3 py-2 font-bold">
                    <Link href={`/ticker/${t.symbol}`} className="text-[#00d4ff] hover:underline">
                      {t.symbol}
                    </Link>
                  </td>
                  <td className="px-3 py-2 font-sans text-[#b9c4d6]">{t.name}</td>
                  <td className="px-3 py-2 text-right">${t.price.toFixed(2)}</td>
                  <td
                    className={`px-3 py-2 text-right ${t.changePct >= 0 ? 'text-[#00e676]' : 'text-[#ff5c77]'}`}
                  >
                    {t.changePct >= 0 ? '+' : ''}
                    {t.changePct.toFixed(2)}%
                  </td>
                  <td className="px-3 py-2 text-right font-bold">{t.rsi.toFixed(2)}</td>
                  <td className="px-3 py-2 text-right text-[#8e9ab0]">{t.prevRsi.toFixed(2)}</td>
                  <td className="px-3 py-2">{t.signal}</td>
                  <td className="px-3 py-2">{t.erWithin7d ? 'WARNING' : 'No'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mb-8 rounded border border-[#1b212d] bg-[#080b12] p-4">
        <h2 className="mb-2 font-mono text-xs font-semibold uppercase tracking-wider text-[#8e9ab0]">
          Plain Ticker List ({signals.tickers.length} symbols)
        </h2>
        <p className="font-mono text-xs leading-relaxed text-[#d7e3f4]">
          {signals.tickers.join(', ')}
        </p>
      </section>

      <footer className="border-t border-[#1b212d] pt-4 text-xs text-[#7c8799]">
        <p>
          Indicator Definition: {signals.indicatorDefinition} Informational market scanner only —
          not financial advice.
        </p>
      </footer>
    </main>
  );
}
