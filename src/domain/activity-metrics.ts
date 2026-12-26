import { addDays, calendarDateKey, formatDayLabel, isoWeekKey, monthKey, monthStart, startOfCalendarDay, sundayWeekStart, yearKey, yearStart } from "../lib/dates";
import { METERS_PER_MILE, isRunningActivity } from "../lib/formatting";
import { activityTypeLabel, canonicalActivityType, distanceUnitForType } from "./activity-types";
import type { ActivitySummary, DistanceUnit } from "./types";

// ---------------------------------------------------------------------------
// Aggregations (pure functions over in-memory activity rows)
// ---------------------------------------------------------------------------

export interface SeriesPoint {
  name: string;
  value: number;
}

/** Group activities by key, sum a per-activity value, sorted chronologically. */
function toSeries(acts: ActivitySummary[], keyFn: (a: ActivitySummary) => string, valueFn: (a: ActivitySummary) => number): SeriesPoint[] {
  const totals = new Map<string, number>();
  for (const a of acts) {
    const key = keyFn(a);
    totals.set(key, (totals.get(key) ?? 0) + valueFn(a));
  }
  return [...totals.entries()]
    .sort((x, y) => (x[0] < y[0] ? -1 : 1))
    .map(([name, value]) => ({ name, value: round1(value) }));
}

/** Distance in the requested unit (meters pass through; miles divide by METERS_PER_MILE). */
function distanceInUnit(meters: number, unit: DistanceUnit): number {
  return unit === "miles" ? meters / METERS_PER_MILE : meters;
}

/** Weekly distance, in miles by default (meters for rowing). */
export function weeklyMileage(acts: ActivitySummary[], unit: DistanceUnit = "miles"): SeriesPoint[] {
  return toSeries(acts, (a) => isoWeekKey(a.startTimeGmt), (a) => distanceInUnit(a.distance ?? 0, unit));
}

/** Monthly distance, in miles by default (meters for rowing). */
export function monthlyMileage(acts: ActivitySummary[], unit: DistanceUnit = "miles"): SeriesPoint[] {
  return toSeries(acts, (a) => monthKey(a.startTimeGmt), (a) => distanceInUnit(a.distance ?? 0, unit));
}

/** Yearly distance, in miles by default (meters for rowing). */
export function yearlyMileage(acts: ActivitySummary[], unit: DistanceUnit = "miles"): SeriesPoint[] {
  return toSeries(acts, (a) => yearKey(a.startTimeGmt), (a) => distanceInUnit(a.distance ?? 0, unit));
}

/** Weekly elevation gain in meters. */
export function weeklyElevation(acts: ActivitySummary[]): SeriesPoint[] {
  return toSeries(acts, (a) => isoWeekKey(a.startTimeGmt), (a) => a.elevationGain ?? 0);
}

/** Weekly average pace in min/mi, running activities only. */
export function weeklyPaceTrend(acts: ActivitySummary[]): SeriesPoint[] {
  const totals = new Map<string, { timeSeconds: number; distanceMeters: number }>();
  for (const a of acts) {
    if (!isRunningActivity(a.activityType)) continue;
    const key = isoWeekKey(a.startTimeGmt);
    const cur = totals.get(key) ?? { timeSeconds: 0, distanceMeters: 0 };
    cur.timeSeconds += a.durationSeconds ?? 0;
    cur.distanceMeters += a.distance ?? 0;
    totals.set(key, cur);
  }
  return [...totals.entries()]
    .filter(([, v]) => v.distanceMeters > 0)
    .sort((x, y) => (x[0] < y[0] ? -1 : 1))
    .map(([name, { timeSeconds, distanceMeters }]) => ({
      name,
      value: round1(timeSeconds / 60 / (distanceMeters / METERS_PER_MILE)),
    }));
}

/** Daily distance in miles for the last `days` calendar days (user TZ), zero-filled. */
export function dailyDistanceSeries(acts: ActivitySummary[], days = 7, now: Date = new Date()): SeriesPoint[] {
  const byDay = new Map<string, number>();
  for (const a of acts) {
    const key = calendarDateKey(a.startTimeGmt);
    byDay.set(key, (byDay.get(key) ?? 0) + a.distance / METERS_PER_MILE);
  }
  const out: SeriesPoint[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = addDays(now, -i);
    out.push({ name: formatDayLabel(d), value: round1(byDay.get(calendarDateKey(d)) ?? 0) });
  }
  return out;
}

export interface TypeDistanceRow {
  type: string; // canonical key (e.g. "running")
  label: string; // display text (e.g. "Running")
  unit: DistanceUnit | "minutes"; // rowing is meters, everything else miles; minutes for types without distance
  week: number;
  month: number;
  year: number;
  perDay: number; // average over the year window, in the row's unit (miles/meters/minutes per calendar day)
}

interface TypeAccumulator {
  sessions: Record<PeriodKey, number>; // session count per window
  meters: Record<PeriodKey, number>; // distance per window (raw meters)
  seconds: Record<PeriodKey, number>; // time per window
  totalMeters: number; // all input activities — classifies distance vs. time types
}

