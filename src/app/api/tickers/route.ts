import { NextResponse } from 'next/server';
import { getPresetById } from '@/lib/presets';
import { getCachedScan } from '@/lib/scanner-service';
import type { SessionMode } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * Plain-text ticker-only endpoint for quick copy, scripts, or AI tools:
 *   GET /api/tickers                          -> comma-separated closest-to-30 $30-$200 tickers
 *   GET /api/tickers?mode=touching            -> strictly touching/crossing 30 (28-32)
 *   GET /api/tickers?mode=all_on_deck         -> all < 38
 *   GET /api/tickers?format=lines             -> one symbol per line
 *   GET /api/tickers?preset=semis             -> specific watchlist preset
 */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const sessionMode: SessionMode =
      url.searchParams.get('session') === 'ext' ? 'ext' : 'rth';
    const mode = url.searchParams.get('mode') || 'oversold_radar';
    const format = url.searchParams.get('format') === 'lines' ? 'lines' : 'comma';
    const minP = Math.max(0, Number(url.searchParams.get('minP') ?? 30) || 30);
    const maxP = Math.max(minP + 1, Number(url.searchParams.get('maxP') ?? 200) || 200);
    const preset = getPresetById(url.searchParams.get('preset'));

    const scan = await getCachedScan({
      symbols: preset.symbols,
      sessionMode,
      minP,
      maxP,
    });

    const filtered = scan.rows.filter((r) => {
      if (r.price < minP || r.price > maxP) return false;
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
    });

    const symbols = filtered.map((r) => r.symbol);
    const text = format === 'lines' ? symbols.join('\n') : symbols.join(', ');

    return new NextResponse(text, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'public, max-age=15, s-maxage=120, stale-while-revalidate=60',
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch (err) {
    console.error('[api/tickers] error:', err);
    return NextResponse.json(
      {
        status: 500,
        code: 'tickers_unavailable',
        title: 'Ticker List Unavailable',
        detail: 'Unable to fetch matching RSI-30 ticker symbols right now.',
      },
      {
        status: 500,
        headers: {
          'Content-Type': 'application/problem+json; charset=utf-8',
          'Access-Control-Allow-Origin': '*',
        },
      }
    );
  }
}
