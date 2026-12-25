import { NextResponse } from 'next/server';
import { buildCacheHeaders, resolveCredentials } from '@/lib/credentials';
import { hydrateInsiderSummaries } from '@/lib/insiders-cache';
import { parseCustomTickers } from '@/lib/universe';
import { fetchUpstreamJson } from '@/lib/upstream-proxy';
import type { InsiderSummary } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * Progressive, 12-hour cached SEC Form 4 Insider Buy vs Sell summary endpoint
 * for scanner table sorting. Respects Finnhub's 60 req/min free cap safely.
 */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const raw = url.searchParams.get('symbols') ?? '';
    const symbols = parseCustomTickers(raw, 60);
    if (symbols.length === 0) {
      return NextResponse.json({ summaries: {}, pendingSymbols: [] });
    }

    const creds = resolveCredentials(request);
    if (!creds.hasFinnhub) {
      const upstream = await fetchUpstreamJson<{
        summaries: Record<string, InsiderSummary>;
        pendingSymbols: string[];
      }>(`/api/insiders?symbols=${encodeURIComponent(symbols.join(','))}`, {
        request,
        timeoutMs: 12_000,
      });
      if (upstream && upstream.summaries) {
        return NextResponse.json(upstream, {
          headers:
            upstream.pendingSymbols?.length > 0
              ? { 'Cache-Control': 'private, no-store' }
              : buildCacheHeaders(false, 1800, 1800),
        });
      }
    }

    const { summaries, pendingSymbols } = await hydrateInsiderSummaries(
      symbols,
      creds.finnhubKey,
      20
    );

    const hasPending = pendingSymbols.length > 0;
    return NextResponse.json(
      { summaries, pendingSymbols },
      {
        headers: hasPending
          ? { 'Cache-Control': 'private, no-store' }
          : buildCacheHeaders(false, 1800, 1800),
      }
    );
  } catch (err) {
    console.error('[api/insiders] error:', err);
    return NextResponse.json(
      { summaries: {}, pendingSymbols: [] },
      { status: 200 }
    );
  }
}
