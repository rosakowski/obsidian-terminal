import { NextResponse } from 'next/server';

export const dynamic = 'force-static';

export function GET() {
  const body = `# Obsidian Terminal — 30-Day 2-Hour Wilder RSI(14) Stock Scanner

> Live US equities scanner tracking 520 liquid S&P 500 & Nasdaq-100 stocks priced between $30 and $200 that are approaching, touching, or crossing the 30 oversold line on 14-period Wilder RSI(14) using 30-day 2-hour candlesticks.

## Live HTML Pages (Full Server-Side Rendered)
- Main Scanner (Closest to RSI 30): https://obsidian-terminal-swart.vercel.app/
- Specific Ticker View: https://obsidian-terminal-swart.vercel.app/?sym=TLT
- Preset Watchlists: https://obsidian-terminal-swart.vercel.app/?preset=semis (presets: all, semis, megacap, ai_cloud, financials, healthcare, consumer, energy_ind, defensive, etfs)

## Public Read-Only Endpoints
- Plain-Text Ticker List Only: https://obsidian-terminal-swart.vercel.app/api/tickers (optional params: ?mode=touching|all_on_deck|oversold_radar, ?format=lines|comma, ?minP=30&maxP=200, ?preset=semis)
- Full Scanner Feed (JSON): https://obsidian-terminal-swart.vercel.app/api/scan?session=rth
- Single Ticker 30D 2H Chart + Indicators (RSI(14), Bollinger 20/2, Donchian 20, VWAP): https://obsidian-terminal-swart.vercel.app/api/chart/TLT?session=rth
- Ticker Research (Earnings, SEC Form 4 Insiders, News, SEC EDGAR Filings): https://obsidian-terminal-swart.vercel.app/api/research/TLT
- Market Session Status: https://obsidian-terminal-swart.vercel.app/api/status
`;

  return new NextResponse(body, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=86400',
    },
  });
}
