import { NextResponse } from 'next/server';
import {
  extractSnapshotLiveQuote,
  fetchAlpacaMarketStatus,
  fetchIexSnapshots,
} from '@/lib/alpaca';
import { getOrSetCache } from '@/lib/cache';
import { buildCacheHeaders, resolveCredentials } from '@/lib/credentials';
import { fetchFinnhubQuote } from '@/lib/finnhub';
import { round2 } from '@/lib/indicators';
import { computeFallbackMarketStatus } from '@/lib/market-hours';
import { parseCustomTickers } from '@/lib/universe';
import type { QuotesPatchItem, QuotesResponse } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const symbolsRaw = url.searchParams.get('symbols') ?? '';
    const primary = url.searchParams.get('primary')?.trim().toUpperCase() || '';
    const symbols = parseCustomTickers(symbolsRaw, 50);

    const creds = resolveCredentials(request);
    if (
      symbols.length === 0 ||
      !creds.hasAlpaca ||
      !creds.alpacaKeyId ||
      !creds.alpacaSecretKey
    ) {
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
      `quotes:${sortedKey}:${primary}`,
      20,
      ['quotes'],
      async () => {
        const [clockRes, snaps, primaryFinnhub] = await Promise.all([
          getOrSetCache(
            'alpaca:clock',
            45,
            ['clock'],
            () => fetchAlpacaMarketStatus(alpacaAuth),
            creds.isByok
          ),
          fetchIexSnapshots(symbols, alpacaAuth),
          primary && creds.finnhubKey
            ? fetchFinnhubQuote(primary, creds.finnhubKey)
            : Promise.resolve(null),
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

        if (primary && primaryFinnhub && primaryFinnhub.price > 0) {
          quotes[primary] = {
            symbol: primary,
            price: round2(primaryFinnhub.price),
            changePct: round2(primaryFinnhub.changePct),
            timestamp: primaryFinnhub.timestampSec,
            source: 'finnhub_stitch',
          };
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
