import { describe, expect, it } from "@jest/globals";
import { dailyDistanceSeries, distanceTotalsByType, monthlyMileage, periodWindowStart, rangeStartDate, weeklyElevation, weeklyMileage, weeklyPaceTrend, yearlyMileage } from "../activity-metrics";
import { calendarDateKey } from "../../lib/dates";
import type { ActivitySummary } from "../types";

// jest.setup.ts sets TIMEZONE=America/New_York (EST after Nov 1, UTC-5).
const NOW = new Date("2026-11-20T12:00:00Z"); // 7:00 AM Nov 20 in New York

// Inclusive calendar-day span between two YYYY-MM-DD keys (timezone-independent).
function inclusiveDays(startKey: string, endKey: string): number {
  const start = Date.parse(`${startKey}T00:00:00Z`);
  const end = Date.parse(`${endKey}T00:00:00Z`);
  return Math.round((end - start) / 86400000) + 1;
}

let idCounter = 0;
function act(overrides: Partial<ActivitySummary> = {}): ActivitySummary {
  idCounter += 1;
  return {
    id: `act-${idCounter}`,
    activityName: "Morning Run",
    activityType: "Run",
    startTimeGmt: new Date("2026-11-19T15:00:00Z"), // 10:00 AM Nov 19 in New York
    distance: 8000,
    durationSeconds: 3600,
    elevationGain: null,
    elevationLoss: null,
    avgHeartRate: 150,
    maxHeartRate: 170,
    calories: null,
    ...overrides,
  };
}

describe("rangeStartDate", () => {
  it("week covers exactly 7 calendar days including today", () => {
    const start = rangeStartDate("week", NOW);
    expect(start).not.toBeNull();
    expect(inclusiveDays(calendarDateKey(start!), calendarDateKey(NOW))).toBe(7);
  });

  it("all is unbounded (null start)", () => {
    expect(rangeStartDate("all", NOW)).toBeNull();
  });
});

describe("dailyDistanceSeries", () => {
  it("zero-fills every day in the window and sums same-day activities", () => {
    const acts = [
      act({ startTimeGmt: new Date("2026-11-19T15:00:00Z"), distance: 8000 }), // Nov 19 NY
      act({ startTimeGmt: new Date("2026-11-19T18:00:00Z"), distance: 2000 }), // same NY day
      act({ startTimeGmt: new Date("2026-11-17T15:00:00Z"), distance: 5000 }), // Nov 17 NY
    ];
    const series = dailyDistanceSeries(acts, 30, NOW);
    expect(series).toHaveLength(30);
    // Nov 19 is the second-to-last slot (Nov 20 last)
    expect(series[28].value).toBe(6.2); // 10 km ≈ 6.2 mi
    expect(series[26].value).toBe(3.1); // Nov 17 (5 km ≈ 3.1 mi)
    // Days with no activity are zero-filled
    expect(series[0].value).toBe(0);
  });

  it("respects the requested number of days", () => {
    expect(dailyDistanceSeries([], 7, NOW)).toHaveLength(7);
    expect(dailyDistanceSeries([], 30, NOW)).toHaveLength(30);
  });
});

describe("weeklyMileage", () => {
  it("sums distance per ISO week in miles, sorted chronologically", () => {
    const acts = [
      act({ startTimeGmt: new Date("2026-11-19T15:00:00Z"), distance: 8000 }),
      act({ startTimeGmt: new Date("2026-11-17T15:00:00Z"), distance: 2000 }), // same week
      act({ startTimeGmt: new Date("2026-11-10T15:00:00Z"), distance: 12000 }), // previous week
    ];
    const series = weeklyMileage(acts);
    expect(series).toHaveLength(2);
    expect(series[0].value).toBe(7.5); // 12 km ≈ 7.5 mi, older week first
    expect(series[1].value).toBe(6.2); // 10 km ≈ 6.2 mi
  });

  it("returns raw meters when unit is 'meters' (rowing)", () => {
    const acts = [act({ startTimeGmt: new Date("2026-11-19T15:00:00Z"), distance: 8000 })];
    expect(weeklyMileage(acts, "meters")[0].value).toBe(8000); // meters pass through, not divided
  });
});