/**
 * Totals per canonical activity type over the week/month/year windows. Distance types use their
 * own unit (miles/meters); types without any distance show total time in minutes. Only types
 * with at least one session in a window are included (the year window is the superset of
 * week/month in both modes). Distance rows sort first (by year meters), then time rows (by
 * year minutes) — never comparing across units.
 */
export function distanceTotalsByType(acts: ActivitySummary[], mode: TimeframeMode, now: Date = new Date()): TypeDistanceRow[] {
  const periods: PeriodKey[] = ["week", "month", "year"];
  const starts = new Map<PeriodKey, Date>(periods.map((p) => [p, periodWindowStart(mode, p, now)]));
  // Calendar days in the year window (365 rolling; day-of-year for current) — divisor for per-day averages.
  const yearDays = inclusiveCalendarDays(starts.get("year")!, now);
  const acc = new Map<string, TypeAccumulator>();
  for (const a of acts) {
    const type = canonicalActivityType(a.activityType);
    if (!type) continue;
    let entry = acc.get(type);
    if (!entry) {
      entry = { sessions: { week: 0, month: 0, year: 0 }, meters: { week: 0, month: 0, year: 0 }, seconds: { week: 0, month: 0, year: 0 }, totalMeters: 0 };
      acc.set(type, entry);
    }
    const meters = a.distance ?? 0;
    entry.totalMeters += meters;
    for (const p of periods) {
      if (a.startTimeGmt >= starts.get(p)! && a.startTimeGmt <= now) {
        entry.sessions[p] += 1;
        entry.meters[p] += meters;
        entry.seconds[p] += a.durationSeconds ?? 0;
      }
    }
  }

  const byYear = (get: (e: TypeAccumulator) => number) => (x: [string, TypeAccumulator], y: [string, TypeAccumulator]) =>
    get(y[1]) !== get(x[1]) ? get(y[1]) - get(x[1]) : x[0].localeCompare(y[0]);
  const visible = [...acc.entries()].filter(([, e]) => e.sessions.year > 0);
  const distanceRows = visible.filter(([, e]) => e.totalMeters > 0).sort(byYear((e) => e.meters.year));
  const timeRows = visible.filter(([, e]) => e.totalMeters <= 0).sort(byYear((e) => e.seconds.year));

  const toRow = ([type, e]: [string, TypeAccumulator]): TypeDistanceRow => {
    const useTime = e.totalMeters <= 0; // no distance at all -> show time in minutes
    const unit: DistanceUnit | "minutes" = useTime ? "minutes" : distanceUnitForType(type);
    const value = (p: PeriodKey) => {
      if (useTime) return Math.round(e.seconds[p] / 60);
      const m = e.meters[p];
      return unit === "miles" ? round1(m / METERS_PER_MILE) : Math.round(m);
    };
    const perDay = useTime
      ? round1(e.seconds.year / 60 / yearDays)
      : unit === "miles"
        ? round2(e.meters.year / METERS_PER_MILE / yearDays)
        : Math.round(e.meters.year / yearDays);
    return { type, label: activityTypeLabel(type), unit, week: value("week"), month: value("month"), year: value("year"), perDay };
  };

  return [...distanceRows, ...timeRows].map(toRow);
}

// ---------------------------------------------------------------------------
// Range + window helpers
// ---------------------------------------------------------------------------

export type DateRange = "week" | "month" | "all";

/** Start of the selected KPI range; null for "all". The dashboard queries an inclusive [start, today] window, so the offset is one less than the day count (e.g. -6 → 7 days). */
export function rangeStartDate(range: DateRange, now: Date = new Date()): Date | null {
  switch (range) {
    case "week":
      return addDays(now, -6); // 7 calendar days including today
    case "month":
      return addDays(now, -30); // trailing ~1 month including today
    case "all":
      return null;
  }
}

/** Start of the trailing window for trend charts (~6 months, covers weekly + monthly). */
export function trendWindowStart(now: Date = new Date()): Date {
  return addDays(now, -182);
}

export type TimeframeMode = "rolling" | "current";
export type PeriodKey = "week" | "month" | "year";

/**
 * Start instant of a (mode, period) window. Rolling = N calendar days including today;
 * current = the in-progress Sunday week / month / year (user TZ).
 */
export function periodWindowStart(mode: TimeframeMode, period: PeriodKey, now: Date = new Date()): Date {
  if (mode === "current") {
    switch (period) {
      case "week":
        return sundayWeekStart(now);
      case "month":
        return monthStart(now);
      case "year":
        return yearStart(now);
    }
  }
  // Calendar-day based: midnight of (N-1) days ago through now, i.e. N calendar days including today.
  switch (period) {
    case "week":
      return startOfCalendarDay(addDays(now, -6)); // 7 days
    case "month":
      return startOfCalendarDay(addDays(now, -29)); // 30 days
    case "year":
      return startOfCalendarDay(addDays(now, -364)); // 365 days
  }
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Inclusive calendar-day span between two instants (user TZ), e.g. Jan 1 → Nov 20 = 324 days. */
function inclusiveCalendarDays(start: Date, end: Date): number {
  const s = Date.parse(`${calendarDateKey(start)}T00:00:00Z`);
  const e = Date.parse(`${calendarDateKey(end)}T00:00:00Z`);
  return Math.round((e - s) / 86_400_000) + 1;
}
