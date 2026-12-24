import {
  classifyRsiSignal,
  computeAvgDailyVolume,
  computeBollingerBands,
  computeDonchianChannels,
  computeSessionVwap,
  computeWilderRsiSeries,
  round2,
} from './indicators';
import { computeFallbackMarketStatus, getEtParts } from './market-hours';
import { DEFAULT_UNIVERSE, getSymbolMeta } from './universe';
import type {
  Bar,
  ChartResponse,
  EarningsInfo,
  ResearchResponse,
  ScanResponse,
  ScanRow,
  SessionMode,
} from './types';

function hashSymbol(symbol: string): number {
  let h = 2166136261;
  for (let i = 0; i < symbol.length; i++) {
    h ^= symbol.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DEMO_BASE_PRICES: Record<string, { price: number; profile: 'touch' | 'cross_down' | 'cross_up' | 'on_deck' | 'normal' }> = {
  AMD: { price: 124.8, profile: 'touch' },
  NKE: { price: 76.4, profile: 'touch' },
  SBUX: { price: 91.2, profile: 'cross_down' },
  PYPL: { price: 82.6, profile: 'touch' },
  DIS: { price: 112.4, profile: 'cross_up' },
  QCOM: { price: 158.9, profile: 'touch' },
  MU: { price: 98.5, profile: 'cross_down' },
  MRVL: { price: 109.2, profile: 'on_deck' },
  ABNB: { price: 136.4, profile: 'touch' },
  UBER: { price: 66.8, profile: 'cross_up' },
  SHOP: { price: 104.5, profile: 'on_deck' },
  SNOW: { price: 162.3, profile: 'touch' },
  CVX: { price: 147.6, profile: 'on_deck' },
  TGT: { price: 134.2, profile: 'cross_down' },
  BA: { price: 171.8, profile: 'on_deck' },
  CSCO: { price: 58.9, profile: 'normal' },
  TXN: { price: 188.4, profile: 'touch' },
  ON: { price: 64.7, profile: 'cross_down' },
  DXCM: { price: 78.9, profile: 'cross_up' },
  CRWD: { price: 342.0, profile: 'normal' },
  AAPL: { price: 248.5, profile: 'normal' },
  NVDA: { price: 138.2, profile: 'on_deck' },
  JPM: { price: 238.1, profile: 'normal' },
  PFE: { price: 26.4, profile: 'normal' },
  COP: { price: 101.3, profile: 'touch' },
  SLB: { price: 41.8, profile: 'cross_up' },
  DAL: { price: 61.5, profile: 'on_deck' },
  GM: { price: 53.2, profile: 'normal' },
  BIIB: { price: 154.7, profile: 'touch' },
  GILD: { price: 92.1, profile: 'normal' },
  ENPH: { price: 71.4, profile: 'cross_down' },
  FSLR: { price: 184.2, profile: 'touch' },
  ZBRA: { price: 382.0, profile: 'normal' },
  EBAY: { price: 63.8, profile: 'on_deck' },
  KHC: { price: 31.6, profile: 'touch' },
  MDLZ: { price: 60.4, profile: 'on_deck' },
};

/**
 * Generates deterministic, realistic 48-day 2-hour candles for Demo Mode.
 * Crafted so selected liquid $30-$200 stocks exhibit authentic Wilder RSI(14) setups near 30.
 */
export function generateDemoBars(
  symbol: string,
  sessionMode: SessionMode
): Bar[] {
  const upper = symbol.toUpperCase();
  const seed = hashSymbol(upper + ':' + sessionMode);
  const rand = mulberry32(seed);

  const preset = DEMO_BASE_PRICES[upper];
  const basePrice = preset ? preset.price : 34 + (seed % 162) + (seed % 97) / 100;
  const profile =
    preset?.profile ??
    (seed % 19 === 0
      ? 'touch'
      : seed % 23 === 0
        ? 'cross_down'
        : seed % 29 === 0
          ? 'cross_up'
          : seed % 9 === 0
            ? 'on_deck'
            : 'normal');

  // Build trading timestamps over last 48 calendar days
  const slotsPerDay = sessionMode === 'rth' ? [9.5, 11.5, 13.5, 15.5] : [6, 8, 10, 12, 14, 16, 18];
  const now = new Date();
  const timestamps: number[] = [];

  for (let d = 48; d >= 0; d--) {
    const dt = new Date(now.getTime() - d * 86400000);
    const et = getEtParts(dt);
    if (et.weekday === 'Sat' || et.weekday === 'Sun') continue;
    // Approximate UTC epoch (EST +5h)
    const dayMidnightUtc = Date.UTC(et.year, et.month - 1, et.day, 5, 0, 0) / 1000;
    for (const h of slotsPerDay) {
      const ts = Math.floor(dayMidnightUtc + h * 3600);
      if (ts < Math.floor(now.getTime() / 1000) - 960) {
        timestamps.push(ts);
      }
    }
  }

  const total = timestamps.length;
  const bars: Bar[] = [];
  let price = basePrice * (profile === 'normal' ? 0.96 : 1.09);
  const volBase = 400_000 + (seed % 3_200_000);

  for (let i = 0; i < total; i++) {
    const remaining = total - 1 - i;
    let drift = (rand() - 0.495) * 0.014;

    if (profile === 'touch' && remaining < 18) {
      drift = remaining < 3 ? (rand() - 0.52) * 0.004 : -0.0052 + (rand() - 0.5) * 0.005;
    } else if (profile === 'cross_down' && remaining < 16) {
      drift = remaining === 0 ? -0.011 : -0.0044 + (rand() - 0.5) * 0.004;
    } else if (profile === 'cross_up' && remaining < 18) {
      drift = remaining === 0 ? 0.012 : -0.0054 + (rand() - 0.5) * 0.004;
    } else if (profile === 'on_deck' && remaining < 14) {
      drift = -0.0036 + (rand() - 0.5) * 0.005;
    }

    const open = price;
    const close = Math.max(5, open * (1 + drift));
    const wickUp = Math.abs(rand()) * 0.006 * Math.max(open, close);
    const wickDown = Math.abs(rand()) * 0.006 * Math.min(open, close);
    const high = Math.max(open, close) + wickUp;
    const low = Math.max(1, Math.min(open, close) - wickDown);
    const volume = Math.round(volBase * (0.6 + rand() * 1.1));

    bars.push({
      time: timestamps[i],
      open: round2(open),
      high: round2(high),
      low: round2(low),
      close: round2(close),
      volume,
    });
    price = close;
  }

  return bars;
}

function demoEarningsForSymbol(symbol: string): EarningsInfo | null {
  const h = hashSymbol(symbol);
  if (h % 7 !== 0) return null;
  const daysAway = (h % 11) + 1;
  const target = new Date(Date.now() + daysAway * 86400000);
  return {
    date: target.toISOString().slice(0, 10),
    daysAway,
    hour: h % 2 === 0 ? 'amc' : 'bmo',
    epsEstimate: round2(0.85 + (h % 240) / 100),
    quarter: 4,
    year: target.getUTCFullYear(),
  };
}

export function buildDemoScanResponse(
  symbols: string[],
  sessionMode: SessionMode,
  usedCustomUniverse: boolean
): ScanResponse {
  const marketStatus = computeFallbackMarketStatus();
  const targetSymbols = symbols.length > 0 ? symbols : DEFAULT_UNIVERSE.slice(0, 120).map((e) => e.symbol);
  const rows: ScanRow[] = [];

  for (const sym of targetSymbols) {
    const meta = getSymbolMeta(sym);
    const bars = generateDemoBars(sym, sessionMode);
    if (bars.length < 20) continue;

    const rsiSeries = computeWilderRsiSeries(bars, 14);
    const latestRsi = rsiSeries[rsiSeries.length - 1];
    const prevRsi = rsiSeries[rsiSeries.length - 2];
    if (latestRsi === null || prevRsi === null) continue;

    const lastBar = bars[bars.length - 1];
    const prevBar = bars[Math.max(0, bars.length - 5)];
    const prevClose = prevBar.close;
    const changePct = prevClose > 0 ? round2(((lastBar.close - prevClose) / prevClose) * 100) : 0;
    const signal = classifyRsiSignal(latestRsi, prevRsi);
    const earnings = demoEarningsForSymbol(sym);
    const erWithin7d = Boolean(earnings && earnings.daysAway <= 7);

    const sparkline = rsiSeries
      .slice(-16)
      .filter((v): v is number => v !== null);

    rows.push({
      symbol: sym,
      name: meta.name,
      sector: meta.sector,
      price: lastBar.close,
      prevClose,
      changePct,
      rsi: latestRsi,
      prevRsi,
      rsiDelta: round2(latestRsi - prevRsi),
      distanceTo30: round2(latestRsi - 30),
      signal,
      isOnDeck: lastBar.close >= 30 && lastBar.close <= 200 && latestRsi >= 22 && latestRsi <= 38,
      avgVolume: computeAvgDailyVolume(bars),
      lastBarVolume: lastBar.volume,
      lastBarTime: lastBar.time,
      barCount: bars.length,
      sparkline,
      earnings,
      erWithin7d,
      liveStitched: false,
      quoteSource: 'demo',
    });
  }

  const onDeckSymbols = rows
    .filter((r) => r.isOnDeck)
    .sort((a, b) => Math.abs(a.distanceTo30) - Math.abs(b.distanceTo30))
    .slice(0, 50)
    .map((r) => r.symbol);

  return {
    rows,
    universeSize: targetSymbols.length,
    scannedCount: rows.length,
    onDeckSymbols,
    sessionMode,
    dataMode: 'demo',
    marketStatus,
    cachedAt: new Date().toISOString(),
    cacheAgeSec: 0,
    sipCutoffIso: new Date(Date.now() - 16 * 60000).toISOString(),
    usedCustomUniverse,
  };
}

export function buildDemoChartResponse(
  symbol: string,
  sessionMode: SessionMode
): ChartResponse {
  const meta = getSymbolMeta(symbol);
  const fullBars = generateDemoBars(symbol, sessionMode);
  const fullRsi = computeWilderRsiSeries(fullBars, 14);
  const bb = computeBollingerBands(fullBars, 20, 2);
  const donchian = computeDonchianChannels(fullBars, 20);
  const vwap = computeSessionVwap(fullBars);

  const cutoffSec = Math.floor((Date.now() - 30 * 86400000) / 1000);
  const bars = fullBars.filter((b) => b.time >= cutoffSec);
  const firstTime = bars[0]?.time ?? 0;

  const rsi = fullBars
    .map((b, i) => ({ time: b.time, value: fullRsi[i] }))
    .filter((p): p is { time: number; value: number } => p.value !== null && p.time >= firstTime);

  const last = bars[bars.length - 1];
  const prevClose = bars[Math.max(0, bars.length - 5)]?.close ?? last?.open ?? 0;
  const latestRsi = rsi[rsi.length - 1]?.value ?? null;
  const prevRsi = rsi[rsi.length - 2]?.value ?? null;

  return {
    symbol: meta.symbol,
    name: meta.name,
    sector: meta.sector,
    sessionMode,
    dataMode: 'demo',
    marketStatus: computeFallbackMarketStatus(),
    bars,
    rsi,
    bbUpper: bb.upper.filter((p) => p.time >= firstTime),
    bbMiddle: bb.middle.filter((p) => p.time >= firstTime),
    bbLower: bb.lower.filter((p) => p.time >= firstTime),
    donchianUpper: donchian.upper.filter((p) => p.time >= firstTime),
    donchianMiddle: donchian.middle.filter((p) => p.time >= firstTime),
    donchianLower: donchian.lower.filter((p) => p.time >= firstTime),
    vwap: vwap.filter((p) => p.time >= firstTime),
    latestPrice: last?.close ?? 0,
    prevClose,
    changePct: prevClose > 0 && last ? round2(((last.close - prevClose) / prevClose) * 100) : 0,
    latestRsi,
    prevRsi,
    avgVolume: computeAvgDailyVolume(fullBars),
    liveStitched: false,
    sipCutoffIso: new Date(Date.now() - 16 * 60000).toISOString(),
    cachedAt: new Date().toISOString(),
  };
}

export function buildDemoResearchResponse(symbol: string): ResearchResponse {
  const meta = getSymbolMeta(symbol);
  const h = hashSymbol(meta.symbol);
  const earnings = demoEarningsForSymbol(meta.symbol);
  const basePrice = DEMO_BASE_PRICES[meta.symbol]?.price ?? 95;
  const today = Date.now();

  const txns = [
    {
      name: 'Executive VP Operations',
      change: 4500,
      share: 42100,
      transactionPrice: round2(basePrice * 0.98),
      transactionDate: new Date(today - 6 * 86400000).toISOString().slice(0, 10),
      filingDate: new Date(today - 5 * 86400000).toISOString().slice(0, 10),
      transactionCode: 'P',
      type: 'buy' as const,
      estimatedValue: Math.round(4500 * basePrice * 0.98),
    },
    {
      name: 'Chief Financial Officer',
      change: -2200,
      share: 68400,
      transactionPrice: round2(basePrice * 1.03),
      transactionDate: new Date(today - 18 * 86400000).toISOString().slice(0, 10),
      filingDate: new Date(today - 17 * 86400000).toISOString().slice(0, 10),
      transactionCode: 'S',
      type: 'sell' as const,
      estimatedValue: Math.round(2200 * basePrice * 1.03),
    },
  ];

  return {
    symbol: meta.symbol,
    name: meta.name,
    sector: meta.sector,
    industry: meta.sector,
    exchange: 'NASDAQ / NYSE',
    dataMode: 'demo',
    earnings,
    erWithin7d: Boolean(earnings && earnings.daysAway <= 7),
    metrics: {
      week52High: round2(basePrice * 1.28),
      week52Low: round2(basePrice * 0.76),
      beta: round2(0.85 + (h % 75) / 100),
      peRatio: round2(15 + (h % 28)),
      marketCapMillion: 45000 + (h % 180000),
      avgVolume10dMillion: round2(2.4 + (h % 120) / 10),
    },
    consensus: {
      strongBuy: 8,
      buy: 14,
      hold: 7,
      sell: 2,
      strongSell: 0,
      period: new Date().toISOString().slice(0, 7) + '-01',
    },
    insiders: {
      buysCount: 1,
      sellsCount: 1,
      netShares: 2300,
      buyValue: txns[0].estimatedValue,
      sellValue: txns[1].estimatedValue,
      transactions: txns,
    },
    news: [
      {
        id: 'demo-1',
        headline: `${meta.name} (${meta.symbol}) tests technical support on 2-hour RSI pullback`,
        source: 'Demo Market Wire',
        datetime: Math.floor((today - 3 * 3600000) / 1000),
        url: 'https://www.sec.gov/edgar/searchedgar/companysearch',
        summary: 'Sample headline shown in Demo Mode. Configure free Alpaca & Finnhub keys for live feeds.',
      },
      {
        id: 'demo-2',
        headline: `Sector rotation watchlist: Institutional volume builds across ${meta.sector}`,
        source: 'Demo Desk',
        datetime: Math.floor((today - 14 * 3600000) / 1000),
        url: 'https://www.sec.gov/edgar/searchedgar/companysearch',
      },
    ],
    secFilings: [],
    cachedAt: new Date().toISOString(),
  };
}