describe("monthlyMileage", () => {
  it("sums distance per calendar month, sorted chronologically", () => {
    const acts = [
      act({ startTimeGmt: new Date("2026-11-19T15:00:00Z"), distance: 8000 }),
      act({ startTimeGmt: new Date("2026-10-05T15:00:00Z"), distance: 4000 }),
    ];
    const series = monthlyMileage(acts);
    expect(series.map((p) => p.name)).toEqual(["2026-10", "2026-11"]);
    expect(series[1].value).toBe(5); // 8 km ≈ 5 mi
  });
});

describe("yearlyMileage", () => {
  it("sums distance per calendar year, sorted chronologically", () => {
    const acts = [
      act({ startTimeGmt: new Date("2026-11-19T15:00:00Z"), distance: 8000 }), // Nov 2026
      act({ startTimeGmt: new Date("2025-12-31T15:00:00Z"), distance: 4000 }), // Dec 2025
      act({ startTimeGmt: new Date("2026-01-05T15:00:00Z"), distance: 2000 }), // Jan 2026, same year
    ];
    const series = yearlyMileage(acts);
    expect(series.map((p) => p.name)).toEqual(["2025", "2026"]);
    expect(series[0].value).toBe(2.5); // 4 km ≈ 2.5 mi
    expect(series[1].value).toBe(6.2); // 8 km + 2 km = 10 km ≈ 6.2 mi
  });

  it("returns raw meters when unit is 'meters' (rowing)", () => {
    const acts = [act({ startTimeGmt: new Date("2026-11-19T15:00:00Z"), distance: 8000 })];
    expect(yearlyMileage(acts, "meters")[0].value).toBe(8000); // meters pass through, not divided
  });
});

describe("weeklyElevation", () => {
  it("sums elevation gain per week, ignoring nulls", () => {
    const acts = [
      act({ startTimeGmt: new Date("2026-11-19T15:00:00Z"), elevationGain: 320 }),
      act({ startTimeGmt: new Date("2026-11-18T15:00:00Z"), elevationGain: null }),
    ];
    const series = weeklyElevation(acts);
    expect(series).toHaveLength(1);
    expect(series[0].value).toBe(320);
  });
});

describe("weeklyPaceTrend", () => {
  it("averages pace over running activities only, per week", () => {
    const acts = [
      act({ startTimeGmt: new Date("2026-11-19T15:00:00Z"), distance: 8000, durationSeconds: 3600 }), // ~12.1 min/mi
      act({ startTimeGmt: new Date("2026-11-18T15:00:00Z"), activityType: "Bike", distance: 30000, durationSeconds: 5400 }), // excluded
    ];
    const series = weeklyPaceTrend(acts);
    expect(series).toHaveLength(1);
    expect(series[0].value).toBe(12.1);
  });

  it("excludes weeks with no runnable distance", () => {
    const acts = [act({ startTimeGmt: new Date("2026-11-19T15:00:00Z"), activityType: "Yoga", distance: 0, durationSeconds: 1800 })];
    expect(weeklyPaceTrend(acts)).toHaveLength(0);
  });
});

