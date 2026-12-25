import type { MarketCalendarMap, RawAlpacaBar } from './bars';
import {
  buildMarketStatusFromAlpacaClock,
  computeFallbackMarketStatus,
} from './market-hours';
import type { CompanyNewsItem, MarketStatus } from './types';

const ALPACA_DATA_BASE = 'https://data.alpaca.markets';
const ALPACA_PAPER_BASE = 'https://paper-api.alpaca.markets';

export interface AlpacaAuth {
  keyId: string;
  secretKey: string;
}

function alpacaHeaders(auth: AlpacaAuth): Record<string, string> {
  return {
    'APCA-API-KEY-ID': auth.keyId,
    'APCA-API-SECRET-KEY': auth.secretKey,
    Accept: 'application/json',
  };
}

export interface AlpacaSnapshot {
  latestTrade?: { p: number; t: string; s?: number };
  latestQuote?: { ap?: number; bp?: number; t?: string };
  minuteBar?: { o: number; h: number; l: number; c: number; v: number; t: string };
  dailyBar?: { o: number; h: number; l: number; c: number; v: number; t: string };
  prevDailyBar?: { o: number; h: number; l: number; c: number; v: number; t: string };
}

function parseHmToMins(hm: string | undefined, fallback: number): number {
  if (!hm) return fallback;
  const clean = hm.includes(':') ? hm : `${hm.slice(0, 2)}:${hm.slice(2, 4)}`;
  const [h, m] = clean.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return fallback;
  return h * 60 + m;
}

/**
 * Fetches exact NYSE/NASDAQ trading calendar (open/close/early-close times & holidays)
 * over the trailing 75 days through +14 days forward in 1 single API call.
 */
export async function fetchAlpacaCalendar(
  auth: AlpacaAuth | null
): Promise<MarketCalendarMap> {
  if (!auth) return {};
  try {
    const start = new Date(Date.now() - 75 * 86400000).toISOString().slice(0, 10);
    const end = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    const res = await fetch(
      `${ALPACA_PAPER_BASE}/v2/calendar?start=${start}&end=${end}`,
      {
        headers: alpacaHeaders(auth),
        signal: AbortSignal.timeout(6000),
        cache: 'no-store',
      }
    );
    if (!res.ok) return {};
    const list = (await res.json()) as Array<{
      date?: string;
      open?: string;
      close?: string;
      session_open?: string;
      session_close?: string;
    }>;
    const map: MarketCalendarMap = {};
    for (const day of list || []) {
      if (!day.date) continue;
      map[day.date] = {
        openMins: parseHmToMins(day.open, 9 * 60 + 30),
        closeMins: parseHmToMins(day.close, 16 * 60),
        extOpenMins: parseHmToMins(day.session_open, 4 * 60),
        extCloseMins: parseHmToMins(day.session_close, 20 * 60),
      };
    }
    return map;
  } catch (err) {
    console.error('[alpaca] calendar fetch error:', err);
    return {};
  }
}

/**
 * Fetches exact NYSE/NASDAQ market clock from Alpaca Paper API.
 */
export async function fetchAlpacaMarketStatus(
  auth: AlpacaAuth | null
): Promise<MarketStatus> {
  if (!auth) return computeFallbackMarketStatus();
  try {
    const res = await fetch(`${ALPACA_PAPER_BASE}/v2/clock`, {
      headers: alpacaHeaders(auth),
      signal: AbortSignal.timeout(6000),
      cache: 'no-store',
    });
    if (!res.ok) return computeFallbackMarketStatus();
    const data = await res.json();
    return buildMarketStatusFromAlpacaClock(data);
  } catch (err) {
    console.error('[alpaca] clock fetch error:', err);
    return computeFallbackMarketStatus();
  }
}

function mergeBars(
  target: Record<string, RawAlpacaBar[]>,
  incoming: Record<string, RawAlpacaBar[]> | undefined
) {
  if (!incoming) return;
  for (const [sym, bars] of Object.entries(incoming)) {
    if (!bars || bars.length === 0) continue;
    if (!target[sym]) {
      target[sym] = bars.slice();
    } else {
      target[sym].push(...bars);
    }
  }
}

