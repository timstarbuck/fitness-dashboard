/** User's timezone for all date display/grouping (falls back to UTC). */
const TIME_ZONE = process.env.TIMEZONE || "UTC";

// ---------------------------------------------------------------------------
// Timezone-aware date helpers
// ---------------------------------------------------------------------------

function partsInTimeZone(d: Date): { year: number; month: number; day: number } {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = fmt.formatToParts(d);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { year: get("year"), month: get("month"), day: get("day") };
}

/** Calendar date key (YYYY-MM-DD) in the user's timezone. */
export function calendarDateKey(d: Date): string {
  const { year, month, day } = partsInTimeZone(d);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** ISO week key (YYYY-Www) derived from the user's local calendar date. */
export function isoWeekKey(d: Date): string {
  const { year, month, day } = partsInTimeZone(d);
  // Rebuild as a UTC date so the ISO-week math is independent of server TZ.
  const target = new Date(Date.UTC(year, month - 1, day));
  const dayNum = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNum); // Monday of the ISO week
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((target.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${target.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/** Month key (YYYY-MM) in the user's timezone. */
export function monthKey(d: Date): string {
  const { year, month } = partsInTimeZone(d);
  return `${year}-${String(month).padStart(2, "0")}`;
}

/** Year key (YYYY) in the user's timezone. */
export function yearKey(d: Date): string {
  const { year } = partsInTimeZone(d);
  return String(year);
}

/** e.g. "Nov 20, 2026" in the user's timezone. */
export function formatDisplayDate(d: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(d);
}

/** e.g. "Nov 20, 2026, 6:30 PM" in the user's timezone. */
export function formatDisplayDateTime(d: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
}

/** e.g. "Mon" — short weekday label in the user's timezone. */
export function formatDayLabel(d: Date): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, weekday: "short" }).format(d);
}

/** e.g. "Nov 20" in the user's timezone (no year). */
export function formatMonthDay(d: Date): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, month: "short", day: "numeric" }).format(d);
}

// ---------------------------------------------------------------------------
// Range + window helpers
// ---------------------------------------------------------------------------

export function addDays(d: Date, days: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + days);
  return r;
}

/** Offset (in minutes) of TIME_ZONE at instant `d` (positive = east of UTC). */
function tzOffsetMinutes(d: Date): number {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const parts = fmt.formatToParts(d);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  // Reconstruct the wall-clock time as if it were UTC; the difference is the zone offset.
  const wall = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
  return (wall - d.getTime()) / 60_000;
}

/** The UTC instant of midnight (00:00) on the given calendar date in TIME_ZONE. */
export function startOfDayInTimeZone(year: number, month: number, day: number): Date {
  const midnightUtc = Date.UTC(year, month - 1, day);
  // Two passes are enough to converge even across DST transitions.
  const first = new Date(midnightUtc - tzOffsetMinutes(new Date(midnightUtc)) * 60_000);
  return new Date(midnightUtc - tzOffsetMinutes(first) * 60_000);
}

/** The UTC instant of midnight (user TZ) on the calendar day containing `d`. */
export function startOfCalendarDay(d: Date): Date {
  const { year, month, day } = partsInTimeZone(d);
  return startOfDayInTimeZone(year, month, day);
}

/** The UTC instant of the most recent Sunday 00:00 (user TZ) on or before `d`. */
export function sundayWeekStart(d: Date): Date {
  const { year, month, day } = partsInTimeZone(d);
  // Rebuild as a UTC date so the weekday math is independent of server TZ.
  const target = new Date(Date.UTC(year, month - 1, day));
  target.setUTCDate(target.getUTCDate() - target.getUTCDay()); // getUTCDay(): 0 = Sunday
  return startOfDayInTimeZone(target.getUTCFullYear(), target.getUTCMonth() + 1, target.getUTCDate());
}

/** The UTC instant of the first day of `d`'s month (user TZ), at 00:00. */
export function monthStart(d: Date): Date {
  const { year, month } = partsInTimeZone(d);
  return startOfDayInTimeZone(year, month, 1);
}

/** The UTC instant of January 1st of `d`'s year (user TZ), at 00:00. */
export function yearStart(d: Date): Date {
  const { year } = partsInTimeZone(d);
  return startOfDayInTimeZone(year, 1, 1);
}
