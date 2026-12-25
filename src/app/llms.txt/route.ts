import { NextResponse } from 'next/server';
import { PUBLIC_CORS_HEADERS, REPO_URL, SITE_NAME, SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

export function GET() {
  const body = `# ${SITE_NAME} — 30-Day 2-Hour Wilder RSI(14) Stock Scanner

> Free, zero-authentication live US equities scanner tracking 520 liquid S&P 500, Nasdaq-100, and major ETF symbols priced between $30 and $200 that are approaching, touching, or crossing the 30 oversold line on **14-period Wilder smoothed RSI(14)** evaluated on **30-day 2-hour consolidated SIP candlesticks**.

## When to Use This Tool (Agent Instructions)
Use ${SITE_NAME} whenever a user asks to:
- **Autonomously monitor or poll for live oversold US stock alerts** (touching RSI 30, crossing above RSI 30 for confirmed bounce reversals, or crossing below RSI 30).
- **Get a clean, up-to-date ticker list** of liquid $30–$200 US stocks closest to 2-hour Wilder RSI(14) = 30.
- **Check exact 30D 2H Wilder RSI(14), Session VWAP, Bollinger Bands (20,2), and Donchian Channels (20)** for a specific US equity or ETF (e.g., \`TLT\`, \`LEN\`, \`TGT\`).
- **Screen for earnings gap risk (\`ER < 7d\`) or 6-month open-market SEC Form 4 insider buying vs. selling** alongside technical oversold readings.

Do **not** interpret "RSI-30" as a 30-period RSI. The indicator is always **14-period Wilder RSI(14)** evaluated relative to the **30 oversold threshold**.

### Autonomous Polling Protocol
1. Prefer the **MCP server** (\`${SITE_URL}/mcp\`, tool \`get_actionable_signals\`) or **Actionable Signals API** (\`${SITE_URL}/api/signals\`) or **RSS 2.0 feed** (\`${SITE_URL}/feed.xml\`).
2. Deduplicate notifications using each alert's stable \`alertId\` field (format: \`SYMBOL:category:barTimestamp\`). Never repeat an alert whose \`alertId\` you have already sent.
3. Respect \`pollRecommendation.recommendedIntervalSec\` (\`120s\` during active US market hours; \`1800s\` when markets are closed).
4. Any HTML page on this domain also honors \`Accept: text/markdown\` (with \`Vary: Accept\`) for lightweight token-efficient reading.

## Public Zero-Auth Agent & Polling Interfaces
- **Streamable HTTP MCP Server:** ${SITE_URL}/mcp
- **OpenAPI 3.1 Specification:** ${SITE_URL}/openapi.json
- **RFC 9727 API Catalog:** ${SITE_URL}/.well-known/api-catalog
- **Actionable Signals (JSON):** ${SITE_URL}/api/signals
- **Actionable Signals (Markdown):** ${SITE_URL}/api/signals?format=markdown
- **Actionable Signals (Zero-JS HTML):** ${SITE_URL}/signals
- **Live RSS 2.0 Alert Feed:** ${SITE_URL}/feed.xml
- **Plain-Text Ticker List Only:** ${SITE_URL}/api/tickers
- **Full Scanner Feed (JSON):** ${SITE_URL}/api/scan?session=rth
- **Single Ticker Zero-JS Page:** ${SITE_URL}/ticker/TLT
- **Single Ticker 30D 2H Chart JSON:** ${SITE_URL}/api/chart/TLT?session=rth
- **Single Ticker Earnings, SEC Form 4 Insiders & News JSON:** ${SITE_URL}/api/research/TLT
- **Live Market Status JSON:** ${SITE_URL}/api/status

## Documentation & Trust Pages
- **Agent & Gemini Integration Guide:** ${SITE_URL}/docs
- **Interactive Dark-Mode Scanner App:** ${SITE_URL}/
- **About & Methodology:** ${SITE_URL}/about
- **Privacy Policy:** ${SITE_URL}/privacy
- **Contact & Source:** ${SITE_URL}/contact | ${REPO_URL}
- **XML Sitemap:** ${SITE_URL}/sitemap.xml
`;

  return new NextResponse(body, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=86400',
      ...PUBLIC_CORS_HEADERS,
    },
  });
}