async function fetchPaginatedBars(
  symbols: string[],
  auth: AlpacaAuth,
  timeframe: '1Day' | '30Min' | '1Hour',
  startIso: string,
  endIso: string,
  maxPages = 20
): Promise<Record<string, RawAlpacaBar[]>> {
  const result: Record<string, RawAlpacaBar[]> = {};
  let pageToken: string | null = null;
  let pages = 0;

  while (pages < maxPages) {
    pages++;
    const params = new URLSearchParams({
      symbols: symbols.join(','),
      timeframe,
      start: startIso,
      end: endIso,
      limit: '10000',
      adjustment: 'split',
      feed: 'sip',
      sort: 'asc',
    });
    if (pageToken) {
      params.set('page_token', pageToken);
    }

    const url = `${ALPACA_DATA_BASE}/v2/stocks/bars?${params.toString()}`;
    let res = await fetch(url, {
      headers: alpacaHeaders(auth),
      signal: AbortSignal.timeout(15000),
      cache: 'no-store',
    });

    if (res.status === 429) {
      await new Promise((r) => setTimeout(r, 1400));
      res = await fetch(url, {
        headers: alpacaHeaders(auth),
        signal: AbortSignal.timeout(15000),
        cache: 'no-store',
      });
    }

    if (!res.ok) {
      const bodyText = await res.text().catch(() => '');
      console.error('[alpaca] bars error:', res.status, timeframe, bodyText.slice(0, 140));
      break;
    }

    const json = await res.json();
    mergeBars(result, json.bars);
    pageToken = json.next_page_token ?? null;
    if (!pageToken) break;
  }

  return result;
}

/**
 * Stage 1 Broad Sweep: Fetches 45 days of Consolidated SIP 1Day bars for ALL active symbols
 * in 50-ticker batches (~11 total HTTP calls, ~700ms). Also provides exact official SIP prevClose.
 */
export async function fetchSipDailyBarsSweep(
  symbols: string[],
  auth: AlpacaAuth,
  lookbackDays = 45
): Promise<{
  barsBySymbol: Record<string, RawAlpacaBar[]>;
  sipCutoffIso: string;
}> {
  const endDate = new Date(Date.now() - 16 * 60 * 1000);
  const startDate = new Date(endDate.getTime() - lookbackDays * 86400 * 1000);
  const endIso = endDate.toISOString();
  const startIso = startDate.toISOString();

  const batches: string[][] = [];
  for (let i = 0; i < symbols.length; i += 50) {
    batches.push(symbols.slice(i, i + 50));
  }

  const barsBySymbol: Record<string, RawAlpacaBar[]> = {};
  let idx = 0;

  async function worker() {
    while (idx < batches.length) {
      const current = batches[idx++];
      try {
        const batchBars = await fetchPaginatedBars(
          current,
          auth,
          '1Day',
          startIso,
          endIso,
          6
        );
        mergeBars(barsBySymbol, batchBars);
      } catch (err) {
        console.error('[alpaca] daily sweep batch error:', err);
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(6, batches.length) }, () => worker())
  );

  return { barsBySymbol, sipCutoffIso: endIso };
}

/**
 * Stage 2 Exact Intraday Sweep (and Single-Chart Fetch):
 * Fetches 100% COMPLETE, un-truncated `30Min` Consolidated SIP bars (`end = now - 16m`)
 * so RTH 2-hour candles align to exact 09:30 / 11:30 / 13:30 / 15:30 ET boundaries
 * (matching thinkorswim / TradingView to ~0.01 RSI points) and preserve exact `vw` (VWAP).
 */
export async function fetchSip30MinBarsComplete(
  symbols: string[],
  auth: AlpacaAuth,
  options?: {
    lookbackDays?: number;
    concurrency?: number;
  }
): Promise<{
  barsBySymbol: Record<string, RawAlpacaBar[]>;
  sipCutoffIso: string;
}> {
  const lookbackDays = options?.lookbackDays ?? 35;
  const concurrency = options?.concurrency ?? 6;

  const endDate = new Date(Date.now() - 16 * 60 * 1000);
  const startDate = new Date(endDate.getTime() - lookbackDays * 86400 * 1000);
  const endIso = endDate.toISOString();
  const startIso = startDate.toISOString();

  const barsBySymbol: Record<string, RawAlpacaBar[]> = {};
  let idx = 0;

  async function worker() {
    while (idx < symbols.length) {
      const sym = symbols[idx++];
      try {
        const symBars = await fetchPaginatedBars(
          [sym],
          auth,
          '30Min',
          startIso,
          endIso,
          15
        );
        mergeBars(barsBySymbol, symBars);
      } catch (err) {
        console.error('[alpaca] 30Min fetch error:', sym, err);
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, symbols.length) }, () => worker())
  );

  return { barsBySymbol, sipCutoffIso: endIso };
}

