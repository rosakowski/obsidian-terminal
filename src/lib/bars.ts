import { getEtParts } from './market-hours';
import type { Bar, SessionMode } from './types';

export interface RawAlpacaBar {
  t: string; // RFC-3339 timestamp
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
  vw?: number; // Exact SIP trade-weighted VWAP
}

export interface TradingDayHours {
  /** RTH open in ET minutes from midnight (default 570 = 09:30) */
  openMins: number;
  /** RTH close in ET minutes from midnight (960 = 16:00 normal, 780 = 13:00 early close) */
  closeMins: number;
  /** Extended hours open in ET minutes (default 240 = 04:00) */
  extOpenMins: number;
  /** Extended hours close in ET minutes (1200 = 20:00 normal, 1020 = 17:00 early close) */
  extCloseMins: number;
}

export type MarketCalendarMap = Record<string, TradingDayHours>;

/** Fallback early-close days if calendar lookup is unavailable */
const FALLBACK_EARLY_CLOSES = new Set([
  '2025-07-03', '2025-11-28', '2025-12-24',
  '2026-11-27', '2026-12-24',
  '2027-11-26',
]);

/**
 * Converts a YYYY-MM-DD + ET hour/minute to exact UTC epoch seconds,
 * handling EST (-05:00) and EDT (-04:00) automatically using Intl.
 */
function etWallClockToUtcSec(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number
): number {
  const guessMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const etAtGuess = getEtParts(new Date(guessMs));
  const guessWallMin = Date.UTC(year, month - 1, day, hour, minute) / 60000;
  const actualEtWallMin =
    Date.UTC(
      etAtGuess.year,
      etAtGuess.month - 1,
      etAtGuess.day,
      etAtGuess.hour,
      etAtGuess.minute
    ) / 60000;
  const offsetMin = guessWallMin - actualEtWallMin;
  const firstPassMs = guessMs + offsetMin * 60000;
  const etCheck = getEtParts(new Date(firstPassMs));
  const checkWallMin =
    Date.UTC(
      etCheck.year,
      etCheck.month - 1,
      etCheck.day,
      etCheck.hour,
      etCheck.minute
    ) / 60000;
  const deltaMin = guessWallMin - checkWallMin;
  return Math.floor((firstPassMs + deltaMin * 60000) / 1000);
}

function getSessionBoundsForDate(
  dateKey: string,
  calendar?: MarketCalendarMap
): TradingDayHours | null {
  if (calendar && Object.keys(calendar).length > 0) {
    // If we have the official NYSE calendar covering this window, strictly honor it
    const entry = calendar[dateKey];
    if (entry) return entry;
    // Check if dateKey falls inside calendar range (if so, it's a holiday -> closed!)
    const keys = Object.keys(calendar);
    const minKey = keys[0];
    const maxKey = keys[keys.length - 1];
    if (dateKey >= minKey && dateKey <= maxKey) {
      return null;
    }
  }
  const isEarly = FALLBACK_EARLY_CLOSES.has(dateKey);
  return {
    openMins: 9 * 60 + 30,
    closeMins: isEarly ? 13 * 60 : 16 * 60,
    extOpenMins: 4 * 60,
    extCloseMins: isEarly ? 17 * 60 : 20 * 60,
  };
}

/**
 * Maps an intraday timestamp (UTC seconds) into its canonical 2-hour candle bucket
 * using exact NYSE/thinkorswim session boundaries and official early-close hours:
 *
 * - RTH (`rth`) from `30Min` bars:
 *     09:30–11:29 ET -> 09:30 ET
 *     11:30–13:29 ET -> 11:30 ET (stops cleanly at 13:00 on early-close days!)
 *     13:30–15:29 ET -> 13:30 ET
 *     15:30–15:59 ET -> 15:30 ET
 *
 * - EXT (`ext`):
 *     04:00–20:00 ET (or 17:00 ET on early-close days) in 2-hour buckets:
 *     04:00, 06:00, 08:00, 10:00, 12:00, 14:00, 16:00, 18:00 ET
 */
export function getTwoHourBucketUtcSec(
  timestampSec: number,
  sessionMode: SessionMode,
  calendar?: MarketCalendarMap
): number | null {
  const et = getEtParts(new Date(timestampSec * 1000));
  if (et.weekday === 'Sat' || et.weekday === 'Sun') return null;

  const bounds = getSessionBoundsForDate(et.dateKey, calendar);
  if (!bounds) return null;

  const mins = et.hour * 60 + et.minute;

  if (sessionMode === 'rth') {
    if (mins < bounds.openMins || mins >= bounds.closeMins) return null;
    const offsetFromOpen = mins - bounds.openMins;
    const bucketIndex = Math.floor(offsetFromOpen / 120); // 0, 1, 2, 3
    const bucketStartMin = bounds.openMins + bucketIndex * 120;
    return etWallClockToUtcSec(
      et.year,
      et.month,
      et.day,
      Math.floor(bucketStartMin / 60),
      bucketStartMin % 60
    );
  } else {
    if (mins < bounds.extOpenMins || mins >= bounds.extCloseMins) return null;
    const bucketHour = 4 + Math.floor((et.hour - 4) / 2) * 2;
    return etWallClockToUtcSec(et.year, et.month, et.day, bucketHour, 0);
  }
}