describe("periodWindowStart", () => {
  // NOW is Friday Nov 20, 2026 (7:00 AM New York); November is EST (UTC-5).
  it("current mode uses the in-progress calendar periods", () => {
    expect(periodWindowStart("current", "week", NOW).toISOString()).toBe("2026-11-15T05:00:00.000Z"); // Sunday Nov 15
    expect(periodWindowStart("current", "month", NOW).toISOString()).toBe("2026-11-01T04:00:00.000Z"); // Nov 1 still EDT
    expect(periodWindowStart("current", "year", NOW).toISOString()).toBe("2026-01-01T05:00:00.000Z");
  });

  it("rolling mode uses N calendar days including today", () => {
    expect(periodWindowStart("rolling", "week", NOW).toISOString()).toBe("2026-11-14T05:00:00.000Z"); // Nov 14 (EST)
    expect(periodWindowStart("rolling", "month", NOW).toISOString()).toBe("2026-10-22T04:00:00.000Z"); // Oct 22 (EDT)
    expect(periodWindowStart("rolling", "year", NOW).toISOString()).toBe("2025-11-21T05:00:00.000Z"); // Nov 21, 2025 (EST)
  });

  it("rolling windows span exactly N calendar days", () => {
    const spans: Array<[Parameters<typeof periodWindowStart>[1], number]> = [["week", 7], ["month", 30], ["year", 365]];
    for (const [period, days] of spans) {
      const start = periodWindowStart("rolling", period, NOW);
      expect(inclusiveDays(calendarDateKey(start), calendarDateKey(NOW))).toBe(days);
    }
  });
});

