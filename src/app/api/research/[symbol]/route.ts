import { NextResponse } from 'next/server';
import { buildCacheHeaders, resolveCredentials } from '@/lib/credentials';
import { getCachedResearch } from '@/lib/research-service';
import { apiErrorJson, PUBLIC_CORS_HEADERS } from '@/lib/site';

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
        hint: 'Provide 1 to 5 uppercase letters (e.g. /api/research/LEN or /api/research/TLT).',
      });
    }

    const creds = resolveCredentials(request);
    const data = await getCachedResearch(symbol, creds);

    return NextResponse.json(data, {
      headers: buildCacheHeaders(creds.isByok || !creds.hasFinnhub, 900, 900),
    });
  } catch (err) {
    console.error('[api/research] error:', err);
    return apiErrorJson({
      status: 500,
      code: 'research_unavailable',
      title: 'Ticker Research Unavailable',
      detail: 'Failed to load earnings, SEC Form 4 insiders, and news. Retry shortly.',
    });
  }
}
