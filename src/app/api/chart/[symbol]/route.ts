import { NextResponse } from 'next/server';
import { buildCacheHeaders, resolveCredentials } from '@/lib/credentials';
import { getCachedChart } from '@/lib/scanner-service';
import { apiErrorJson, PUBLIC_CORS_HEADERS } from '@/lib/site';
import type { SessionMode } from '@/lib/types';

export const dynamic = 'force-dynamic';

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: PUBLIC_CORS_HEADERS });
}

export async function GET(
  request: Request,
  context: { params: Promise<{ symbol: string }> }
) {
  try {
    const { symbol: rawSym } = await context.params;
    const symbol = decodeURIComponent(rawSym || '')
      .trim()
      .toUpperCase();

    if (!symbol || !/^[A-Z]{1,5}([.-][A-Z])?$/.test(symbol)) {
      return apiErrorJson({
        status: 400,
        code: 'invalid_symbol',
        title: 'Invalid Ticker Symbol',
        detail: `Ticker "${rawSym || ''}" is not a valid US equity symbol.`,
        hint: 'Provide 1 to 5 uppercase letters (e.g. /api/chart/TLT or /api/chart/LEN).',
      });
    }

    const url = new URL(request.url);
    const sessionMode: SessionMode =
      url.searchParams.get('session') === 'ext' ? 'ext' : 'rth';
    const creds = resolveCredentials(request);

    const data = await getCachedChart({ symbol, sessionMode, creds });

    return NextResponse.json(data, {
      headers: buildCacheHeaders(creds.isByok || !creds.hasAlpaca, 25, 25),
    });
  } catch (err) {
    console.error('[api/chart] error:', err);
    return apiErrorJson({
      status: 500,
      code: 'chart_unavailable',
      title: 'Chart Data Unavailable',
      detail: 'Failed to load 30-day 2-hour chart data. Retry shortly.',
    });
  }
}
