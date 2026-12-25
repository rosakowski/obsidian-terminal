import { NextResponse } from 'next/server';
import { fetchAlpacaMarketStatus } from '@/lib/alpaca';
import { getOrSetCache } from '@/lib/cache';
import { getPresetById } from '@/lib/presets';
import { getCachedResearch } from '@/lib/research-service';
import {
  getCachedChart,
  getCachedScan,
  getServerEnvCredentials,
} from '@/lib/scanner-service';
import {
  getLiveSignals,
  renderChartSummaryMarkdown,
  renderSignalsMarkdown,
} from '@/lib/signals';
import { PUBLIC_CORS_HEADERS, SITE_NAME, SITE_URL } from '@/lib/site';
import type { SessionMode } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MCP_SERVER_INFO = {
  name: 'obsidian-terminal',
  version: '1.0.0',
};

const MCP_TOOLS = [
  {
    name: 'get_actionable_signals',
    description:
      'Poll live actionable 30-day 2-hour 14-period Wilder RSI(14) stock alerts across 520 liquid US equities ($30-$200 by default). Returns deduplicated alertId values for autonomous notification loops, earnings risk flags (erWithin7d), 6-month SEC Form 4 insider buy/sell totals, and recommended poll interval.',
    inputSchema: {
      type: 'object',
      properties: {
        preset: {
          type: 'string',
          description:
            'Optional watchlist preset: all, semis, megacap, ai_cloud, financials, healthcare, consumer, energy_ind, defensive, etfs',
          default: 'all',
        },
        minP: {
          type: 'number',
          description: 'Minimum share price filter in USD (default 30)',
          default: 30,
        },
        maxP: {
          type: 'number',
          description: 'Maximum share price filter in USD (default 200)',
          default: 200,
        },
        skipEr: {
          type: 'boolean',
          description: 'Exclude stocks reporting earnings within 7 days',
          default: false,
        },
        session: {
          type: 'string',
          enum: ['rth', 'ext'],
          description: 'Candle session window: rth (9:30-16:00 ET) or ext (4:00-20:00 ET)',
          default: 'rth',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_ticker_list',
    description:
      'Return only the matching ticker symbols (no extra chart payload) filtered by 2H Wilder RSI(14) mode and price range.',
    inputSchema: {
      type: 'object',
      properties: {
        mode: {
          type: 'string',
          enum: ['oversold_radar', 'touching', 'crossed_above', 'crossed_below', 'all_on_deck'],
          description: 'Filter mode (default oversold_radar = closest to RSI 30)',
          default: 'oversold_radar',
        },
        preset: {
          type: 'string',
          description: 'Watchlist preset ID (default all)',
          default: 'all',
        },
        minP: { type: 'number', default: 30 },
        maxP: { type: 'number', default: 200 },
        skipEr: { type: 'boolean', default: false },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_ticker_analysis',
    description:
      'Fetch complete 30-day 2-hour 14-period Wilder RSI(14) technicals (Price, RSI, prior RSI, Session VWAP, Bollinger Bands 20/2, Donchian 20, 30D range) plus upcoming earnings, 52-week range, SEC Form 4 insider buys vs sells, and recent headlines for any US stock or ETF.',
    inputSchema: {
      type: 'object',
      required: ['symbol'],
      properties: {
        symbol: {
          type: 'string',
          description: 'US stock or ETF ticker symbol (e.g. TLT, LEN, TGT)',
        },
        session: {
          type: 'string',
          enum: ['rth', 'ext'],
          default: 'rth',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_market_status',
    description:
      'Check whether the NYSE/Nasdaq equity session is currently open, pre-market, after-hours, or closed, along with next open/close timestamps and recommended polling cadence.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
];

const MCP_RESOURCES = [
  {
    uri: 'obsidian://signals/live',
    name: 'Live RSI-30 Actionable Signals',
    description: 'Real-time 30D 2H Wilder RSI(14) actionable stock alerts in Markdown',
    mimeType: 'text/markdown',
  },
  {
    uri: 'obsidian://tickers/default',
    name: 'Closest-to-30 Ticker List',
    description: 'Comma-separated list of $30-$200 US equities closest to RSI 30',
    mimeType: 'text/plain',
  },
];

function jsonRpcOk(id: unknown, result: unknown) {
  return NextResponse.json(
    { jsonrpc: '2.0', id: id ?? null, result },
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        ...PUBLIC_CORS_HEADERS,
      },
    }
  );
}

function jsonRpcError(id: unknown, code: number, message: string, httpStatus = 200) {
  return NextResponse.json(
    { jsonrpc: '2.0', id: id ?? null, error: { code, message } },
    {
      status: httpStatus,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        ...PUBLIC_CORS_HEADERS,
      },
    }
  );
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: PUBLIC_CORS_HEADERS });
}

/**
 * GET /mcp: Human- & Agent-readable MCP Server discovery/quickstart page.
 * Honors Accept: text/markdown with Vary: Accept.
 */
export function GET(request: Request) {
  const accept = (request.headers.get('accept') || '').toLowerCase();
  const wantsMd = accept.includes('text/markdown') || accept.includes('text/plain');

  const md = `# ${SITE_NAME} — Public Streamable HTTP MCP Server

Connect any MCP-compatible Gemini agent (Antigravity, Gemini CLI, Google ADK, AI Studio, Cursor, Claude) to this zero-auth, $0 read-only MCP endpoint:

- **Endpoint URL (POST JSON-RPC 2.0):** \`${SITE_URL}/mcp\`
- **Authentication:** None required (public read-only)
- **Transport:** Streamable HTTP (stateless JSON-RPC 2.0)

## Available Tools
1. \`get_actionable_signals\` — Poll live 30D 2H Wilder RSI(14) touches, crosses, earnings warnings, 6M SEC Form 4 insider buying, and deduplicated \`alertId\`s.
2. \`get_ticker_list\` — Plain ticker list matching RSI-30 criteria.
3. \`get_ticker_analysis\` — Complete 30D 2H technical indicators + earnings + SEC Form 4 insiders + news for any ticker (e.g., \`TLT\`, \`LEN\`).
4. \`get_market_status\` — Live NYSE market status and recommended poll interval.

## Example JSON-RPC Tool Call
\`\`\`bash
curl -sS -X POST '${SITE_URL}/mcp' \\
  -H 'Content-Type: application/json' \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_actionable_signals","arguments":{"skipEr":true}}}'
\`\`\`

## Additional Machine-Readable Endpoints
- Actionable Signals JSON: ${SITE_URL}/api/signals
- Zero-JS HTML Signals Page: ${SITE_URL}/signals
- OpenAPI 3.1 Spec: ${SITE_URL}/openapi.json
- Live RSS 2.0 Feed: ${SITE_URL}/feed.xml
- Full Agent Docs: ${SITE_URL}/docs
`;

  if (wantsMd) {
    return new NextResponse(md, {
      status: 200,
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Cache-Control': 'public, max-age=300, s-maxage=3600',
        Vary: 'Accept',
        ...PUBLIC_CORS_HEADERS,
      },
    });
  }

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Obsidian Terminal MCP Server — Public Streamable HTTP Endpoint</title>
  <meta name="description" content="Connect Gemini, Antigravity, or any MCP agent to Obsidian Terminal's free zero-auth Streamable HTTP MCP server for live 30D 2H Wilder RSI(14) stock alerts." />
  <link rel="canonical" href="${SITE_URL}/mcp" />
  <style>
    body { margin:0; padding:32px 20px; background:#040507; color:#eef2f6; font-family:ui-sans-serif,system-ui,sans-serif; line-height:1.6; }
    main { max-width:860px; margin:0 auto; }
    h1,h2 { color:#fff; letter-spacing:0.02em; }
    code, pre { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; background:#0d111a; border:1px solid #1e2738; border-radius:6px; }
    code { padding:2px 6px; color:#00d4ff; font-size:0.9em; }
    pre { padding:14px; overflow-x:auto; color:#d7e3f4; font-size:0.85em; }
    a { color:#00d4ff; text-decoration:none; }
    a:hover { text-decoration:underline; }
    .card { background:#080b12; border:1px solid #1b2230; border-radius:8px; padding:18px; margin:16px 0; }
  </style>
</head>
<body>
  <main>
    <p><a href="${SITE_URL}/">← Back to Obsidian Terminal</a> · <a href="${SITE_URL}/docs">Agent Docs</a> · <a href="${SITE_URL}/signals">Live Signals</a></p>
    <h1>Obsidian Terminal — Public MCP Server</h1>
    <p>Zero-auth, $0-cost Streamable HTTP Model Context Protocol (MCP) server exposing live 30-day 2-hour 14-period Wilder RSI(14) stock alerts, deduplicated <code>alertId</code>s, earnings risk flags, and SEC Form 4 insider filings.</p>
    <div class="card">
      <h2>Connection Details</h2>
      <ul>
        <li><strong>Streamable HTTP Endpoint (POST):</strong> <code>${SITE_URL}/mcp</code></li>
        <li><strong>Authentication:</strong> None (public read-only)</li>
        <li><strong>Protocol:</strong> MCP JSON-RPC 2.0 (<code>initialize</code>, <code>tools/list</code>, <code>tools/call</code>, <code>resources/list</code>, <code>resources/read</code>)</li>
      </ul>
    </div>
    <div class="card">
      <h2>Exposed MCP Tools</h2>
      <ul>
        <li><code>get_actionable_signals</code> — Poll live RSI-30 crosses/touches, earnings guardrails, insider flow, and stable <code>alertId</code>s for autonomous alerts.</li>
        <li><code>get_ticker_list</code> — Matching ticker symbols only.</li>
        <li><code>get_ticker_analysis</code> — Full 30D 2H RSI(14), VWAP, Bollinger(20,2), Donchian(20), earnings, insiders, and news for any ticker.</li>
        <li><code>get_market_status</code> — NYSE market open/closed phase and recommended poll interval.</li>
      </ul>
    </div>
    <div class="card">
      <h2>Quick Test (cURL)</h2>
      <pre>curl -sS -X POST '${SITE_URL}/mcp' \\
  -H 'Content-Type: application/json' \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_actionable_signals","arguments":{}}}'</pre>
    </div>
  </main>
</body>
</html>`;

  return new NextResponse(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=3600',
      Vary: 'Accept',
      ...PUBLIC_CORS_HEADERS,
    },
  });
}

/**
 * POST /mcp: Stateless Streamable HTTP MCP Server (JSON-RPC 2.0)
 */
export async function POST(request: Request) {
  let body: {
    jsonrpc?: string;
    id?: unknown;
    method?: string;
    params?: Record<string, unknown>;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonRpcError(null, -32700, 'Parse error: invalid JSON body', 400);
  }

  const { id, method, params } = body || {};
  if (!method || typeof method !== 'string') {
    return jsonRpcError(id, -32600, 'Invalid Request: missing method', 400);
  }

  try {
    switch (method) {
      case 'initialize': {
        const requestedVersion =
          typeof params?.protocolVersion === 'string'
            ? params.protocolVersion
            : '2025-03-26';
        return jsonRpcOk(id, {
          protocolVersion: requestedVersion,
          capabilities: {
            tools: { listChanged: false },
            resources: { subscribe: false, listChanged: false },
          },
          serverInfo: MCP_SERVER_INFO,
          instructions:
            'Use get_actionable_signals for autonomous live polling of 30D 2H Wilder RSI(14) stock alerts. Track alertId values across polls to avoid duplicate notifications, and respect pollRecommendation.recommendedIntervalSec.',
        });
      }

      case 'notifications/initialized':
        return new NextResponse(null, { status: 202, headers: PUBLIC_CORS_HEADERS });

      case 'ping':
        return jsonRpcOk(id, {});

      case 'tools/list':
        return jsonRpcOk(id, { tools: MCP_TOOLS });

      case 'resources/list':
        return jsonRpcOk(id, { resources: MCP_RESOURCES });

      case 'resources/read': {
        const uri = typeof params?.uri === 'string' ? params.uri : '';
        if (uri === 'obsidian://signals/live') {
          const signals = await getLiveSignals();
          return jsonRpcOk(id, {
            contents: [
              {
                uri,
                mimeType: 'text/markdown',
                text: renderSignalsMarkdown(signals),
              },
            ],
          });
        }
        if (uri === 'obsidian://tickers/default') {
          const signals = await getLiveSignals();
          return jsonRpcOk(id, {
            contents: [
              {
                uri,
                mimeType: 'text/plain',
                text: signals.tickers.join(', '),
              },
            ],
          });
        }
        return jsonRpcError(id, -32602, `Unknown resource URI: ${uri}`);
      }

      case 'tools/call': {
        const toolName = typeof params?.name === 'string' ? params.name : '';
        const args = (params?.arguments && typeof params.arguments === 'object'
          ? params.arguments
          : {}) as Record<string, unknown>;

        if (toolName === 'get_actionable_signals') {
          const sessionMode: SessionMode = args.session === 'ext' ? 'ext' : 'rth';
          const preset = typeof args.preset === 'string' ? args.preset : undefined;
          const minP = typeof args.minP === 'number' ? args.minP : undefined;
          const maxP = typeof args.maxP === 'number' ? args.maxP : undefined;
          const skipEr = Boolean(args.skipEr);
          const signals = await getLiveSignals({
            preset,
            sessionMode,
            minP,
            maxP,
            skipEr,
          });
          return jsonRpcOk(id, {
            content: [
              { type: 'text', text: renderSignalsMarkdown(signals) },
            ],
            structuredContent: signals,
          });
        }

        if (toolName === 'get_ticker_list') {
          const mode = typeof args.mode === 'string' ? args.mode : 'oversold_radar';
          const preset = getPresetById(typeof args.preset === 'string' ? args.preset : null);
          const minP = typeof args.minP === 'number' ? Math.max(0, args.minP) : 30;
          const maxP = typeof args.maxP === 'number' ? Math.max(minP + 1, args.maxP) : 200;
          const skipEr = Boolean(args.skipEr);

          const scan = await getCachedScan({
            symbols: preset.symbols,
            sessionMode: 'rth',
            minP,
            maxP,
          });
          const tickers = scan.rows
            .filter((r) => {
              if (r.price < minP || r.price > maxP) return false;
              if (skipEr && r.erWithin7d) return false;
              if (mode === 'touching') {
                return (
                  (r.rsi >= 28 && r.rsi <= 32) ||
                  r.signal === 'crossed_below' ||
                  r.signal === 'crossed_above'
                );
              }
              if (mode === 'crossed_below') return r.signal === 'crossed_below';
              if (mode === 'crossed_above') return r.signal === 'crossed_above';
              if (mode === 'all_on_deck') return r.rsi < 38;
              return true;
            })
            .map((r) => r.symbol);

          return jsonRpcOk(id, {
            content: [{ type: 'text', text: tickers.join(', ') }],
            structuredContent: {
              count: tickers.length,
              mode,
              preset: preset.id,
              minP,
              maxP,
              marketStatus: scan.marketStatus.label,
              updatedAt: scan.cachedAt,
              tickers,
            },
          });
        }

        if (toolName === 'get_ticker_analysis') {
          const rawSym = typeof args.symbol === 'string' ? args.symbol.trim().toUpperCase() : '';
          if (!rawSym || !/^[A-Z]{1,5}([.-][A-Z])?$/.test(rawSym)) {
            return jsonRpcError(id, -32602, 'Invalid or missing symbol parameter (e.g. TLT, LEN)');
          }
          const sessionMode: SessionMode = args.session === 'ext' ? 'ext' : 'rth';
          const [chart, research] = await Promise.all([
            getCachedChart({ symbol: rawSym, sessionMode }),
            getCachedResearch(rawSym).catch(() => null),
          ]);
          const md = renderChartSummaryMarkdown(chart, research);
          return jsonRpcOk(id, {
            content: [{ type: 'text', text: md }],
            structuredContent: {
              symbol: chart.symbol,
              name: chart.name,
              sector: chart.sector,
              marketStatus: chart.marketStatus,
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
              avgVolume: chart.avgVolume,
              earnings: research?.earnings ?? null,
              erWithin7d: research?.erWithin7d ?? false,
              metrics: research?.metrics ?? null,
              insiders: research
                ? {
                    buysCount: research.insiders.buysCount,
                    sellsCount: research.insiders.sellsCount,
                    buyValue: research.insiders.buyValue,
                    sellValue: research.insiders.sellValue,
                    netValue: research.insiders.buyValue - research.insiders.sellValue,
                  }
                : null,
              cachedAt: chart.cachedAt,
            },
          });
        }

        if (toolName === 'get_market_status') {
          const creds = getServerEnvCredentials();
          const alpacaAuth =
            creds.hasAlpaca && creds.alpacaKeyId && creds.alpacaSecretKey
              ? { keyId: creds.alpacaKeyId, secretKey: creds.alpacaSecretKey }
              : null;
          const clock = await getOrSetCache(
            'alpaca:clock',
            45,
            ['clock'],
            () => fetchAlpacaMarketStatus(alpacaAuth),
            false
          );
          const status = clock.data;
          const recommendedPollSec = status.isOpen ? 120 : 1800;
          return jsonRpcOk(id, {
            content: [
              {
                type: 'text',
                text: `Market Status: ${status.label} (phase: ${status.phase}, isOpen: ${status.isOpen}). Recommended agent poll interval: ${recommendedPollSec}s.`,
              },
            ],
            structuredContent: {
              marketStatus: status,
              recommendedPollIntervalSec: recommendedPollSec,
            },
          });
        }

        return jsonRpcError(id, -32601, `Unknown tool: ${toolName}`);
      }

      default:
        return jsonRpcError(id, -32601, `Method not found: ${method}`);
    }
  } catch (err) {
    console.error('[mcp] execution error:', err);
    return jsonRpcError(id, -32603, 'Internal server error while querying market data');
  }
}
