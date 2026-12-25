import type { Metadata } from 'next';
import Link from 'next/link';
import { REPO_URL, SITE_NAME, SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

export const metadata: Metadata = {
  title: `About ${SITE_NAME} — Methodology & Data Integrity`,
  description:
    'Learn how Obsidian Terminal computes exact 14-period Wilder RSI(14) on 30-day 2-hour consolidated SIP bars, tracks NYSE holiday early closes, and surfaces earnings and SEC Form 4 insider guardrails.',
  alternates: { canonical: `${SITE_URL}/about` },
};

export default function AboutPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 text-[#eef2f6]">
      <nav className="mb-6 flex gap-3 font-mono text-xs text-[#8e9ab0]">
        <Link href="/" className="text-[#00d4ff] hover:underline">← Scanner</Link>
        <span>·</span>
        <Link href="/docs" className="hover:text-white hover:underline">API &amp; Agent Docs</Link>
        <span>·</span>
        <Link href="/signals" className="hover:text-white hover:underline">Live Signals</Link>
      </nav>
      <h1 className="font-mono text-2xl font-bold text-white">About {SITE_NAME}</h1>
      <div className="mt-4 space-y-4 text-sm leading-relaxed text-[#c8d3e3]">
        <p>
          <strong>{SITE_NAME}</strong> is a free, publicly shareable US equity scanner purpose-built
          for tracking liquid S&amp;P 500, Nasdaq-100, and major ETF symbols priced between $30 and
          $200 that are approaching, touching, or crossing the <strong>30 oversold line</strong> on{' '}
          <strong>14-period Wilder smoothed RSI(14)</strong> over a 30-day 2-hour chart.
        </p>
        <p>
          To ensure indicator parity with institutional desktop terminals like thinkorswim,
          Obsidian Terminal constructs 2-hour candlesticks from complete 30-minute consolidated SIP
          historical bars aligned to exact NYSE Regular Trading Hours buckets (9:30, 11:30, 13:30,
          and 15:30 ET) and dynamically enforces NYSE early-close calendar holidays. During active
          market hours, the currently forming 2-hour candle is stitched live using exchange quotes
          and exact saved Wilder RMA smoothing state.
        </p>
        <p>
          Every setup is paired with risk and catalyst guardrails: automated 7-day upcoming earnings
          warnings (<code>ER &lt; 7d</code>) to avoid unexpected earnings gap risk, trailing
          6-month open-market SEC Form 4 insider buy vs. sell totals, Session VWAP, Bollinger Bands
          (20, 2), and Donchian Channels (20).
        </p>
        <p>
          Obsidian Terminal is also built agent-first, offering zero-authentication access via a
          public Streamable HTTP MCP server (<a href="/mcp" className="text-[#00d4ff] hover:underline">/mcp</a>),
          OpenAPI 3.1 (<a href="/openapi.json" className="text-[#00d4ff] hover:underline">/openapi.json</a>),
          Markdown content negotiation (<code>Accept: text/markdown</code>), and an RSS 2.0 alert
          feed (<a href="/feed.xml" className="text-[#00d4ff] hover:underline">/feed.xml</a>).
        </p>
        <p className="text-xs text-[#8e9ab0]">
          Disclaimer: {SITE_NAME} is an informational technical analysis tool only and does not
          provide investment, tax, or financial advice. Source code:{' '}
          <a href={REPO_URL} className="text-[#00d4ff] hover:underline">{REPO_URL}</a>.
        </p>
      </div>
    </main>
  );
}