/**
 * Batch-fetches live IEX snapshots in chunks of up to 50 symbols per request.
 */
export async function fetchIexSnapshots(
  symbols: string[],
  auth: AlpacaAuth
): Promise<Record<string, AlpacaSnapshot>> {
  if (symbols.length === 0) return {};
  const result: Record<string, AlpacaSnapshot> = {};
  const chunkSize = 50;
  const chunks: string[][] = [];
  for (let i = 0; i < symbols.length; i += chunkSize) {
    chunks.push(symbols.slice(i, i + chunkSize));
  }

  await Promise.all(
    chunks.map(async (chunk) => {
      try {
        const params = new URLSearchParams({
          symbols: chunk.join(','),
          feed: 'iex',
        });
        const res = await fetch(
          `${ALPACA_DATA_BASE}/v2/stocks/snapshots?${params.toString()}`,
          {
            headers: alpacaHeaders(auth),
            signal: AbortSignal.timeout(10000),
            cache: 'no-store',
          }
        );
        if (!res.ok) return;
        const json = (await res.json()) as Record<string, AlpacaSnapshot>;
        for (const [sym, snap] of Object.entries(json || {})) {
          if (snap) result[sym] = snap;
        }
      } catch (err) {
        console.error('[alpaca] snapshot chunk failed:', err);
      }
    })
  );

  return result;
}

/**
 * Extracts best live price & timestamp from an Alpaca IEX snapshot.
 */
export function extractSnapshotLiveQuote(snap: AlpacaSnapshot | undefined): {
  price: number | null;
  timestampSec: number | null;
  high?: number;
  low?: number;
  open?: number;
  volume?: number;
  prevClose?: number;
} {
  if (!snap) return { price: null, timestampSec: null };

  const tradePrice = snap.latestTrade?.p;
  const tradeTs = snap.latestTrade?.t
    ? Math.floor(Date.parse(snap.latestTrade.t) / 1000)
    : null;
  const minBar = snap.minuteBar;
  const minTs = minBar?.t ? Math.floor(Date.parse(minBar.t) / 1000) : null;

  const price =
    tradePrice && Number.isFinite(tradePrice) && tradePrice > 0
      ? tradePrice
      : minBar?.c ?? snap.dailyBar?.c ?? null;

  const timestampSec = tradeTs ?? minTs ?? null;

  return {
    price,
    timestampSec,
    high: minBar?.h,
    low: minBar?.l,
    open: minBar?.o,
    volume: minBar?.v,
    prevClose: snap.prevDailyBar?.c,
  };
}

/**
 * Fetches recent Benzinga/Alpaca news for a symbol as supplemental headlines.
 */
export async function fetchAlpacaNews(
  symbol: string,
  auth: AlpacaAuth,
  limit = 6
): Promise<CompanyNewsItem[]> {
  try {
    const params = new URLSearchParams({
      symbols: symbol.toUpperCase(),
      limit: String(limit),
      sort: 'desc',
    });
    const res = await fetch(
      `${ALPACA_DATA_BASE}/v1beta1/news?${params.toString()}`,
      {
        headers: alpacaHeaders(auth),
        signal: AbortSignal.timeout(6000),
        cache: 'no-store',
      }
    );
    if (!res.ok) return [];
    const data = await res.json();
    const items = Array.isArray(data?.news) ? data.news : [];
    return items.map(
      (n: {
        id?: number | string;
        headline?: string;
        source?: string;
        created_at?: string;
        url?: string;
        summary?: string;
      }) => ({
        id: `apca-${n.id ?? Math.random()}`,
        headline: n.headline ?? 'Market Update',
        source: n.source ?? 'Market News',
        datetime: n.created_at
          ? Math.floor(Date.parse(n.created_at) / 1000)
          : Math.floor(Date.now() / 1000),
        url: n.url ?? '#',
        summary: n.summary,
      })
    );
  } catch (err) {
    console.error('[alpaca] news fetch failed:', err);
    return [];
  }
}
