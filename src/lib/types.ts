export type SessionMode = 'rth' | 'ext';

export type RsiFilterMode =
  | 'oversold_radar'
  | 'touching'
  | 'crossed_below'
  | 'crossed_above'
  | 'all_on_deck'
  | 'custom';

export type DataSourceMode = 'shared_live' | 'byok' | 'demo';

export type MarketPhase = 'open' | 'pre_market' | 'after_hours' | 'closed';

export interface MarketStatus {
  phase: MarketPhase;
  label: string;
  isOpen: boolean;
  nextOpen?: string;
  nextClose?: string;
  timestamp: string;
  source: 'alpaca_clock' | 'schedule_fallback';
}

export interface Bar {
  /** Unix timestamp in seconds (UTC) */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  /** Volume-weighted average trade price for this bar (exact SIP vw when available) */
  vw?: number;
  isForming?: boolean;
}

export interface WilderRsiState {
  prevClose: number;
  prevAvgGain: number;
  prevAvgLoss: number;
}

export type SignalType =
  | 'touching'
  | 'crossed_below'
  | 'crossed_above'
  | 'on_deck'
  | 'neutral';

export interface EarningsInfo {
  date: string; // YYYY-MM-DD
  daysAway: number;
  hour?: string; // bmo | amc | dmh
  epsEstimate?: number | null;
  revenueEstimate?: number | null;
  quarter?: number;
  year?: number;
}

export interface InsiderSummary {
  buysCount: number;
  sellsCount: number;
  buyValue: number;
  sellValue: number;
  netValue: number;
  netShares: number;
  status: 'ready' | 'etf';
}

export interface ScanRow {
  symbol: string;
  name: string;
  sector: string;
  price: number;
  prevClose: number;
  changePct: number;
  rsi: number;
  prevRsi: number;
  rsiDelta: number;
  distanceTo30: number;
  rsiState?: WilderRsiState;
  signal: SignalType;
  isOnDeck: boolean;
  avgVolume: number;
  lastBarVolume: number;
  lastBarTime: number;
  barCount: number;
  sparkline: number[];
  earnings: EarningsInfo | null;
  erWithin7d: boolean;
  insiderSummary?: InsiderSummary;
  liveStitched: boolean;
  quoteSource: 'sip' | 'iex_stitch' | 'finnhub_stitch' | 'demo';
}

export interface ScanResponse {
  rows: ScanRow[];
  universeSize: number;
  scannedCount: number;
  deepScannedCount?: number;
  onDeckSymbols: string[];
  sessionMode: SessionMode;
  dataMode: DataSourceMode;
  marketStatus: MarketStatus;
  cachedAt: string;
  cacheAgeSec: number;
  sipCutoffIso: string;
  usedCustomUniverse: boolean;
  warnings?: string[];
}

export interface QuotesPatchItem {
  symbol: string;
  price: number;
  changePct: number;
  timestamp: number;
  volume?: number;
  source: 'iex_stitch' | 'finnhub_stitch' | 'demo';
}

export interface QuotesResponse {
  quotes: Record<string, QuotesPatchItem>;
  marketStatus: MarketStatus;
  dataMode: DataSourceMode;
  fetchedAt: string;
}

export interface IndicatorPoint {
  time: number;
  value: number;
}

export interface ChartResponse {
  symbol: string;
  name: string;
  sector: string;
  sessionMode: SessionMode;
  dataMode: DataSourceMode;
  marketStatus: MarketStatus;
  bars: Bar[];
  rsi: IndicatorPoint[];
  bbUpper: IndicatorPoint[];
  bbMiddle: IndicatorPoint[];
  bbLower: IndicatorPoint[];
  donchianUpper: IndicatorPoint[];
  donchianMiddle: IndicatorPoint[];
  donchianLower: IndicatorPoint[];
  vwap: IndicatorPoint[];
  latestPrice: number;
  prevClose: number;
  changePct: number;
  latestRsi: number | null;
  prevRsi: number | null;
  avgVolume: number;
  liveStitched: boolean;
  sipCutoffIso: string;
  cachedAt: string;
}

export interface InsiderTransaction {
  name: string;
  change: number;
  share: number;
  transactionPrice: number;
  transactionDate: string;
  filingDate: string;
  transactionCode: string;
  type: 'buy' | 'sell' | 'other';
  estimatedValue: number;
}

export interface CompanyNewsItem {
  id: string;
  headline: string;
  source: string;
  datetime: number; // unix sec
  url: string;
  summary?: string;
}

export interface SecFilingItem {
  form: string;
  filingDate: string;
  description: string;
  url: string;
}

export interface AnalystConsensus {
  strongBuy: number;
  buy: number;
  hold: number;
  sell: number;
  strongSell: number;
  period: string;
}

export interface CompanyMetrics {
  week52High?: number | null;
  week52Low?: number | null;
  beta?: number | null;
  peRatio?: number | null;
  marketCapMillion?: number | null;
  avgVolume10dMillion?: number | null;
}

export interface ResearchResponse {
  symbol: string;
  name: string;
  sector: string;
  industry?: string;
  exchange?: string;
  weburl?: string;
  dataMode: DataSourceMode;
  earnings: EarningsInfo | null;
  erWithin7d: boolean;
  metrics: CompanyMetrics;
  consensus: AnalystConsensus | null;
  insiders: {
    buysCount: number;
    sellsCount: number;
    netShares: number;
    buyValue: number;
    sellValue: number;
    transactions: InsiderTransaction[];
  };
  news: CompanyNewsItem[];
  secFilings: SecFilingItem[];
  cachedAt: string;
}

export interface ByokCredentials {
  alpacaKeyId?: string;
  alpacaSecretKey?: string;
  finnhubKey?: string;
}