describe("distanceTotalsByType", () => {
  // NOW = Friday Nov 20, 2026 (7:00 AM New York).
  // Rolling week starts Nov 14; current (Sunday) week starts Nov 15.
  const acts = [
    act({ activityType: "running", startTimeGmt: new Date("2026-11-19T15:00:00Z"), distance: 8000 }), // Nov 19
    act({ activityType: "treadmill_running", startTimeGmt: new Date("2026-11-15T15:00:00Z"), distance: 4000 }), // Nov 15 (Sunday)
    act({ activityType: "rowing", startTimeGmt: new Date("2026-11-14T15:00:00Z"), distance: 6000 }), // Nov 14
    act({ activityType: "running", startTimeGmt: new Date("2026-11-13T15:00:00Z"), distance: 2000 }), // Nov 13
    act({ activityType: "running", startTimeGmt: new Date("2026-10-25T15:00:00Z"), distance: 3000 }), // Oct 25
  ];

  it("groups aliases into one row, uses each type's own unit, sorted by year total", () => {
    const rows = distanceTotalsByType(acts, "rolling", NOW);
    expect(rows.map((r) => r.type)).toEqual(["running", "rowing"]);
    expect(rows[0].label).toBe("Running");
    expect(rows[0].unit).toBe("miles");
    expect(rows[1].label).toBe("Rowing");
    expect(rows[1].unit).toBe("meters");
  });

  it("sums each window in the type's unit (rolling)", () => {
    const [running, rowing] = distanceTotalsByType(acts, "rolling", NOW);
    // week: 8 km + 4 km = 12 km ≈ 7.5 mi; rowing week: 6000 m (Nov 14 is inside the rolling window)
    expect(running.week).toBe(7.5);
    expect(rowing.week).toBe(6000);
    // month: + 2 km (Nov 13) + 3 km (Oct 25) = 17 km ≈ 10.6 mi
    expect(running.month).toBe(10.6);
    // year: all activities are in 2026 -> same as month here
    expect(running.year).toBe(10.6);
  });

  it("current mode excludes activities before the in-progress period", () => {
    const [running, rowing] = distanceTotalsByType(acts, "current", NOW);
    // week: only Nov 19 + Nov 15 (Nov 14 is before Sunday)
    expect(running.week).toBe(7.5);
    expect(rowing.week).toBe(0);
    // month: excludes Oct 25 -> 14 km ≈ 8.7 mi
    expect(running.month).toBe(8.7);
    // year: all activities are in 2026, so Oct 25 is included -> same as rolling (17 km ≈ 10.6 mi)
    expect(running.year).toBe(10.6);
  });

  it("includes activities exactly at the window start and excludes those just before", () => {
    const acts = [
      act({ activityType: "running", startTimeGmt: new Date("2026-11-15T05:00:00Z"), distance: 1000 }), // exactly Sunday midnight NY
      act({ activityType: "running", startTimeGmt: new Date("2026-11-15T04:59:59Z"), distance: 2000 }), // Nov 14 in NY
    ];
    const [running] = distanceTotalsByType(acts, "current", NOW);
    expect(running.week).toBe(0.6); // 1 km ≈ 0.6 mi
  });

  it("returns an empty list when there are no activities", () => {
    expect(distanceTotalsByType([], "rolling", NOW)).toEqual([]);
  });

  it("hides types with no sessions in any window", () => {
    const acts = [
      act({ activityType: "running", startTimeGmt: new Date("2026-11-19T15:00:00Z"), distance: 8000 }),
      act({ activityType: "cycling", startTimeGmt: new Date("2024-06-15T15:00:00Z"), distance: 30000 }), // outside both year windows
    ];
    const rows = distanceTotalsByType(acts, "rolling", NOW);
    expect(rows.map((r) => r.type)).toEqual(["running"]);
  });

  it("shows total time in minutes for types without distance, after the distance rows", () => {
    const acts = [
      act({ activityType: "yoga", startTimeGmt: new Date("2026-11-19T15:00:00Z"), distance: 0, durationSeconds: 1800 }), // Nov 19
      act({ activityType: "yoga", startTimeGmt: new Date("2026-11-15T15:00:00Z"), distance: 0, durationSeconds: 3600 }), // Nov 15
      act({ activityType: "yoga", startTimeGmt: new Date("2026-10-25T15:00:00Z"), distance: 0, durationSeconds: 1800 }), // Oct 25
      act({ activityType: "running", startTimeGmt: new Date("2026-11-19T15:00:00Z"), distance: 8000 }),
    ];
    const rows = distanceTotalsByType(acts, "rolling", NOW);
    expect(rows.map((r) => r.type)).toEqual(["running", "yoga"]); // distance rows first
    const yoga = rows[1];
    expect(yoga.unit).toBe("minutes");
    // week: Nov 19 + Nov 15 = 30 + 60 min; month: + Oct 25 = 90 -> 120 min
    expect(yoga.week).toBe(90);
    expect(yoga.month).toBe(120);
    expect(yoga.year).toBe(120); // all three sessions are within the last 365 days
  });

  it("keeps a type as a distance row when it has any distance, even if in-window sessions have none", () => {
    const acts = [
      act({ activityType: "running", startTimeGmt: new Date("2026-11-19T15:00:00Z"), distance: 8000 }),
      act({ activityType: "running", startTimeGmt: new Date("2025-06-15T15:00:00Z"), distance: 0, durationSeconds: 3600 }), // old session without GPS
    ];
    const [running] = distanceTotalsByType(acts, "rolling", NOW);
    expect(running.unit).toBe("miles"); // classified by all-time distance, so the unit is stable across modes
    expect(running.week).toBe(5); // 8 km ≈ 5 mi
  });

  it("averages the year window per calendar day (365d rolling, YTD current)", () => {
    const acts = [
      act({ activityType: "running", startTimeGmt: new Date("2026-11-19T15:00:00Z"), distance: 100_000 }), // 100 km
      act({ activityType: "rowing", startTimeGmt: new Date("2026-11-19T15:00:00Z"), distance: 6_000 }),
      act({ activityType: "yoga", startTimeGmt: new Date("2026-11-19T15:00:00Z"), distance: 0, durationSeconds: 36_000 }), // 10 h
    ];
    const [running, rowing, yoga] = distanceTotalsByType(acts, "rolling", NOW);
    // Rolling year window is exactly 365 calendar days.
    expect(running.perDay).toBe(0.17); // 100 km ≈ 62.1 mi / 365
    expect(rowing.perDay).toBe(16); // 6000 m / 365 ≈ 16.4
    expect(yoga.perDay).toBe(1.6); // 600 min / 365 ≈ 1.6

    const [runningCur, rowingCur, yogaCur] = distanceTotalsByType(acts, "current", NOW);
    // Current year window is Jan 1 → Nov 20 = 324 calendar days.
    expect(runningCur.perDay).toBe(0.19); // 62.1 mi / 324
    expect(rowingCur.perDay).toBe(19); // 6000 m / 324 ≈ 18.5
    expect(yogaCur.perDay).toBe(1.9); // 600 min / 324 ≈ 1.85
  });
});
