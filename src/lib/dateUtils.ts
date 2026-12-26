import type { UserTimeContext } from '../types/plan.ts';

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^(\d{2}):(\d{2})$/;

const WEEKDAY_MAP: Record<string, number> = {
  sunday: 0,
  sun: 0,
  ravivar: 0,
  itvar: 0,
  monday: 1,
  mon: 1,
  somvar: 1,
  somwar: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  mangalvar: 2,
  mangalwar: 2,
  wednesday: 3,
  wed: 3,
  budhvar: 3,
  budhwar: 3,
  thursday: 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  guruvar: 4,
  veervar: 4,
  friday: 5,
  fri: 5,
  shukravar: 5,
  shukrawar: 5,
  saturday: 6,
  sat: 6,
  shanivar: 6,
  shaniwar: 6,
};

/** Validates a YYYY-MM-DD calendar date string, rejecting impossible dates like 2026-02-30. */
export function isValidDateStr(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = DATE_RE.exec(value.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

/** Validates a 24-hour HH:mm string. */
export function isValidTimeStr(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = TIME_RE.exec(value.trim());
  if (!match) return false;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59;
}

/** Parses YYYY-MM-DD into a local-midnight Date object (avoids UTC shift bugs). */
export function parseLocalDate(dateStr: string): Date {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(year, month - 1, day, 0, 0, 0, 0);
}

/** Formats a Date object as YYYY-MM-DD using local calendar fields. */
export function formatLocalDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Formats a Date object as HH:mm in 24-hour local time. */
export function formatLocalTime(date: Date): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

/** Adds (or subtracts) calendar days to a YYYY-MM-DD string safely across month/year/DST boundaries. */
export function addDays(dateStr: string, days: number): string {
  const match = DATE_RE.exec(dateStr);
  if (!match) throw new Error(`Invalid date string: ${dateStr}`);
  const utc = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  utc.setUTCDate(utc.getUTCDate() + days);
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const d = String(utc.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returns the day of week (0 = Sunday .. 6 = Saturday) for a YYYY-MM-DD string
 * using UTC calendar arithmetic so timezone offsets never shift the weekday.
 */
export function getDayOfWeekIndex(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Converts HH:mm into minutes elapsed since midnight (0..1439). */
export function timeToMinutes(timeStr: string): number {
  const [hours, minutes] = timeStr.split(':').map(Number);
  return hours * 60 + minutes;
}

/**
 * Converts minutes since midnight into HH:mm.
 * Clamps or wraps cleanly for display (e.g. 1440 -> "24:00" when needed for end-of-day display).
 */
export function minutesToTime(totalMinutes: number, allow24HourEnd = false): string {
  if (allow24HourEnd && totalMinutes === 1440) return '24:00';
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = String(Math.floor(normalized / 60)).padStart(2, '0');
  const m = String(normalized % 60).padStart(2, '0');
  return `${h}:${m}`;
}

/** Formats 24-hour HH:mm into friendly 12-hour clock text (e.g. "9:30 AM"). */
export function formatTime12h(timeStr: string): string {
  if (!isValidTimeStr(timeStr)) return timeStr;
  const [h, m] = timeStr.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${suffix}`;
}

/** Formats a task time range like "9:00 AM – 9:30 AM". */
export function formatTimeRange(startTime: string, durationMinutes: number): string {
  if (!isValidTimeStr(startTime)) return 'Anytime';
  const startMin = timeToMinutes(startTime);
  const endMin = startMin + Math.max(1, durationMinutes);
  const endTime = minutesToTime(endMin);
  return `${formatTime12h(startTime)} – ${formatTime12h(endTime)}`;
}

/** Captures the user's current local date, time, weekday name, and IANA timezone. */
export function getUserTimeContext(now: Date = new Date()): UserTimeContext {
  let timeZone = 'UTC';
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    timeZone = 'UTC';
  }

  const dayOfWeek = new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(now);
  return {
    currentDate: formatLocalDate(now),
    currentTime: formatLocalTime(now),
    dayOfWeek,
    timeZone,
  };
}

/**
 * Resolves common English, Hindi (transliterated), and Hinglish relative date words
 * against a reference YYYY-MM-DD date. Returns null if the phrase is not recognized.
 *
 * Examples (when reference is Saturday 2026-12-26):
 *   "today" / "aaj"       -> "2026-12-26"
 *   "tomorrow" / "kal"    -> "2026-12-27"
 *   "parso"               -> "2026-12-28"
 *   "Monday" / "somvar"   -> "2026-12-28"
 *   "next Friday"         -> "2027-01-01"
 */
export function resolveRelativeDate(phrase: string, referenceDateStr: string): string | null {
  if (!isValidDateStr(referenceDateStr)) return null;
  const cleaned = phrase.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!cleaned) return null;

  const candidate: unknown = cleaned;
  if (isValidDateStr(candidate)) return candidate;

  if (cleaned === 'today' || cleaned === 'aaj' || cleaned === 'tonight' || cleaned === 'आज') {
    return referenceDateStr;
  }
  if (cleaned === 'tomorrow' || cleaned === 'kal' || cleaned === 'tmrw' || cleaned === 'कल') {
    return addDays(referenceDateStr, 1);
  }
  if (
    cleaned === 'day after tomorrow' ||
    cleaned === 'parso' ||
    cleaned === 'parson' ||
    cleaned === 'परसों'
  ) {
    return addDays(referenceDateStr, 2);
  }

  const nextMatch = cleaned.match(/^(?:next|agla|agle|coming)\s+([a-z]+)$/);
  const targetDayName = nextMatch ? nextMatch[1] : cleaned;

  if (targetDayName in WEEKDAY_MAP) {
    const refDay = getDayOfWeekIndex(referenceDateStr);
    const targetDay = WEEKDAY_MAP[targetDayName];
    let delta = (targetDay - refDay + 7) % 7;
    // Bare weekday names always refer to the upcoming occurrence (not today unless explicitly "today").
    if (delta === 0) delta = 7;
    return addDays(referenceDateStr, delta);
  }

  return null;
}

/**
 * Generates an array of 7 consecutive YYYY-MM-DD dates starting from startDateStr.
 * Defaults to starting on the given date (rolling 7-day planner view).
 */
export function getWeekDays(startDateStr: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(startDateStr, i));
}

/** Returns a human-friendly date label (e.g. "Today · Dec 26", "Tomorrow · Dec 27", "Fri, Jan 1"). */
export function formatFriendlyDate(dateStr: string, todayStr: string): string {
  if (!isValidDateStr(dateStr)) return dateStr;
  const d = parseLocalDate(dateStr);
  const shortMonthDay = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
  }).format(d);

  if (dateStr === todayStr) return `Today · ${shortMonthDay}`;
  if (dateStr === addDays(todayStr, 1)) return `Tomorrow · ${shortMonthDay}`;
  if (dateStr === addDays(todayStr, -1)) return `Yesterday · ${shortMonthDay}`;

  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(d);
  return `${weekday}, ${shortMonthDay}`;
}

/** Returns compact chip metadata for the 7-day week selector strip. */
export function getDayChipParts(dateStr: string): { weekdayShort: string; dayNumber: string; monthShort: string } {
  const d = parseLocalDate(dateStr);
  return {
    weekdayShort: new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(d),
    dayNumber: String(d.getDate()),
    monthShort: new Intl.DateTimeFormat('en-US', { month: 'short' }).format(d),
  };
}

/** Validates an IANA timezone string safely. */
export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || !tz.trim()) return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz.trim() });
    return true;
  } catch {
    return false;
  }
}

/**
 * Computes the local epoch timestamp (ms) when a task starts.
 * Returns null if date or time is missing/invalid.
 */
export function getTaskStartTimestamp(dateStr: string | null, timeStr: string | null): number | null {
  if (!isValidDateStr(dateStr) || !isValidTimeStr(timeStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm, 0, 0).getTime();
}
