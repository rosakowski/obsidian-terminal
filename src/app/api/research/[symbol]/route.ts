import { NextResponse } from 'next/server';
import { fetchAlpacaNews } from '@/lib/alpaca';
import { getOrSetCache } from '@/lib/cache';
import { buildCacheHeaders, resolveCredentials } from '@/lib/credentials';
import { buildDemoResearchResponse } from '@/lib/demo-data';
import { fetchFinnhubTickerResearch } from '@/lib/finnhub';
import { fetchSecRecentFilings } from '@/lib/sec-edgar';
import { getSymbolMeta } from '@/lib/universe';
import type { ResearchResponse } from '@/lib/types';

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

    const creds = resolveCredentials(request);

    if (!creds.hasFinnhub || !creds.finnhubKey) {
      return NextResponse.json(buildDemoResearchResponse(symbol), {
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }

    const finnhubKey = creds.finnhubKey;
    const alpacaAuth =
      creds.hasAlpaca && creds.alpacaKeyId && creds.alpacaSecretKey
        ? { keyId: creds.alpacaKeyId, secretKey: creds.alpacaSecretKey }
        : null;

    const cached = await getOrSetCache<ResearchResponse>(
      `research:v2:${symbol}`,
      1800,
      ['research', `research:${symbol}`],
      async () => {
        const [fh, secFilings] = await Promise.all([
          fetchFinnhubTickerResearch(symbol, finnhubKey),
          fetchSecRecentFilings(symbol),
        ]);

        const meta = getSymbolMeta(symbol);
        let news = fh.news;
        if (news.length < 3 && alpacaAuth) {
          const apcaNews = await fetchAlpacaNews(symbol, alpacaAuth, 6);
          const seenHeadlines = new Set(news.map((n) => n.headline.toLowerCase()));
          for (const item of apcaNews) {
            if (!seenHeadlines.has(item.headline.toLowerCase())) {
              news.push(item);
            }
          }
          news = news.slice(0, 10);
        }

        let buysCount = 0;
        let sellsCount = 0;
        let netShares = 0;
        let buyValue = 0;
        let sellValue = 0;

        for (const t of fh.insiders) {
          if (t.type === 'buy') {
            buysCount++;
            netShares += Math.abs(t.change);
            buyValue += t.estimatedValue;
          } else if (t.type === 'sell') {
            sellsCount++;
            netShares -= Math.abs(t.change);
            sellValue += t.estimatedValue;
          }
        }

        return {
          symbol,
          name: fh.profile.name || meta.name,
          sector: meta.sector,
          industry: fh.profile.industry,
          exchange: fh.profile.exchange,
          weburl: fh.profile.weburl,
          dataMode: creds.dataMode,
          earnings: fh.earnings,
          erWithin7d: Boolean(fh.earnings && fh.earnings.daysAway <= 7),
          metrics: fh.metrics,
          consensus: fh.consensus,
          insiders: {
            buysCount,
            sellsCount,
            netShares,
            buyValue,
            sellValue,
            transactions: fh.insiders.slice(0, 25),
          },
          news,
          secFilings,
          cachedAt: new Date().toISOString(),
        };
      },
      creds.isByok
    );

    return NextResponse.json(cached.data, {
      headers: buildCacheHeaders(creds.isByok, 900, 900),
    });
  } catch (err) {
    console.error('[api/research] error:', err);
    return NextResponse.json(
      { error: 'Failed to load ticker research' },
      { status: 500 }
    );
  }
}