/**
 * Resamples raw Alpaca `30Min` SIP bars into exact sorted 2-hour OHLCV + trade-weighted VWAP candles.
 */
export function resampleToTwoHourBars(
  rawBars: RawAlpacaBar[],
  sessionMode: SessionMode,
  calendar?: MarketCalendarMap
): Bar[] {
  if (!rawBars || rawBars.length === 0) return [];

  interface AccBar extends Bar {
    pvSum: number;
    vSum: number;
  }

  const buckets = new Map<number, AccBar>();

  for (const rb of rawBars) {
    const ts = Math.floor(Date.parse(rb.t) / 1000);
    if (!Number.isFinite(ts)) continue;
    const bucketSec = getTwoHourBucketUtcSec(ts, sessionMode, calendar);
    if (bucketSec === null) continue;

    const barVw =
      typeof rb.vw === 'number' && Number.isFinite(rb.vw) && rb.vw > 0
        ? rb.vw
        : (rb.h + rb.l + rb.c) / 3;
    const vol = Math.max(rb.v, 0);

    const existing = buckets.get(bucketSec);
    if (!existing) {
      buckets.set(bucketSec, {
        time: bucketSec,
        open: rb.o,
        high: rb.h,
        low: rb.l,
        close: rb.c,
        volume: vol,
        vw: barVw,
        pvSum: barVw * vol,
        vSum: vol,
      });
    } else {
      if (rb.h > existing.high) existing.high = rb.h;
      if (rb.l < existing.low) existing.low = rb.l;
      existing.close = rb.c;
      existing.volume += vol;
      existing.pvSum += barVw * vol;
      existing.vSum += vol;
      existing.vw = existing.vSum > 0 ? existing.pvSum / existing.vSum : barVw;
    }
  }

  return Array.from(buckets.values())
    .sort((a, b) => a.time - b.time)
    .map(({ pvSum: _pv, vSum: _v, ...bar }) => bar);
}

/**
 * Stitches a live trade/quote onto the trailing 2-hour candle series.
 * Strictly honors official NYSE calendar hours so after-hours / early-close prints
 * never corrupt Regular Trading Hours candles.
 */
export function stitchLiveQuoteIntoBars(
  bars: Bar[],
  livePrice: number | null | undefined,
  liveTimestampSec: number | null | undefined,
  sessionMode: SessionMode,
  calendar?: MarketCalendarMap,
  extra?: { high?: number; low?: number; open?: number; volume?: number }
): { bars: Bar[]; stitched: boolean } {
  if (
    !bars.length ||
    !livePrice ||
    !Number.isFinite(livePrice) ||
    livePrice <= 0 ||
    !liveTimestampSec ||
    !Number.isFinite(liveTimestampSec)
  ) {
    return { bars, stitched: false };
  }

  const bucketSec = getTwoHourBucketUtcSec(liveTimestampSec, sessionMode, calendar);
  if (bucketSec === null) {
    return { bars, stitched: false };
  }

  const last = bars[bars.length - 1];
  // Do not overwrite historical finalized candles once the live print is older than or
  // within the already-finalized SIP window (> 16 min ago).
  const sipCutoffSec = Math.floor(Date.now() / 1000) - 16 * 60;
  if (bucketSec < last.time || liveTimestampSec <= sipCutoffSec) {
    return { bars, stitched: false };
  }

  const nextBars = bars.slice();
  const hi = Math.max(livePrice, extra?.high ?? livePrice);
  const lo = Math.min(livePrice, extra?.low ?? livePrice);

  if (bucketSec === last.time) {
    nextBars[nextBars.length - 1] = {
      ...last,
      high: Math.max(last.high, hi),
      low: Math.min(last.low, lo),
      close: livePrice,
      volume: last.volume + (extra?.volume ?? 0),
      isForming: true,
    };
  } else {
    nextBars.push({
      time: bucketSec,
      open: extra?.open ?? last.close,
      high: Math.max(extra?.open ?? last.close, hi),
      low: Math.min(extra?.open ?? last.close, lo),
      close: livePrice,
      volume: extra?.volume ?? 0,
      vw: livePrice,
      isForming: true,
    });
  }

  return { bars: nextBars, stitched: true };
}

/**
 * Computes previous trading day's closing price from intraday SIP bars (ET calendar day boundary).
 */
export function getPreviousDayClose(bars: Bar[]): number {
  if (bars.length === 0) return 0;
  const lastDay = getEtParts(new Date(bars[bars.length - 1].time * 1000)).dateKey;
  for (let i = bars.length - 2; i >= 0; i--) {
    const day = getEtParts(new Date(bars[i].time * 1000)).dateKey;
    if (day !== lastDay) {
      return bars[i].close;
    }
  }
  return bars[0].open;
}
