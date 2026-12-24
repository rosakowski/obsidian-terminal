import type { Bar, IndicatorPoint, SignalType } from './types';

/**
 * Exact Wilder's 14-period Relative Strength Index (RMA / SMMA smoothing).
 * Matches thinkorswim / TradingView `ta.rsi(close, 14)` when fed sufficient warmup bars (~45-50 days).
 *
 * Returns an array of identical length to `bars`, with `null` for the first `period` elements.
 */
export function computeWilderRsiSeries(
  bars: Bar[],
  period = 14
): Array<number | null> {
  const n = bars.length;
  const result: Array<number | null> = new Array(n).fill(null);
  if (n <= period) return result;

  let gainSum = 0;
  let lossSum = 0;

  for (let i = 1; i <= period; i++) {
    const delta = bars[i].close - bars[i - 1].close;
    if (delta > 0) {
      gainSum += delta;
    } else if (delta < 0) {
      lossSum += -delta;
    }
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;

  result[period] = rsiFromAvgs(avgGain, avgLoss);

  for (let i = period + 1; i < n; i++) {
    const delta = bars[i].close - bars[i - 1].close;
    const gain = delta > 0 ? delta : 0;
    const loss = delta < 0 ? -delta : 0;

    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;

    result[i] = rsiFromAvgs(avgGain, avgLoss);
  }

  return result;
}

function rsiFromAvgs(avgGain: number, avgLoss: number): number {
  if (avgLoss === 0 && avgGain === 0) return 50;
  if (avgLoss === 0) return 100;
  if (avgGain === 0) return 0;
  const rs = avgGain / avgLoss;
  return round2(100 - 100 / (1 + rs));
}

/**
 * Bollinger Bands (20, 2) using SMA and population standard deviation.
 */
export function computeBollingerBands(
  bars: Bar[],
  period = 20,
  stdDevMult = 2
): {
  upper: IndicatorPoint[];
  middle: IndicatorPoint[];
  lower: IndicatorPoint[];
} {
  const upper: IndicatorPoint[] = [];
  const middle: IndicatorPoint[] = [];
  const lower: IndicatorPoint[] = [];

  if (bars.length < period) return { upper, middle, lower };

  let windowSum = 0;
  for (let i = 0; i < bars.length; i++) {
    windowSum += bars[i].close;
    if (i >= period) {
      windowSum -= bars[i - period].close;
    }
    if (i >= period - 1) {
      const mean = windowSum / period;
      let sqDiffSum = 0;
      for (let j = i - period + 1; j <= i; j++) {
        const diff = bars[j].close - mean;
        sqDiffSum += diff * diff;
      }
      const std = Math.sqrt(sqDiffSum / period);
      const time = bars[i].time;
      upper.push({ time, value: round4(mean + stdDevMult * std) });
      middle.push({ time, value: round4(mean) });
      lower.push({ time, value: round4(mean - stdDevMult * std) });
    }
  }

  return { upper, middle, lower };
}

/**
 * Donchian Channels (20) — rolling highest high, lowest low, and midline.
 */
export function computeDonchianChannels(
  bars: Bar[],
  period = 20
): {
  upper: IndicatorPoint[];
  middle: IndicatorPoint[];
  lower: IndicatorPoint[];
} {
  const upper: IndicatorPoint[] = [];
  const middle: IndicatorPoint[] = [];
  const lower: IndicatorPoint[] = [];

  if (bars.length < period) return { upper, middle, lower };

  for (let i = period - 1; i < bars.length; i++) {
    let highest = -Infinity;
    let lowest = Infinity;
    for (let j = i - period + 1; j <= i; j++) {
      if (bars[j].high > highest) highest = bars[j].high;
      if (bars[j].low < lowest) lowest = bars[j].low;
    }
    const time = bars[i].time;
    upper.push({ time, value: round4(highest) });
    lower.push({ time, value: round4(lowest) });
    middle.push({ time, value: round4((highest + lowest) / 2) });
  }

  return { upper, middle, lower };
}

const etDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Daily-anchored Volume Weighted Average Price (VWAP), resetting each US Eastern trading day.
 */
export function computeSessionVwap(bars: Bar[]): IndicatorPoint[] {
  const points: IndicatorPoint[] = [];
  let currentDay = '';
  let cumPV = 0;
  let cumV = 0;

  for (const bar of bars) {
    const dayKey = etDateFormatter.format(new Date(bar.time * 1000));
    if (dayKey !== currentDay) {
      currentDay = dayKey;
      cumPV = 0;
      cumV = 0;
    }
    const typical = (bar.high + bar.low + bar.close) / 3;
    const vol = Math.max(bar.volume, 0);
    cumPV += typical * vol;
    cumV += vol;

    const value = cumV > 0 ? cumPV / cumV : typical;
    points.push({ time: bar.time, value: round4(value) });
  }

  return points;
}

/**
 * Classifies Wilder's RSI(14) signal relative to the 30 line.
 */
export function classifyRsiSignal(
  rsi: number,
  prevRsi: number,
  touchMin = 28,
  touchMax = 32
): SignalType {
  if (prevRsi >= 30 && rsi < 30) return 'crossed_below';
  if (prevRsi <= 30 && rsi > 30) return 'crossed_above';
  if (rsi >= touchMin && rsi <= touchMax) return 'touching';
  if (rsi >= 22 && rsi <= 38) return 'on_deck';
  return 'neutral';
}

/**
 * Computes approximate average daily volume from intraday bars over the trailing trading days.
 */
export function computeAvgDailyVolume(bars: Bar[]): number {
  if (bars.length === 0) return 0;
  const volByDay = new Map<string, number>();
  for (const bar of bars) {
    const dayKey = etDateFormatter.format(new Date(bar.time * 1000));
    volByDay.set(dayKey, (volByDay.get(dayKey) ?? 0) + bar.volume);
  }
  const days = Array.from(volByDay.values());
  if (days.length === 0) return 0;
  // Exclude potentially incomplete latest day if we have > 3 days
  const sample = days.length > 3 ? days.slice(0, -1) : days;
  const total = sample.reduce((sum, v) => sum + v, 0);
  return Math.round(total / sample.length);
}

export function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function round4(v: number): number {
  return Math.round(v * 10000) / 10000;
}
