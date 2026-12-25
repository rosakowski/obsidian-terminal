import type { Metadata } from 'next';
import Link from 'next/link';
import { REPO_URL, SITE_NAME, SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

export const metadata: Metadata = {
  title: `${SITE_NAME} API & Autonomous Gemini Agent Guide`,
  description:
    'Connect any Gemini, Antigravity, or MCP agent to Obsidian Terminal for free, zero-auth autonomous polling of 30-day 2-hour Wilder RSI(14) stock alerts via MCP, OpenAPI 3.1, JSON, Markdown, and RSS.',
  alternates: {
    canonical: `${SITE_URL}/docs`,
    types: {
      'text/markdown': `${SITE_URL}/api/markdown?path=/docs`,
    },
  },
};

const AUTONOMOUS_PROMPT = `Every 5 minutes during US market hours (9:30 AM–4:00 PM ET, Mon–Fri), poll ${SITE_URL}/api/signals (or call get_actionable_signals on MCP server ${SITE_URL}/mcp).
Track every alertId you have already notified me about so you never repeat an alert.
Whenever a NEW alertId appears with priority "high" or "medium" (especially crossed_above_30 or touching_30 with erWithin7d=false), notify me immediately with the ticker, price, 2H Wilder RSI(14), earnings risk flag, 6M SEC Form 4 insider flow, and link to ${SITE_URL}/ticker/<SYMBOL>.
When marketStatus.isOpen is false, wait until next market open instead of repeating alerts.`;

export default function DocsPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 text-[#eef2f6]">
      <nav className="mb-6 flex flex-wrap items-center gap-3 font-mono text-xs text-[#8e9ab0]">
        <Link href="/" className="text-[#00d4ff] hover:underline">
          ← Obsidian Terminal App
        </Link>
        <span>·</span>
        <Link href="/signals" className="hover:text-white hover:underline">
          Live Signals
        </Link>
        <span>·</span>
        <a href="/mcp" className="hover:text-white hover:underline">
          MCP Server
        </a>
        <span>·</span>
        <a href="/openapi.json" className="hover:text-white hover:underline">
          OpenAPI 3.1
        </a>
        <span>·</span>
        <a href="/llms.txt" className="hover:text-white hover:underline">
          llms.txt
        </a>
      </nav>

      <header className="mb-8 border-b border-[#1b212d] pb-5">
        <h1 className="font-mono text-2xl font-bold text-white">
          {SITE_NAME} API &amp; Autonomous Gemini Agent Guide
        </h1>
        <p className="mt-2 text-sm text-[#b9c4d6]">
          Free, zero-authentication, read-only interfaces designed so any Gemini user or autonomous
          AI agent can poll live 30-day 2-hour <strong>14-period Wilder RSI(14)</strong> alerts,
          earnings warnings, and SEC Form 4 insider filings without needing API keys or browser
          scraping.
        </p>
      </header>

      <section className="mb-8 rounded border border-[#1b212d] bg-[#080b12] p-5">
        <h2 className="font-mono text-base font-bold text-[#00d4ff]">
          1. Public Streamable HTTP MCP Server (Best for Antigravity, Gemini CLI &amp; ADK Agents)
        </h2>
        <p className="mt-2 text-sm text-[#c8d3e3]">
          Point any MCP-compatible agent directly at this URL — no OAuth, no API keys, $0 cost:
        </p>
        <pre className="mt-3 overflow-x-auto rounded border border-[#1e2738] bg-black p-3 font-mono text-xs text-[#00d4ff]">
          {`${SITE_URL}/mcp`}
        </pre>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-[#b9c4d6]">
          <li>
            <code>get_actionable_signals</code> — Live RSI-30 crosses/touches, stable{' '}
            <code>alertId</code>s for deduplication, earnings flags (<code>erWithin7d</code>), 6M
            insider net flow, and recommended poll cadence.
          </li>
          <li>
            <code>get_ticker_list</code> — Matching ticker symbols only.
          </li>
          <li>
            <code>get_ticker_analysis</code> — Full 30D 2H Wilder RSI(14), VWAP, Bollinger(20,2),
            Donchian(20), earnings, insiders, and news for any US ticker.
          </li>
          <li>
            <code>get_market_status</code> — Live NYSE open/closed clock and poll cadence.
          </li>
        </ul>
      </section>

      <section className="mb-8 rounded border border-[#1b212d] bg-[#080b12] p-5">
        <h2 className="font-mono text-base font-bold text-white">
          2. Copy-Paste Autonomous Polling Prompt (For Another Gemini User)
        </h2>
        <p className="mt-2 text-sm text-[#c8d3e3]">
          Share this exact prompt with any Gemini agent (Antigravity <code>/schedule</code> or{' '}
          <code>/automation</code>, Gemini CLI, Google AI Studio, or custom agent runner):
        </p>
        <pre className="mt-3 overflow-x-auto whitespace-pre-wrap rounded border border-[#1e2738] bg-black p-4 font-mono text-xs leading-relaxed text-[#d7e3f4]">
          {AUTONOMOUS_PROMPT}
        </pre>
      </section>

      <section className="mb-8 rounded border border-[#1b212d] bg-[#080b12] p-5">
        <h2 className="font-mono text-base font-bold text-white">
          3. Public REST, Markdown, Zero-JS HTML &amp; RSS Endpoints
        </h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full border-collapse text-left font-mono text-xs">
            <thead className="border-b border-[#1b212d] text-[11px] uppercase text-[#8e9ab0]">
              <tr>
                <th className="py-2 pr-4">Endpoint</th>
                <th className="py-2 pr-4">Format</th>
                <th className="py-2">Best Used For</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#151b26] text-[#c8d3e3]">
              <tr>
                <td className="py-2 pr-4">
                  <a href="/api/signals" className="text-[#00d4ff] hover:underline">
                    /api/signals
                  </a>
                </td>
                <td className="py-2 pr-4">JSON / Markdown</td>
                <td className="py-2">Autonomous polling loops (includes stable alertId + pollIntervalSec)</td>
              </tr>
              <tr>
                <td className="py-2 pr-4">
                  <a href="/signals" className="text-[#00d4ff] hover:underline">
                    /signals
                  </a>
                </td>
                <td className="py-2 pr-4">Zero-JS HTML / MD</td>
                <td className="py-2">Ultra-lightweight page for Gemini chat URL readers</td>
              </tr>
              <tr>
                <td className="py-2 pr-4">
                  <a href="/ticker/TLT" className="text-[#00d4ff] hover:underline">
                    /ticker/{'{symbol}'}
                  </a>
                </td>
                <td className="py-2 pr-4">Zero-JS HTML / MD</td>
                <td className="py-2">Clean path URL for single-stock RSI, VWAP, BB, earnings &amp; insiders</td>
              </tr>
              <tr>
                <td className="py-2 pr-4">
                  <a href="/feed.xml" className="text-[#00d4ff] hover:underline">
                    /feed.xml
                  </a>
                </td>
                <td className="py-2 pr-4">RSS 2.0 XML</td>
                <td className="py-2">Push alerts via RSS pollers, Zapier/Make/n8n, Slack, Discord, Apps Script</td>
              </tr>
              <tr>
                <td className="py-2 pr-4">
                  <a href="/api/tickers" className="text-[#00d4ff] hover:underline">
                    /api/tickers
                  </a>
                </td>
                <td className="py-2 pr-4">text/plain</td>
                <td className="py-2">Ticker symbols only (comma or ?format=lines)</td>
              </tr>
              <tr>
                <td className="py-2 pr-4">
                  <a href="/openapi.json" className="text-[#00d4ff] hover:underline">
                    /openapi.json
                  </a>
                </td>
                <td className="py-2 pr-4">OpenAPI 3.1</td>
                <td className="py-2">Automatic Gemini Function Calling &amp; tool discovery</td>
              </tr>
              <tr>
                <td className="py-2 pr-4">
                  <a href="/.well-known/api-catalog" className="text-[#00d4ff] hover:underline">
                    /.well-known/api-catalog
                  </a>
                </td>
                <td className="py-2 pr-4">RFC 9727 JSON</td>
                <td className="py-2">Machine-readable API discovery linkset</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-[#8e9ab0]">
          <strong>Markdown Content Negotiation:</strong> Sending{' '}
          <code>Accept: text/markdown</code> to <code>{SITE_URL}/</code> (including{' '}
          <code>/?sym=TLT</code>) or any page returns a lightweight Markdown snapshot with{' '}
          <code>Vary: Accept</code>. All read-only API endpoints include{' '}
          <code>Access-Control-Allow-Origin: *</code> and structured RFC 9457 JSON error responses.
        </p>
      </section>

      <section className="mb-8 rounded border border-[#1b212d] bg-[#080b12] p-5">
        <h2 className="font-mono text-base font-bold text-white">4. Quick Verification Commands</h2>
        <pre className="mt-3 overflow-x-auto rounded border border-[#1e2738] bg-black p-4 font-mono text-xs text-[#d7e3f4]">
{`# 1. Fetch live Markdown briefing directly from homepage
curl -sS -H 'Accept: text/markdown' '${SITE_URL}/'

# 2. Poll deduplicated actionable JSON signals
curl -sS '${SITE_URL}/api/signals?skipEr=1'

# 3. Call the zero-auth public MCP server
curl -sS -X POST '${SITE_URL}/mcp' \\
  -H 'Content-Type: application/json' \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_ticker_analysis","arguments":{"symbol":"TLT"}}}'`}
        </pre>
      </section>

      <footer className="flex flex-wrap justify-between gap-2 border-t border-[#1b212d] pt-4 text-xs text-[#7c8799]">
        <span>Open source: <a href={REPO_URL} className="text-[#00d4ff] hover:underline">{REPO_URL}</a></span>
        <span>
          <Link href="/about" className="hover:text-white">About</Link> ·{' '}
          <Link href="/privacy" className="hover:text-white">Privacy</Link> ·{' '}
          <Link href="/contact" className="hover:text-white">Contact</Link>
        </span>
      </footer>
    </main>
  );
}
