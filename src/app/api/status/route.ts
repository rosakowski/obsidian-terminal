import { NextResponse } from 'next/server';
import { fetchAlpacaMarketStatus } from '@/lib/alpaca';
import { getOrSetCache } from '@/lib/cache';
import { buildCacheHeaders, resolveCredentials } from '@/lib/credentials';
import { DEFAULT_SYMBOLS } from '@/lib/universe';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const creds = resolveCredentials(request);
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
    return NextResponse.json(
      { error: 'Failed to inspect market status' },
      { status: 500 }
    );
  }
}
