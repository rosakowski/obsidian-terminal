import type {
  AnalystConsensus,
  CompanyMetrics,
  CompanyNewsItem,
  EarningsInfo,
  InsiderSummary,
  InsiderTransaction,
} from './types';

const FINNHUB_BASE = 'https://finnhub.io/api/v1';

function formatYmd(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function daysBetweenYmd(fromYmd: string, toYmd: string): number {
  const a = Date.parse(`${fromYmd}T00:00:00Z`);
  const b = Date.parse(`${toYmd}T00:00:00Z`);
  return Math.round((b - a) / 86400000);
}

async function finnhubGet<T>(
  path: string,
  params: Record<string, string>,
  apiKey: string
): Promise<T | null> {
  try {
    const qs = new URLSearchParams({ ...params, token: apiKey });
    const res = await fetch(`${FINNHUB_BASE}${path}?${qs.toString()}`, {
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    });
    if (!res.ok) {
      if (res.status !== 403 && res.status !== 429) {
        console.error(`[finnhub] ${path} status:`, res.status);
      }
      return null;
    }
    return (await res.json()) as T;
  } catch (err) {
    console.error(`[finnhub] ${path} error:`, err);
    return null;
  }
}

/**
 * Fetches ALL upcoming US earnings across the next 14 days in ONE single Finnhub API call.
 * Returns a plain Record<symbol, EarningsInfo> suitable for caching and instant ER<7d flags.
 */
export async function fetchUpcomingEarningsMap(
  apiKey: string,
  horizonDays = 14
): Promise<Record<string, EarningsInfo>> {
  const today = new Date();
  const future = new Date(today.getTime() + horizonDays * 86400000);
  const fromStr = formatYmd(today);
  const toStr = formatYmd(future);

  const data = await finnhubGet<{
    earningsCalendar?: Array<{
      symbol?: string;
      date?: string;
      hour?: string;
      epsEstimate?: number | null;
      revenueEstimate?: number | null;
      quarter?: number;
      year?: number;
    }>;
  }>('/calendar/earnings', { from: fromStr, to: toStr }, apiKey);

  const map: Record<string, EarningsInfo> = {};
  const list = data?.earningsCalendar ?? [];

  for (const item of list) {
    if (!item.symbol || !item.date) continue;
    const sym = item.symbol.toUpperCase();
    const daysAway = daysBetweenYmd(fromStr, item.date);
    if (daysAway < 0) continue;

    const existing = map[sym];
    if (!existing || daysAway < existing.daysAway) {
      map[sym] = {
        date: item.date,
        daysAway,
        hour: item.hour || undefined,
        epsEstimate: item.epsEstimate ?? null,
        revenueEstimate: item.revenueEstimate ?? null,
        quarter: item.quarter,
        year: item.year,
      };
    }
  }

  return map;
}

/**
 * Fetches live real-time quote from Finnhub for a single symbol.
 */
export async function fetchFinnhubQuote(
  symbol: string,
  apiKey: string
): Promise<{
  price: number;
  prevClose: number;
  changePct: number;
  high: number;
  low: number;
  open: number;
  timestampSec: number;
} | null> {
  const q = await finnhubGet<{
    c?: number;
    pc?: number;
    dp?: number;
    h?: number;
    l?: number;
    o?: number;
    t?: number;
  }>('/quote', { symbol: symbol.toUpperCase() }, apiKey);

  if (!q || !q.c || q.c <= 0) return null;
  return {
    price: q.c,
    prevClose: q.pc ?? q.c,
    changePct: q.dp ?? 0,
    high: q.h ?? q.c,
    low: q.l ?? q.c,
    open: q.o ?? q.c,
    timestampSec: q.t ?? Math.floor(Date.now() / 1000),
  };
}

/**
 * Lightweight 1-call trailing-180-day open-market SEC Form 4 Buy vs Sell summary
 * for scanner table sorting. Returns `{ rateLimited: true }` on HTTP 429 so callers
 * can stop immediately without exhausting Finnhub's 60 req/min free quota.
 */
export async function fetchFinnhubInsiderSummary(
  symbol: string,
  apiKey: string
): Promise<{ summary: InsiderSummary | null; rateLimited: boolean }> {
  try {
    const sym = symbol.toUpperCase();
    const qs = new URLSearchParams({ symbol: sym, token: apiKey });
    const res = await fetch(
      `${FINNHUB_BASE}/stock/insider-transactions?${qs.toString()}`,
      { signal: AbortSignal.timeout(7000), cache: 'no-store' }
    );
    if (res.status === 429) {
      return { summary: null, rateLimited: true };
    }
    if (!res.ok) {
      return { summary: null, rateLimited: false };
    }
    const raw = (await res.json()) as {
      data?: Array<{
        name?: string;
        change?: number;
        transactionPrice?: number;
        transactionDate?: string;
        transactionCode?: string;
        isDerivative?: boolean;
      }>;
    };

    const cutoff180Str = formatYmd(new Date(Date.now() - 180 * 86400000));
    let buysCount = 0;
    let sellsCount = 0;
    let buyValue = 0;
    let sellValue = 0;
    let netShares = 0;

    for (const t of raw?.data ?? []) {
      if (!t.name || !t.transactionDate || t.isDerivative) continue;
      if (t.transactionDate < cutoff180Str) continue;
      const code = (t.transactionCode ?? '').toUpperCase();
      if (code !== 'P' && code !== 'S') continue;
      const shares = Math.abs(Number(t.change ?? 0));
      const price = Number(t.transactionPrice ?? 0);
      const val = Math.round(shares * price);
      if (code === 'P') {
        buysCount++;
        buyValue += val;
        netShares += shares;
      } else {
        sellsCount++;
        sellValue += val;
        netShares -= shares;
      }
    }

    return {
      summary: {
        buysCount,
        sellsCount,
        buyValue,
        sellValue,
        netValue: buyValue - sellValue,
        netShares,
        status: 'ready',
      },
      rateLimited: false,
    };
  } catch (err) {
    console.error('[finnhub] insider summary error:', symbol, err);
    return { summary: null, rateLimited: false };
  }
}

/**
 * Fetches rich on-demand Finnhub research bundle for a single ticker in parallel:
 * - Upcoming earnings (next 90 days)
 * - SEC Form 4 Insider Transactions
 * - Latest company news (trailing 14 days)
 * - Company profile (sector/industry/market cap/website)
 * - Basic financial metrics (52W high/low, beta, P/E, 10D avg vol)
 * - Wall Street analyst recommendation consensus
 */
export async function fetchFinnhubTickerResearch(
  symbol: string,
  apiKey: string
): Promise<{
  earnings: EarningsInfo | null;
  profile: {
    name?: string;
    industry?: string;
    exchange?: string;
    weburl?: string;
    marketCapMillion?: number | null;
  };
  metrics: CompanyMetrics;
  consensus: AnalystConsensus | null;
  insiders: InsiderTransaction[];
  news: CompanyNewsItem[];
}> {
  const sym = symbol.toUpperCase();
  const today = new Date();
  const todayStr = formatYmd(today);
  const plus90Str = formatYmd(new Date(today.getTime() + 90 * 86400000));
  const minus14Str = formatYmd(new Date(today.getTime() - 14 * 86400000));

  const [earnRaw, insidersRaw, newsRaw, profileRaw, metricRaw, recRaw] =
    await Promise.all([
      finnhubGet<{
        earningsCalendar?: Array<{
          date?: string;
          hour?: string;
          epsEstimate?: number | null;
          revenueEstimate?: number | null;
          quarter?: number;
          year?: number;
        }>;
      }>('/calendar/earnings', { symbol: sym, from: todayStr, to: plus90Str }, apiKey),
      finnhubGet<{
        data?: Array<{
          name?: string;
          change?: number;
          share?: number;
          transactionPrice?: number;
          transactionDate?: string;
          filingDate?: string;
          transactionCode?: string;
          isDerivative?: boolean;
        }>;
      }>('/stock/insider-transactions', { symbol: sym }, apiKey),
      finnhubGet<
        Array<{
          id?: number;
          headline?: string;
          source?: string;
          datetime?: number;
          url?: string;
          summary?: string;
        }>
      >('/company-news', { symbol: sym, from: minus14Str, to: todayStr }, apiKey),
      finnhubGet<{
        name?: string;
        finnhubIndustry?: string;
        exchange?: string;
        weburl?: string;
        marketCapitalization?: number;
      }>('/stock/profile2', { symbol: sym }, apiKey),
      finnhubGet<{
        metric?: Record<string, number | null | undefined>;
      }>('/stock/metric', { symbol: sym, metric: 'all' }, apiKey),
      finnhubGet<
        Array<{
          strongBuy?: number;
          buy?: number;
          hold?: number;
          sell?: number;
          strongSell?: number;
          period?: string;
        }>
      >('/stock/recommendation', { symbol: sym }, apiKey),
    ]);

  // Nearest upcoming earnings
  let earnings: EarningsInfo | null = null;
  const earnItems = (earnRaw?.earningsCalendar ?? [])
    .filter((e) => e.date && daysBetweenYmd(todayStr, e.date) >= 0)
    .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
  if (earnItems.length > 0 && earnItems[0].date) {
    const first = earnItems[0];
    earnings = {
      date: first.date!,
      daysAway: daysBetweenYmd(todayStr, first.date!),
      hour: first.hour || undefined,
      epsEstimate: first.epsEstimate ?? null,
      revenueEstimate: first.revenueEstimate ?? null,
      quarter: first.quarter,
      year: first.year,
    };
  }

  // SEC Form 4 non-derivative transactions over the trailing 180 days (NO premature 20-row truncation!)
  const cutoff180Str = formatYmd(new Date(today.getTime() - 180 * 86400000));
  const rawRecent = (insidersRaw?.data ?? [])
    .filter((t) => t.name && t.transactionDate && !t.isDerivative)
    .filter((t) => (t.transactionDate ?? '') >= cutoff180Str);

  const openMarketPS = rawRecent
    .filter((t) => {
      const code = (t.transactionCode ?? '').toUpperCase();
      return code === 'P' || code === 'S';
    })
    .map((t) => {
      const code = (t.transactionCode ?? '').toUpperCase();
      const change = Number(t.change ?? 0);
      const price = Number(t.transactionPrice ?? 0);
      return {
        name: t.name ?? 'Insider',
        change,
        share: Number(t.share ?? 0),
        transactionPrice: price,
        transactionDate: t.transactionDate ?? '',
        filingDate: t.filingDate ?? t.transactionDate ?? '',
        transactionCode: code,
        type: (code === 'P' ? 'buy' : 'sell') as 'buy' | 'sell',
        estimatedValue: Math.round(Math.abs(change) * price),
      };
    });

  // Fallback to recent non-derivative grants/exercises ONLY if there are zero open-market P/S filings
  const insiders: InsiderTransaction[] =
    openMarketPS.length > 0
      ? openMarketPS
      : rawRecent
          .filter((t) => {
            const code = (t.transactionCode ?? '').toUpperCase();
            return code === 'M' || code === 'A';
          })
          .slice(0, 15)
          .map((t) => {
            const code = (t.transactionCode ?? '').toUpperCase();
            const change = Number(t.change ?? 0);
            const price = Number(t.transactionPrice ?? 0);
            return {
              name: t.name ?? 'Insider',
              change,
              share: Number(t.share ?? 0),
              transactionPrice: price,
              transactionDate: t.transactionDate ?? '',
              filingDate: t.filingDate ?? t.transactionDate ?? '',
              transactionCode: code,
              type: 'other' as const,
              estimatedValue: Math.round(Math.abs(change) * price),
            };
          });

  // Latest company news
  const news: CompanyNewsItem[] = (Array.isArray(newsRaw) ? newsRaw : [])
    .filter((n) => n.headline && n.url)
    .slice(0, 10)
    .map((n) => ({
      id: `fh-${n.id ?? Math.random()}`,
      headline: n.headline ?? '',
      source: n.source ?? 'News',
      datetime: n.datetime ?? Math.floor(Date.now() / 1000),
      url: n.url ?? '#',
      summary: n.summary,
    }));

  const m = metricRaw?.metric ?? {};
  const metrics: CompanyMetrics = {
    week52High: typeof m['52WeekHigh'] === 'number' ? m['52WeekHigh'] : null,
    week52Low: typeof m['52WeekLow'] === 'number' ? m['52WeekLow'] : null,
    beta: typeof m.beta === 'number' ? m.beta : null,
    peRatio:
      typeof m.peBasicExclExtraTTM === 'number'
        ? m.peBasicExclExtraTTM
        : typeof m.peTTM === 'number'
          ? m.peTTM
          : null,
    marketCapMillion:
      typeof profileRaw?.marketCapitalization === 'number'
        ? profileRaw.marketCapitalization
        : null,
    avgVolume10dMillion:
      typeof m['10DayAverageTradingVolume'] === 'number'
        ? m['10DayAverageTradingVolume']
        : null,
  };

  const latestRec = Array.isArray(recRaw) && recRaw.length > 0 ? recRaw[0] : null;
  const consensus: AnalystConsensus | null = latestRec
    ? {
        strongBuy: latestRec.strongBuy ?? 0,
        buy: latestRec.buy ?? 0,
        hold: latestRec.hold ?? 0,
        sell: latestRec.sell ?? 0,
        strongSell: latestRec.strongSell ?? 0,
        period: latestRec.period ?? '',
      }
    : null;

  return {
    earnings,
    profile: {
      name: profileRaw?.name,
      industry: profileRaw?.finnhubIndustry,
      exchange: profileRaw?.exchange,
      weburl: profileRaw?.weburl,
      marketCapMillion: profileRaw?.marketCapitalization ?? null,
    },
    metrics,
    consensus,
    insiders,
    news,
  };
}
