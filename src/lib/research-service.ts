import { fetchAlpacaNews } from './alpaca';
import { getOrSetCache } from './cache';
import type { ResolvedCredentials } from './credentials';
import { buildDemoResearchResponse } from './demo-data';
import { fetchFinnhubTickerResearch } from './finnhub';
import { getServerEnvCredentials } from './scanner-service';
import { fetchSecRecentFilings } from './sec-edgar';
import { getSymbolMeta } from './universe';
import { fetchUpstreamJson } from './upstream-proxy';
import type { ResearchResponse } from './types';

export async function getCachedResearch(
  rawSymbol: string,
  credsOverride?: ResolvedCredentials
): Promise<ResearchResponse> {
  const symbol = rawSymbol.trim().toUpperCase();
  const creds = credsOverride ?? getServerEnvCredentials();

  if (!creds.hasFinnhub || !creds.finnhubKey) {
    const proxied = await getOrSetCache<ResearchResponse | null>(
      `upstream:research:${symbol}`,
      900,
      ['research', 'upstream'],
      () => fetchUpstreamJson<ResearchResponse>(`/api/research/${encodeURIComponent(symbol)}`),
      false
    );
    if (proxied.data && proxied.data.symbol) {
      return proxied.data;
    }
    return buildDemoResearchResponse(symbol);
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

  return cached.data;
}
