import { NextResponse } from 'next/server';
import { PUBLIC_CORS_HEADERS, SITE_NAME, SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: PUBLIC_CORS_HEADERS });
}

export function GET() {
  const spec = {
    openapi: '3.1.0',
    info: {
      title: `${SITE_NAME} API`,
      version: '1.0.0',
      summary: 'Real-time 30-day 2-hour 14-period Wilder RSI(14) US stock scanner and autonomous alert API',
      description:
        'Public, read-only, $0-cost market scanner API tracking 520 liquid US equities (S&P 500, Nasdaq-100, and major ETFs) touching or crossing the 30 oversold line on 14-period Wilder RSI(14) over 30-day 2-hour consolidated SIP bars. Includes deduplicated alert IDs for autonomous agent polling, 7-day earnings warnings, and trailing 6-month SEC Form 4 insider buy/sell totals. Server cache refreshes every 120 seconds during Regular Trading Hours; poll no more frequently than once every 60-120 seconds.',
      contact: {
        name: `${SITE_NAME} Support`,
        url: `${SITE_URL}/contact`,
      },
    },
    servers: [{ url: SITE_URL, description: 'Production public read-only server' }],
    paths: {
      '/api/signals': {
        get: {
          operationId: 'getActionableSignals',
          summary: 'Poll live actionable RSI-30 alerts (recommended for autonomous agents)',
          description:
            'Returns deduplicated actionable RSI-30 alerts (crossed_above_30, crossed_below_30, touching_30, insider_oversold), each with a stable alertId, earnings warning flag, SEC Form 4 insider summary, and recommended polling cadence.',
          parameters: [
            {
              name: 'preset',
              in: 'query',
              description: 'Watchlist preset ID',
              schema: {
                type: 'string',
                enum: ['all', 'semis', 'megacap', 'ai_cloud', 'financials', 'healthcare', 'consumer', 'energy_ind', 'defensive', 'etfs'],
                default: 'all',
              },
            },
            {
              name: 'minP',
              in: 'query',
              description: 'Minimum share price in USD',
              schema: { type: 'number', minimum: 0, default: 30 },
            },
            {
              name: 'maxP',
              in: 'query',
              description: 'Maximum share price in USD',
              schema: { type: 'number', minimum: 1, default: 200 },
            },
            {
              name: 'skipEr',
              in: 'query',
              description: 'Set to 1 to exclude stocks reporting earnings within 7 days',
              schema: { type: 'string', enum: ['0', '1'], default: '0' },
            },
            {
              name: 'session',
              in: 'query',
              description: 'Candle session window (rth = 9:30-16:00 ET, ext = 4:00-20:00 ET)',
              schema: { type: 'string', enum: ['rth', 'ext'], default: 'rth' },
            },
            {
              name: 'sym',
              in: 'query',
              description: 'Optional focus ticker symbol to include full 30D 2H technical snapshot',
              schema: { type: 'string', pattern: '^[A-Z]{1,5}([.-][A-Z])?$' },
            },
            {
              name: 'format',
              in: 'query',
              description: 'Response format override (also honors Accept: text/markdown)',
              schema: { type: 'string', enum: ['json', 'markdown', 'text'], default: 'json' },
            },
          ],
          responses: {
            '200': {
              description: 'Live actionable signals payload',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/SignalsResponse' },
                },
                'text/markdown': {
                  schema: { type: 'string' },
                },
              },
            },
            '500': {
              description: 'Structured problem details error',
              content: {
                'application/problem+json': {
                  schema: { $ref: '#/components/schemas/ProblemError' },
                },
              },
            },
          },
        },
      },
      '/api/tickers': {
        get: {
          operationId: 'getTickerList',
          summary: 'Fetch plain-text matching ticker symbols only',
          description:
            'Returns a comma- or newline-separated plain-text list of liquid US equities matching the requested RSI-30 filter.',
          parameters: [
            {
              name: 'mode',
              in: 'query',
              schema: {
                type: 'string',
                enum: ['oversold_radar', 'touching', 'crossed_above', 'crossed_below', 'all_on_deck'],
                default: 'oversold_radar',
              },
            },
            {
              name: 'format',
              in: 'query',
              schema: { type: 'string', enum: ['comma', 'lines'], default: 'comma' },
            },
            { name: 'minP', in: 'query', schema: { type: 'number', default: 30 } },
            { name: 'maxP', in: 'query', schema: { type: 'number', default: 200 } },
            { name: 'preset', in: 'query', schema: { type: 'string', default: 'all' } },
          ],
          responses: {
            '200': {
              description: 'Plain-text ticker symbols',
              content: { 'text/plain': { schema: { type: 'string', example: 'TLT, LEN, TGT, HAS' } } },
            },
          },
        },
      },
      '/api/scan': {
        get: {
          operationId: 'getFullScan',
          summary: 'Fetch complete scanner rows with RSI sparklines, earnings, and insider summaries',
          parameters: [
            { name: 'session', in: 'query', schema: { type: 'string', enum: ['rth', 'ext'], default: 'rth' } },
            { name: 'minP', in: 'query', schema: { type: 'number', default: 30 } },
            { name: 'maxP', in: 'query', schema: { type: 'number', default: 200 } },
            { name: 'symbols', in: 'query', description: 'Optional comma-separated custom tickers (max 30)', schema: { type: 'string' } },
          ],
          responses: {
            '200': {
              description: 'Full scanner sweep JSON',
              content: { 'application/json': { schema: { type: 'object' } } },
            },
          },
        },
      },
      '/api/chart/{symbol}': {
        get: {
          operationId: 'getTickerChart',
          summary: 'Fetch 30-day 2-hour OHLCV bars and technical indicators for a single ticker',
          description:
            'Returns 30-day 2-hour candlesticks alongside 14-period Wilder RSI(14), Session VWAP, Bollinger Bands (20,2), and Donchian Channels (20).',
          parameters: [
            {
              name: 'symbol',
              in: 'path',
              required: true,
              description: 'US stock or ETF ticker symbol (e.g. TLT, LEN)',
              schema: { type: 'string', pattern: '^[A-Z]{1,5}([.-][A-Z])?$' },
            },
            { name: 'session', in: 'query', schema: { type: 'string', enum: ['rth', 'ext'], default: 'rth' } },
          ],
          responses: {
            '200': {
              description: '30D 2H chart and indicator arrays',
              content: { 'application/json': { schema: { type: 'object' } } },
            },
            '400': {
              description: 'Invalid ticker symbol',
              content: { 'application/problem+json': { schema: { $ref: '#/components/schemas/ProblemError' } } },
            },
          },
        },
      },
      '/api/research/{symbol}': {
        get: {
          operationId: 'getTickerResearch',
          summary: 'Fetch earnings date, 6-month SEC Form 4 insider buys/sells, fundamentals, news, and SEC filings',
          parameters: [
            {
              name: 'symbol',
              in: 'path',
              required: true,
              schema: { type: 'string', pattern: '^[A-Z]{1,5}([.-][A-Z])?$' },
            },
          ],
          responses: {
            '200': {
              description: 'Ticker catalyst and fundamental dossier',
              content: { 'application/json': { schema: { type: 'object' } } },
            },
            '400': {
              description: 'Invalid ticker symbol',
              content: { 'application/problem+json': { schema: { $ref: '#/components/schemas/ProblemError' } } },
            },
          },
        },
      },
      '/api/status': {
        get: {
          operationId: 'getMarketStatus',
          summary: 'Check live NYSE market clock status and scanner universe count',
          responses: {
            '200': {
              description: 'Market status JSON',
              content: { 'application/json': { schema: { type: 'object' } } },
            },
          },
        },
      },
    },
    components: {
      schemas: {
        ActionableAlert: {
          type: 'object',
          required: ['alertId', 'priority', 'category', 'symbol', 'price', 'rsi', 'prevRsi', 'erWithin7d', 'actionHint'],
          properties: {
            alertId: { type: 'string', description: 'Stable deduplication key per ticker, signal category, and 2H bar' },
            priority: { type: 'string', enum: ['high', 'medium', 'watch'] },
            category: { type: 'string', enum: ['crossed_above_30', 'crossed_below_30', 'touching_30', 'insider_oversold'] },
            symbol: { type: 'string' },
            name: { type: 'string' },
            price: { type: 'number' },
            changePct: { type: 'number' },
            rsi: { type: 'number' },
            prevRsi: { type: 'number' },
            erWithin7d: { type: 'boolean' },
            earningsDate: { type: ['string', 'null'] },
            insiderBuys: { type: ['integer', 'null'] },
            insiderSells: { type: ['integer', 'null'] },
            insiderNetUsd: { type: ['number', 'null'] },
            actionHint: { type: 'string' },
            tickerUrl: { type: 'string', format: 'uri' },
          },
        },
        SignalsResponse: {
          type: 'object',
          required: ['generatedAt', 'marketStatus', 'pollRecommendation', 'summary', 'actionableAlerts', 'tickers'],
          properties: {
            site: { type: 'string' },
            generatedAt: { type: 'string', format: 'date-time' },
            summary: { type: 'string' },
            marketStatus: {
              type: 'object',
              properties: {
                phase: { type: 'string', enum: ['open', 'pre_market', 'after_hours', 'closed'] },
                label: { type: 'string' },
                isOpen: { type: 'boolean' },
              },
            },
            pollRecommendation: {
              type: 'object',
              properties: {
                recommendedIntervalSec: { type: 'integer' },
                reason: { type: 'string' },
                deduplicationHint: { type: 'string' },
              },
            },
            actionableAlerts: {
              type: 'array',
              items: { $ref: '#/components/schemas/ActionableAlert' },
            },
            tickers: { type: 'array', items: { type: 'string' } },
          },
        },
        ProblemError: {
          type: 'object',
          required: ['status', 'code', 'title', 'detail'],
          properties: {
            type: { type: 'string', format: 'uri' },
            status: { type: 'integer' },
            code: { type: 'string' },
            title: { type: 'string' },
            detail: { type: 'string' },
            hint: { type: 'string' },
          },
        },
      },
    },
  };

  return NextResponse.json(spec, {
    status: 200,
    headers: {
      'Content-Type': 'application/openapi+json; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=86400',
      ...PUBLIC_CORS_HEADERS,
    },
  });
}
