import type { MarketPhase, MarketStatus } from './types';

interface EtParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: string;
  dateKey: string;
}

const etFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  weekday: 'short',
  hourCycle: 'h23',
});

export function getEtParts(date: Date = new Date()): EtParts {
  const parts = etFormatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const hour = Number(map.hour) % 24;
  const minute = Number(map.minute);
  const weekday = map.weekday ?? 'Mon';
  const dateKey = `${map.year}-${map.month}-${map.day}`;
  return { year, month, day, hour, minute, weekday, dateKey };
}

/** Major US market full-day holidays (YYYY-MM-DD) for fallback clock when Alpaca clock unavailable */
const US_HOLIDAYS = new Set<string>([
  '2025-01-01', '2025-01-20', '2025-02-17', '2025-04-18', '2025-05-26',
  '2025-06-19', '2025-07-04', '2025-09-01', '2025-11-27', '2025-12-25',
  '2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25',
  '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25',
  '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31',
  '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24',
]);

/** NYSE 1:00 PM ET early-close dates */
const US_EARLY_CLOSE = new Set<string>([
  '2025-07-03', '2025-11-28', '2025-12-24',
  '2026-11-27', '2026-12-24',
  '2027-11-26',
]);

export function computeFallbackMarketStatus(now: Date = new Date()): MarketStatus {
  const et = getEtParts(now);
  const mins = et.hour * 60 + et.minute;
  const isWeekend = et.weekday === 'Sat' || et.weekday === 'Sun';
  const isHoliday = US_HOLIDAYS.has(et.dateKey);
  const isEarlyClose = US_EARLY_CLOSE.has(et.dateKey);
  const closeMins = isEarlyClose ? 13 * 60 : 16 * 60;
  const afterCloseMins = isEarlyClose ? 17 * 60 : 20 * 60;

  let phase: MarketPhase = 'closed';
  let label = 'Market Closed — Showing Latest 30D 2H Session';
  let isOpen = false;

  if (!isWeekend && !isHoliday) {
    if (mins >= 4 * 60 && mins < 9 * 60 + 30) {
      phase = 'pre_market';
      label = 'Pre-Market (4:00–9:30 ET)';
    } else if (mins >= 9 * 60 + 30 && mins < closeMins) {
      phase = 'open';
      isOpen = true;
      label = isEarlyClose ? 'Market Open (Early Close 1:00 PM ET)' : 'Market Open (RTH Live)';
    } else if (mins >= closeMins && mins < afterCloseMins) {
      phase = 'after_hours';
      label = isEarlyClose
        ? 'After-Hours (Early Close Day)'
        : 'After-Hours (16:00–20:00 ET)';
    }
  }

  return {
    phase,
    label,
    isOpen,
    timestamp: now.toISOString(),
    source: 'schedule_fallback',
  };
}

export function buildMarketStatusFromAlpacaClock(clock: {
  timestamp: string;
  is_open: boolean;
  next_open: string;
  next_close: string;
}): MarketStatus {
  const now = new Date(clock.timestamp || Date.now());
  const et = getEtParts(now);
  const mins = et.hour * 60 + et.minute;
  const isWeekend = et.weekday === 'Sat' || et.weekday === 'Sun';
  const isHoliday = US_HOLIDAYS.has(et.dateKey);
  const isEarlyClose = US_EARLY_CLOSE.has(et.dateKey);

  let phase: MarketPhase;
  let label: string;

  if (clock.is_open) {
    phase = 'open';
    label = isEarlyClose ? 'Market Open (Early Close 1:00 PM ET)' : 'Market Open (RTH Live)';
  } else if (!isWeekend && !isHoliday && mins >= 4 * 60 && mins < 9 * 60 + 30) {
    phase = 'pre_market';
    label = 'Pre-Market (4:00–9:30 ET)';
  } else if (
    !isWeekend &&
    !isHoliday &&
    mins >= (isEarlyClose ? 13 * 60 : 16 * 60) &&
    mins < (isEarlyClose ? 17 * 60 : 20 * 60)
  ) {
    phase = 'after_hours';
    label = 'After-Hours — Showing Latest 30D 2H Session';
  } else {
    phase = 'closed';
    label = 'Market Closed — Showing Latest 30D 2H Session';
  }

  return {
    phase,
    label,
    isOpen: clock.is_open,
    nextOpen: clock.next_open,
    nextClose: clock.next_close,
    timestamp: clock.timestamp || now.toISOString(),
    source: 'alpaca_clock',
  };
}
