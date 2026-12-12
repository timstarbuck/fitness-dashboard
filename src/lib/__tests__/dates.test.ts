import { describe, expect, it } from "@jest/globals";
import { calendarDateKey, isoWeekKey, monthKey, monthStart, startOfDayInTimeZone, startOfCalendarDay, sundayWeekStart, yearKey, yearStart } from "../dates";

// jest.setup.ts sets TIMEZONE=America/New_York (EST after Nov 1, UTC-5).
const NOW = new Date("2026-11-20T12:00:00Z"); // 7:00 AM Nov 20 in New York

describe("date helpers (America/New_York)", () => {
  it("calendarDateKey uses the user timezone", () => {
    expect(calendarDateKey(NOW)).toBe("2026-11-20");
    // 23:30 UTC Nov 19 is still Nov 19 in New York
    expect(calendarDateKey(new Date("2026-11-19T23:30:00Z"))).toBe("2026-11-19");
    // 01:30 UTC Nov 20 is still Nov 19 (9:30 PM) in New York
    expect(calendarDateKey(new Date("2026-11-20T01:30:00Z"))).toBe("2026-11-19");
  });

  it("isoWeekKey groups by ISO week", () => {
    // Nov 19, 2026 is a Thursday; Nov 17 (Tue) is in the same ISO week
    expect(isoWeekKey(new Date("2026-11-19T15:00:00Z"))).toBe(isoWeekKey(new Date("2026-11-17T15:00:00Z")));
    // Nov 24 is in the following ISO week -> different key
    expect(isoWeekKey(new Date("2026-11-24T15:00:00Z"))).not.toBe(isoWeekKey(new Date("2026-11-19T15:00:00Z")));
  });

  it("monthKey uses the user timezone", () => {
    expect(monthKey(new Date("2026-11-30T23:00:00Z"))).toBe("2026-11"); // 6 PM Nov 30 in NY
    expect(monthKey(new Date("2026-12-01T03:00:00Z"))).toBe("2026-11"); // 11 PM Nov 30 in NY
  });

  it("yearKey uses the user timezone", () => {
    expect(yearKey(new Date("2026-12-31T23:00:00Z"))).toBe("2026"); // 6 PM Dec 31 in NY
    expect(yearKey(new Date("2027-01-01T03:00:00Z"))).toBe("2026"); // 11 PM Dec 31 in NY
  });
});

describe("window-start helpers (America/New_York)", () => {
  it("startOfDayInTimeZone returns midnight in the user timezone (EST/EDT)", () => {
    expect(startOfDayInTimeZone(2026, 11, 20).toISOString()).toBe("2026-11-20T05:00:00.000Z"); // EST, UTC-5
    expect(startOfDayInTimeZone(2026, 7, 15).toISOString()).toBe("2026-07-15T04:00:00.000Z"); // EDT, UTC-4
  });

  it("startOfDayInTimeZone handles DST transition days", () => {
    // US DST starts 2026-03-08 (midnight still EST) and ends 2026-11-01 (midnight still EDT).
    expect(startOfDayInTimeZone(2026, 3, 8).toISOString()).toBe("2026-03-08T05:00:00.000Z");
    expect(startOfDayInTimeZone(2026, 11, 1).toISOString()).toBe("2026-11-01T04:00:00.000Z");
  });

  it("startOfCalendarDay returns midnight of the containing day", () => {
    expect(startOfCalendarDay(NOW).toISOString()).toBe("2026-11-20T05:00:00.000Z");
  });

  it("sundayWeekStart returns the most recent Sunday midnight", () => {
    // Nov 20, 2026 is a Friday; the week started Sunday Nov 15.
    expect(sundayWeekStart(NOW).toISOString()).toBe("2026-11-15T05:00:00.000Z");
    // A Sunday itself maps to its own midnight (1:00 PM Nov 15 in NY).
    expect(sundayWeekStart(new Date("2026-11-15T18:00:00Z")).toISOString()).toBe("2026-11-15T05:00:00.000Z");
  });

  it("monthStart / yearStart return first-of-month and Jan 1 midnights", () => {
    // Nov 1 is still EDT (the fall-back happens at 2 AM that day); Jan 1 is EST.
    expect(monthStart(NOW).toISOString()).toBe("2026-11-01T04:00:00.000Z");
    expect(yearStart(NOW).toISOString()).toBe("2026-01-01T05:00:00.000Z");
  });
});
