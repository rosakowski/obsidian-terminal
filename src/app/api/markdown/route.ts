import { NextResponse } from 'next/server';
import { getCachedResearch } from '@/lib/research-service';
import { getCachedChart } from '@/lib/scanner-service';
import {
  getLiveSignals,
  renderChartSummaryMarkdown,
  renderSignalsMarkdown,
} from '@/lib/signals';
import { PUBLIC_CORS_HEADERS, REPO_URL, SITE_NAME, SITE_URL } from '@/lib/site';
import type { SessionMode } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function mdResponse(body: string, status = 200, maxAgeSec = 90) {
  return new NextResponse(body, {
    status,
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Cache-Control':
        status === 200
          ? `public, max-age=15, s-maxage=${maxAgeSec}, stale-while-revalidate=${maxAgeSec}`
          : 'no-store',
      Vary: 'Accept',
      ...PUBLIC_CORS_HEADERS,
    },
  });
}

function renderDocsMarkdown(): string {
  return `# ${SITE_NAME} — AI Agent & Gemini Integration Guide

> Zero-cost, zero-API-key live US stock scanner for 30-day 2-hour **14-period Wilder RSI(14)** setups touching or crossing the **30** oversold line.

## Quickstart: Connect Any Gemini or MCP Agent

### Option 1 — Public Streamable HTTP MCP Server (Recommended for Antigravity, Gemini CLI, ADK, Cursor, Claude)
- **MCP Server URL:** \`${SITE_URL}/mcp\`
- **Authentication:** None required (public read-only, $0 free)
- **Tools Exposed:**
  - \`get_actionable_signals\` — Live RSI-30 crosses/touches, stable \`alertId\`s for deduplication, earnings risk flags (\`erWithin7d\`), 6M SEC Form 4 insider buy/sell totals, and recommended poll cadence.
  - \`get_ticker_list\` — Plain ticker list matching active RSI-30 criteria.
  - \`get_ticker_analysis\` — Complete 30D 2H Wilder RSI(14), VWAP, Bollinger(20,2), Donchian(20), earnings date, SEC Form 4 insiders, and headlines for any symbol (e.g., \`TLT\`, \`LEN\`).
  - \`get_market_status\` — NYSE market open/closed state and next open/close timestamp.

### Option 2 — Direct Autonomous Polling API (JSON, Markdown, Plain Text, or RSS)
- **Actionable Signals JSON (best for polling loops):** \`${SITE_URL}/api/signals\`
- **Actionable Signals Markdown:** \`${SITE_URL}/api/signals?format=markdown\` (or send \`Accept: text/markdown\` to \`${SITE_URL}/\`)
- **Zero-JS HTML Live Signals Page (best for Gemini chat / URL readers):** \`${SITE_URL}/signals\`
- **Single-Ticker Zero-JS Page:** \`${SITE_URL}/ticker/TLT\` (replace \`TLT\` with any US equity)
- **Live RSS 2.0 Alert Feed:** \`${SITE_URL}/feed.xml\`
- **Plain-Text Tickers Only:** \`${SITE_URL}/api/tickers\`
- **OpenAPI 3.1 Specification:** \`${SITE_URL}/openapi.json\`

### Option 3 — Copy-Paste Prompt for Autonomous Gemini Notifications
\`\`\`text
Every 5 minutes during US market hours (9:30 AM–4:00 PM ET, Mon–Fri), poll ${SITE_URL}/api/signals (or call the get_actionable_signals tool on MCP server ${SITE_URL}/mcp).
Track alertId values you have already notified me about.
Whenever a NEW alertId appears with priority "high" or "medium" (especially crossed_above_30 or touching_30 with erWithin7d=false), send me a concise alert with the ticker, price, 2H Wilder RSI(14), earnings warning, insider buy/sell flow, and link to ${SITE_URL}/ticker/<SYMBOL>.
If marketStatus.isOpen is false, wait until next market open instead of repeating alerts.
\`\`\`

## Rate Limits & Caching
- Server-side Alpaca SIP & Finnhub caches refresh automatically every **120–150 seconds** during Regular Trading Hours.
- Follow \`pollRecommendation.recommendedIntervalSec\` returned in \`/api/signals\` (\`120s\` when market is open, \`1800s\` when closed).
- Source code: ${REPO_URL}
`;
}

function renderAboutMarkdown(): string {
  return `# About ${SITE_NAME}

${SITE_NAME} is a free, publicly accessible real-time US equities technical scanner focused on **14-period Wilder smoothed RSI(14)** measured on **30-day 2-hour consolidated SIP candlesticks** across 520 liquid S&P 500, Nasdaq-100, and major ETF symbols.

## Methodology & Data Integrity
- **Bar Construction:** Consolidated SIP 30-minute bars resampled into exact NYSE Regular Trading Hours 2-hour buckets (\`09:30\`, \`11:30\`, \`13:30\`, \`15:30 ET\`), respecting NYSE early-close holidays via the live market calendar, with live forming-candle stitching during active market hours.
- **Indicator Precision:** Exact Wilder RMA smoothing (\`RSI(14)\`), exchange volume-weighted Session VWAP, Bollinger Bands \`(20, 2)\`, and Donchian Channels \`(20)\`.
- **Risk Guardrails:** Automated 7-day upcoming earnings warnings (\`ER < 7d\`) and trailing 6-month open-market SEC Form 4 insider purchase/sale aggregation.
- **Agent-First Access:** Built with public MCP (\`${SITE_URL}/mcp\`), OpenAPI 3.1 (\`${SITE_URL}/openapi.json\`), Markdown content negotiation (\`Accept: text/markdown\`), and RSS 2.0 (\`${SITE_URL}/feed.xml\`) so autonomous AI agents can monitor setups without API keys.

## Important Notice
${SITE_NAME} is an informational market data tool only and does not provide financial, investment, or brokerage advice. Source repository: ${REPO_URL}.
`;
}

