import { NextResponse } from 'next/server';
import {
  extractSnapshotLiveQuote,
  fetchAlpacaMarketStatus,
  fetchIexSnapshots,
} from '@/lib/alpaca';
import { getOrSetCache } from '@/lib/cache';
import { buildCacheHeaders, resolveCredentials } from '@/lib/credentials';
import { round2 } from '@/lib/indicators';
import { computeFallbackMarketStatus } from '@/lib/market-hours';
import { parseCustomTickers } from '@/lib/universe';
import { fetchUpstreamJson } from '@/lib/upstream-proxy';
import type { QuotesPatchItem, QuotesResponse } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * High-frequency live quote stitcher for top-50 On-Deck tickers during market hours.
 * Uses ONE single batched Alpaca IEX snapshot call (cached 20s across all shared visitors
 * = max 3 Alpaca calls/min total, 0 Finnhub calls/min).
 */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const symbolsRaw = url.searchParams.get('symbols') ?? '';
    const symbols = parseCustomTickers(symbolsRaw, 50);

    const creds = resolveCredentials(request);
    if (symbols.length === 0) {
      return NextResponse.json(
        {
          quotes: {},
          marketStatus: computeFallbackMarketStatus(),
          dataMode: creds.dataMode,
          fetchedAt: new Date().toISOString(),
        } satisfies QuotesResponse,
        { headers: { 'Cache-Control': 'private, no-store' } }
      );
    }

    if (!creds.hasAlpaca || !creds.alpacaKeyId || !creds.alpacaSecretKey) {
      const upstream = await fetchUpstreamJson<QuotesResponse>(
        `/api/quotes?symbols=${encodeURIComponent(symbols.join(','))}`,
        { request, timeoutMs: 10_000 }
      );
      if (upstream && upstream.quotes) {
        return NextResponse.json(upstream, {
          headers: buildCacheHeaders(false, 15, 10),
        });
      }
      return NextResponse.json(
        {
          quotes: {},
          marketStatus: computeFallbackMarketStatus(),
          dataMode: creds.dataMode,
          fetchedAt: new Date().toISOString(),
        } satisfies QuotesResponse,
        { headers: { 'Cache-Control': 'private, no-store' } }
      );
    }

    const alpacaAuth = {
      keyId: creds.alpacaKeyId,
      secretKey: creds.alpacaSecretKey,
    };

    const sortedKey = symbols.slice().sort().join(',');

    const cached = await getOrSetCache<QuotesResponse>(
      `quotes:v2:${sortedKey}`,
      20,
      ['quotes'],
      async () => {
        const [clockRes, snaps] = await Promise.all([
          getOrSetCache(
            'alpaca:clock',
            45,
            ['clock'],
            () => fetchAlpacaMarketStatus(alpacaAuth),
            creds.isByok
          ),
          fetchIexSnapshots(symbols, alpacaAuth),
        ]);

        const quotes: Record<string, QuotesPatchItem> = {};
        for (const sym of symbols) {
          const s = extractSnapshotLiveQuote(snaps[sym]);
          if (s.price && s.timestampSec) {
            const changePct =
              s.prevClose && s.prevClose > 0
                ? round2(((s.price - s.prevClose) / s.prevClose) * 100)
                : 0;
            quotes[sym] = {
              symbol: sym,
              price: round2(s.price),
              changePct,
              timestamp: s.timestampSec,
              volume: s.volume,
              source: 'iex_stitch',
            };
          }
        }

        return {
          quotes,
          marketStatus: clockRes.data,
          dataMode: creds.dataMode,
          fetchedAt: new Date().toISOString(),
        };
      },
      creds.isByok
    );

    return NextResponse.json(cached.data, {
      headers: buildCacheHeaders(creds.isByok, 15, 10),
    });
  } catch (err) {
    console.error('[api/quotes] error:', err);
    return NextResponse.json(
      { error: 'Live quote poll failed' },
      { status: 500 }
    );
  }
}
