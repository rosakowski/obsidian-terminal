import { NextResponse } from 'next/server';
import { buildCacheHeaders, resolveCredentials } from '@/lib/credentials';
import { getCachedScan } from '@/lib/scanner-service';
import { apiErrorJson, PUBLIC_CORS_HEADERS } from '@/lib/site';
import { parseCustomTickers } from '@/lib/universe';
import type { SessionMode } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: PUBLIC_CORS_HEADERS });
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const sessionMode: SessionMode =
      url.searchParams.get('session') === 'ext' ? 'ext' : 'rth';
    const forceRefresh = url.searchParams.get('refresh') === '1';
    const customRaw = url.searchParams.get('symbols');
    const customSymbols = customRaw ? parseCustomTickers(customRaw, 500) : [];

    const minP = Math.max(0, Number(url.searchParams.get('minP') ?? 30) || 30);
    const maxP = Math.max(minP + 1, Number(url.searchParams.get('maxP') ?? 200) || 200);
    const creds = resolveCredentials(request);

    const payload = await getCachedScan({
      symbols: customSymbols,
      sessionMode,
      minP,
      maxP,
      forceRefresh,
      creds,
    });

    return NextResponse.json(payload, {
      headers: buildCacheHeaders(
        creds.isByok || !creds.hasAlpaca,
        forceRefresh ? 45 : 120,
        60
      ),
    });
  } catch (err) {
    console.error('[api/scan] GET error:', err);
    return apiErrorJson({
      status: 500,
      code: 'scan_failed',
      title: 'Scanner Sweep Failed',
      detail: 'Unable to complete the 30D 2H RSI(14) sweep right now. Retry shortly.',
    });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      session?: string;
      symbols?: string[] | string;
      minP?: number;
      maxP?: number;
    };
    const sessionMode: SessionMode = body.session === 'ext' ? 'ext' : 'rth';
    const rawList = Array.isArray(body.symbols)
      ? body.symbols.join(',')
      : typeof body.symbols === 'string'
        ? body.symbols
        : '';

    const parsed = parseCustomTickers(rawList, 500);
    const creds = resolveCredentials(request);

    const payload = await getCachedScan({
      symbols: parsed,
      sessionMode,
      minP: typeof body.minP === 'number' ? body.minP : 0,
      maxP: typeof body.maxP === 'number' ? body.maxP : 10000,
      creds,
    });

    return NextResponse.json(payload, {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (err) {
    console.error('[api/scan] POST error:', err);
    return NextResponse.json(
      { error: 'Custom universe scan failed.' },
      { status: 500 }
    );
  }
}
