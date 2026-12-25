import { NextResponse } from 'next/server';
import { buildCacheHeaders, resolveCredentials } from '@/lib/credentials';
import { getCachedChart } from '@/lib/scanner-service';
import type { SessionMode } from '@/lib/types';

export const dynamic = 'force-dynamic';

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
      return NextResponse.json({ error: 'Invalid ticker symbol' }, { status: 400 });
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
    return NextResponse.json(
      { error: 'Failed to load chart data' },
      { status: 500 }
    );
  }
}