function renderPrivacyMarkdown(): string {
  return `# Privacy Policy — ${SITE_NAME}

${SITE_NAME} is a read-only, public market scanner that does not require user accounts, logins, cookies, or personal data collection.

- **No Accounts or Tracking:** We do not collect user profiles, emails, payment information, or brokerage credentials.
- **Server-Side API Proxying:** All upstream market data credentials remain encrypted on the server and are never exposed to client browsers or third-party AI agents.
- **Public Read-Only Endpoints:** Requests to \`/api/*\`, \`/mcp\`, \`/signals\`, and \`/feed.xml\` are stateless, read-only, and served from shared regional caches to respect upstream provider rate limits.
- **Contact:** Report questions or issues via ${SITE_URL}/contact or ${REPO_URL}/issues.
`;
}

function renderContactMarkdown(): string {
  return `# Contact & Support — ${SITE_NAME}

${SITE_NAME} is maintained as an open-source, $0-cost public market scanner and agent data utility.

- **Bug Reports & Feature Requests:** ${REPO_URL}/issues
- **Agent & API Documentation:** ${SITE_URL}/docs
- **OpenAPI Specification:** ${SITE_URL}/openapi.json
- **Public MCP Endpoint:** ${SITE_URL}/mcp
- **Live Status Check:** ${SITE_URL}/api/status
`;
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const reqPath = (url.searchParams.get('path') || '/').replace(/\/+$/, '') || '/';
    const sessionMode: SessionMode =
      url.searchParams.get('session') === 'ext' ? 'ext' : 'rth';

    if (reqPath === '/docs' || reqPath === '/developers') {
      return mdResponse(renderDocsMarkdown(), 200, 3600);
    }
    if (reqPath === '/about') {
      return mdResponse(renderAboutMarkdown(), 200, 3600);
    }
    if (reqPath === '/privacy') {
      return mdResponse(renderPrivacyMarkdown(), 200, 3600);
    }
    if (reqPath === '/contact') {
      return mdResponse(renderContactMarkdown(), 200, 3600);
    }

    // /ticker/[symbol]
    const tickerMatch = /^\/ticker\/([A-Za-z]{1,5}(?:[.-][A-Za-z])?)$/.exec(reqPath);
    if (tickerMatch) {
      const sym = tickerMatch[1].toUpperCase();
      const [chart, research] = await Promise.all([
        getCachedChart({ symbol: sym, sessionMode }),
        getCachedResearch(sym).catch(() => null),
      ]);
      return mdResponse(renderChartSummaryMarkdown(chart, research), 200, 60);
    }

    // Homepage "/" or "/signals"
    if (reqPath === '/' || reqPath === '/signals') {
      const preset = url.searchParams.get('preset');
      const skipEr = url.searchParams.get('skipEr') === '1' || url.searchParams.get('hideEr') === '1';
      const rawMinP = url.searchParams.get('minP');
      const rawMaxP = url.searchParams.get('maxP');
      const minP = rawMinP !== null ? Math.max(0, Number(rawMinP) || 0) : undefined;
      const maxP = rawMaxP !== null ? Math.max((minP ?? 0) + 1, Number(rawMaxP) || 200) : undefined;
      const rawSym = (url.searchParams.get('sym') || '').trim().toUpperCase();
      const validSym = /^[A-Z]{1,5}([.-][A-Z])?$/.test(rawSym) ? rawSym : '';

      const [signals, focusChart] = await Promise.all([
        getLiveSignals({ preset, sessionMode, minP, maxP, skipEr }),
        validSym ? getCachedChart({ symbol: validSym, sessionMode }).catch(() => null) : Promise.resolve(null),
      ]);
      return mdResponse(renderSignalsMarkdown(signals, focusChart), 200, 90);
    }

    // Agent-friendly Markdown 404 for unknown paths
    const notFoundMd = `# 404 Not Found — ${SITE_NAME}

The requested path \`${reqPath}\` does not exist on ${SITE_NAME}.

## Available Agent & Data Resources
- **Live Actionable Signals (Markdown/HTML):** ${SITE_URL}/signals
- **Live Actionable Signals (JSON):** ${SITE_URL}/api/signals
- **Plain-Text Ticker List:** ${SITE_URL}/api/tickers
- **Single Ticker Analysis:** ${SITE_URL}/ticker/TLT (replace \`TLT\` with any US equity symbol)
- **Public MCP Server:** ${SITE_URL}/mcp
- **OpenAPI 3.1 Spec:** ${SITE_URL}/openapi.json
- **Agent Documentation:** ${SITE_URL}/docs
- **LLM Directory:** ${SITE_URL}/llms.txt
- **Sitemap:** ${SITE_URL}/sitemap.xml
`;
    return mdResponse(notFoundMd, 404, 0);
  } catch (err) {
    console.error('[api/markdown] error:', err);
    return mdResponse(
      `# Service Temporarily Unavailable\n\nUnable to render live market data right now. Retry shortly or check ${SITE_URL}/api/status.\n`,
      503,
      0
    );
  }
}
