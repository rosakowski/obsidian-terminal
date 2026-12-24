import { getEtParts } from './market-hours';
import type { Bar, SessionMode } from './types';

export interface RawAlpacaBar {
  t: string; // RFC-3339 timestamp
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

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
  // Initial guess assuming UTC
  const guessMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const etAtGuess = getEtParts(new Date(guessMs));
  // Compute offset in minutes between guess UTC and ET wall clock at guess
  const guessWallMin =
    Date.UTC(year, month - 1, day, hour, minute) / 60000;
  const actualEtWallMin =
    Date.UTC(
      etAtGuess.year,
      etAtGuess.month - 1,
      etAtGuess.day,
      etAtGuess.hour,
      etAtGuess.minute
    ) / 60000;
  const offsetMin = guessWallMin - actualEtWallMin;
  // Refine once around DST boundaries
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

/**
 * Maps an intraday timestamp (UTC seconds) into its canonical 2-hour candle bucket
 * according to the selected trading session:
 *
 * - RTH (9:30–16:00 ET):
 *   When resampling 30Min bars: exact thinkorswim boundaries:
 *     09:30–11:29 -> 09:30 ET
 *     11:30–13:29 -> 11:30 ET
 *     13:30–15:29 -> 13:30 ET
 *     15:30–15:59 -> 15:30 ET
 *   When resampling 1Hour bars (starts at :00):
 *     09:00–10:59 -> 09:30 ET (bucket 0)
 *     11:00–12:59 -> 11:30 ET (bucket 1)
 *     13:00–14:59 -> 13:30 ET (bucket 2)
 *     15:00–15:59 -> 15:30 ET (bucket 3)
 *
 * - EXT (04:00–20:00 ET):
 *   2-hour even boundaries: 04:00, 06:00, 08:00, 10:00, 12:00, 14:00, 16:00, 18:00 ET
 */
export function getTwoHourBucketUtcSec(
  timestampSec: number,
  sessionMode: SessionMode,
  sourceGranularity: '30Min' | '1Hour' = '1Hour'
): number | null {
  const et = getEtParts(new Date(timestampSec * 1000));
  if (et.weekday === 'Sat' || et.weekday === 'Sun') return null;

  const mins = et.hour * 60 + et.minute;

  if (sessionMode === 'rth') {
    if (sourceGranularity === '30Min') {
      // Exact RTH 9:30 AM – 4:00 PM ET
      if (mins < 9 * 60 + 30 || mins >= 16 * 60) return null;
      const offsetFromOpen = mins - (9 * 60 + 30);
      const bucketIndex = Math.floor(offsetFromOpen / 120); // 0, 1, 2, 3
      const bucketStartMin = 9 * 60 + 30 + bucketIndex * 120;
      return etWallClockToUtcSec(
        et.year,
        et.month,
        et.day,
        Math.floor(bucketStartMin / 60),
        bucketStartMin % 60
      );
    } else {
      // 1Hour bars from Alpaca are stamped at 09:00, 10:00, 11:00, 12:00, 13:00, 14:00, 15:00 ET
      if (mins < 9 * 60 || mins >= 16 * 60) return null;
      const bucketIndex = Math.floor((mins - 9 * 60) / 120); // 0..3
      const bucketStartMin = 9 * 60 + 30 + bucketIndex * 120; // label at 09:30, 11:30, 13:30, 15:30 ET
      return etWallClockToUtcSec(
        et.year,
        et.month,
        et.day,
        Math.floor(bucketStartMin / 60),
        bucketStartMin % 60
      );
    }
  } else {
    // Extended hours: 04:00 – 20:00 ET in 2-hour buckets
    if (mins < 4 * 60 || mins >= 20 * 60) return null;
    const bucketHour = 4 + Math.floor((et.hour - 4) / 2) * 2;
    return etWallClockToUtcSec(et.year, et.month, et.day, bucketHour, 0);
  }
}

/**
 * Resamples raw Alpaca bars (1Hour or 30Min) into sorted 2-hour OHLCV candles.
 */
export function resampleToTwoHourBars(
  rawBars: RawAlpacaBar[],
  sessionMode: SessionMode,
  sourceGranularity: '30Min' | '1Hour' = '1Hour'
): Bar[] {
  if (!rawBars || rawBars.length === 0) return [];

  const buckets = new Map<number, Bar>();

  for (const rb of rawBars) {
    const ts = Math.floor(Date.parse(rb.t) / 1000);
    if (!Number.isFinite(ts)) continue;
    const bucketSec = getTwoHourBucketUtcSec(ts, sessionMode, sourceGranularity);
    if (bucketSec === null) continue;

    const existing = buckets.get(bucketSec);
    if (!existing) {
      buckets.set(bucketSec, {
        time: bucketSec,
        open: rb.o,
        high: rb.h,
        low: rb.l,
        close: rb.c,
        volume: rb.v,
      });
    } else {
      if (rb.h > existing.high) existing.high = rb.h;
      if (rb.l < existing.low) existing.low = rb.l;
      existing.close = rb.c;
      existing.volume += rb.v;
    }
  }

  return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
}

/**
 * Stitches a live trade/quote onto the trailing 2-hour candle series.
 * Only appends/updates when the quote timestamp falls within the active session
 * and is at or after the most recent historical bar.
 */
export function stitchLiveQuoteIntoBars(
  bars: Bar[],
  livePrice: number | null | undefined,
  liveTimestampSec: number | null | undefined,
  sessionMode: SessionMode,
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

  const bucketSec = getTwoHourBucketUtcSec(liveTimestampSec, sessionMode, '30Min');
  if (bucketSec === null) {
    return { bars, stitched: false };
  }

  const last = bars[bars.length - 1];
  if (bucketSec < last.time) {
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
      isForming: true,
    });
  }

  return { bars: nextBars, stitched: true };
}

/**
 * Computes previous trading day's closing price from intraday bars (ET calendar day boundary).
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
