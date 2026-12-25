import { NextResponse } from 'next/server';
import { fetchAlpacaMarketStatus } from '@/lib/alpaca';
import { getOrSetCache } from '@/lib/cache';
import { buildCacheHeaders, resolveCredentials } from '@/lib/credentials';
import { apiErrorJson, PUBLIC_CORS_HEADERS } from '@/lib/site';
import { DEFAULT_SYMBOLS } from '@/lib/universe';
import { fetchUpstreamJson } from '@/lib/upstream-proxy';

export const dynamic = 'force-dynamic';

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: PUBLIC_CORS_HEADERS });
}

export async function GET(request: Request) {
  try {
    const creds = resolveCredentials(request);
    if (!creds.hasAlpaca) {
      const upstream = await fetchUpstreamJson<Record<string, unknown>>('/api/status', {
        request,
        timeoutMs: 8_000,
      });
      if (upstream && upstream.marketStatus) {
        return NextResponse.json(
          { ...upstream, upstreamProxy: true },
          { headers: buildCacheHeaders(false, 30, 30) }
        );
      }
    }

    const alpacaAuth =
      creds.hasAlpaca && creds.alpacaKeyId && creds.alpacaSecretKey
        ? { keyId: creds.alpacaKeyId, secretKey: creds.alpacaSecretKey }
        : null;

    const cachedClock = await getOrSetCache(
      'alpaca:clock',
      45,
      ['clock'],
      () => fetchAlpacaMarketStatus(alpacaAuth),
      creds.isByok
    );

    return NextResponse.json(
      {
        marketStatus: cachedClock.data,
        dataMode: creds.dataMode,
        hasServerAlpaca: Boolean(
          process.env.APCA_API_KEY_ID && process.env.APCA_API_SECRET_KEY
        ),
        hasServerFinnhub: Boolean(process.env.FINNHUB_API_KEY),
        universeCount: DEFAULT_SYMBOLS.length,
        checkedAt: new Date().toISOString(),
      },
      { headers: buildCacheHeaders(creds.isByok, 30, 30) }
    );
  } catch (err) {
    console.error('[api/status] error:', err);
    return apiErrorJson({
      status: 500,
      code: 'status_unavailable',
      title: 'Market Status Unavailable',
      detail: 'Failed to inspect NYSE market status right now.',
    });
  }
}
