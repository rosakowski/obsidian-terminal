import { getCache } from '@vercel/functions';
import { fetchFinnhubInsiderSummary } from './finnhub';
import { getSymbolMeta } from './universe';
import type { InsiderSummary } from './types';

interface LocalInsiderEntry {
  value: InsiderSummary;
  expiresAt: number;
}

const INSIDER_TTL_SEC = 43_200; // 12 hours — Form 4 filings update at most daily
const localInsiderMap = new Map<string, LocalInsiderEntry>();
const isVercelRuntime = Boolean(process.env.VERCEL);

const ETF_SECTORS = new Set(['Index ETF', 'Sector ETF', 'Fixed Income ETF']);
const KNOWN_ETFS = new Set([
  'SPY', 'QQQ', 'IWM', 'DIA', 'SMH', 'XLF', 'XLE', 'XLK', 'XLV', 'TLT',
  'VOO', 'VTI', 'ARKK', 'GLD', 'SLV', 'HYG', 'LQD', 'EEM', 'EFA', 'XLI',
  'XLP', 'XLY', 'XLU', 'XLB', 'XLRE', 'XLC', 'SOXX', 'IBB', 'XBI', 'KRE',
]);

export function isEtfSymbol(symbol: string): boolean {
  const upper = symbol.toUpperCase();
  if (KNOWN_ETFS.has(upper)) return true;
  const meta = getSymbolMeta(upper);
  return ETF_SECTORS.has(meta.sector);
}

const ETF_SUMMARY: InsiderSummary = {
  buysCount: 0,
  sellsCount: 0,
  buyValue: 0,
  sellValue: 0,
  netValue: 0,
  netShares: 0,
  status: 'etf',
};

function cacheKeyFor(sym: string): string {
  return `obsidian:v1:insider-sum:${sym.toUpperCase()}`;
}

/**
 * Fast non-blocking cache peek (0 Finnhub calls).
 * Used inside `/api/scan` so once symbols are warm in the 12-hour cache,
 * every visitor gets Insider Buy/Sell data immediately on first paint!
 */
export async function peekCachedInsiderSummaries(
  symbols: string[]
): Promise<Record<string, InsiderSummary>> {
  const result: Record<string, InsiderSummary> = {};
  const now = Date.now();
  const toCheckRemote: string[] = [];

  for (const rawSym of symbols) {
    const sym = rawSym.toUpperCase();
    if (isEtfSymbol(sym)) {
      result[sym] = ETF_SUMMARY;
      continue;
    }
    const local = localInsiderMap.get(sym);
    if (local && local.expiresAt > now) {
      result[sym] = local.value;
    } else if (isVercelRuntime) {
      toCheckRemote.push(sym);
    }
  }

  if (toCheckRemote.length > 0 && isVercelRuntime) {
    try {
      const runtimeCache = getCache({ namespace: 'obsidian-terminal' });
      const hits = await Promise.all(
        toCheckRemote.map(async (sym) => {
          try {
            const val = (await runtimeCache.get(cacheKeyFor(sym))) as
              | InsiderSummary
              | null
              | undefined;
            return [sym, val] as const;
          } catch {
            return [sym, null] as const;
          }
        })
      );
      for (const [sym, val] of hits) {
        if (val && val.status) {
          result[sym] = val;
          localInsiderMap.set(sym, {
            value: val,
            expiresAt: now + INSIDER_TTL_SEC * 1000,
          });
        }
      }
    } catch {
      // Non-fatal; background /api/insiders will hydrate
    }
  }

  return result;
}

/**
 * Hydrates missing insider summaries in paced batches (max `maxFetch` upstream calls
 * per request so we never approach Finnhub's 60 req/min cap), caching every ticker for 12 hours.
 */
export async function hydrateInsiderSummaries(
  symbols: string[],
  finnhubKey: string | null,
  maxFetch = 20
): Promise<{
  summaries: Record<string, InsiderSummary>;
  pendingSymbols: string[];
}> {
  const unique = Array.from(new Set(symbols.map((s) => s.toUpperCase()))).slice(0, 60);
  const summaries = await peekCachedInsiderSummaries(unique);

  const missing = unique.filter((s) => !summaries[s]);
  if (missing.length === 0 || !finnhubKey) {
    return { summaries, pendingSymbols: [] };
  }

  const toFetch = missing.slice(0, maxFetch);
  const remaining = missing.slice(maxFetch);
  let rateLimited = false;
  let idx = 0;
  const runtimeCache = isVercelRuntime
    ? getCache({ namespace: 'obsidian-terminal' })
    : null;

  async function worker() {
    while (idx < toFetch.length && !rateLimited) {
      const sym = toFetch[idx++];
      const res = await fetchFinnhubInsiderSummary(sym, finnhubKey!);
      if (res.rateLimited) {
        rateLimited = true;
        remaining.unshift(sym);
        break;
      }
      if (res.summary) {
        summaries[sym] = res.summary;
        localInsiderMap.set(sym, {
          value: res.summary,
          expiresAt: Date.now() + INSIDER_TTL_SEC * 1000,
        });
        if (runtimeCache) {
          runtimeCache
            .set(cacheKeyFor(sym), res.summary, {
              ttl: INSIDER_TTL_SEC,
              tags: ['insiders', `insiders:${sym}`],
              name: `insider-${sym}`,
            })
            .catch(() => {});
        }
      }
      // Gentle 120ms spacing per worker keeps burst well below Finnhub's 60 req/min limit
      if (idx < toFetch.length && !rateLimited) {
        await new Promise((r) => setTimeout(r, 120));
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(3, toFetch.length) }, () => worker())
  );

  // If rate limited mid-batch, return whatever we got and let caller retry gently later
  const stillMissing = unique.filter((s) => !summaries[s]);
  return {
    summaries,
    pendingSymbols: rateLimited ? [] : stillMissing.slice(0, remaining.length),
  };
}
