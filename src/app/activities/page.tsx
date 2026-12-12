import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { connection } from "next/server";
import { TimeframeToggle } from "../../components/activities/timeframe-toggle";
import { TypeDistanceTable } from "../../components/activities/type-distance-table";
import { ActivityHistory } from "../../components/dashboard/activity-history";
import { ActivityTypeFilter, type ActivityTypeOption } from "../../components/dashboard/activity-type-filter";
import { ElevationTrendChart } from "../../components/dashboard/elevation-trend-chart";
import { MonthlyMileageChart } from "../../components/dashboard/monthly-mileage-chart";
import { PaceTrendChart } from "../../components/dashboard/pace-trend-chart";
import { WeeklyMileageChart } from "../../components/dashboard/weekly-mileage-chart";
import { YearlyMileageChart } from "../../components/dashboard/yearly-mileage-chart";
import { distanceTotalsByType, monthlyMileage, trendWindowStart, weeklyElevation, weeklyMileage, weeklyPaceTrend, yearlyMileage, type TimeframeMode } from "../../domain/activity-metrics";
import { activityTypeLabel, distanceUnitForType, distinctActivityTypes, filterByActivityType } from "../../domain/activity-types";
import { activityRepository } from "../../repositories/activity-repository";

export const metadata: Metadata = {
  title: "Activities",
  description: "Activity history with mileage, pace, and elevation trends.",
};

export default function ActivitiesPage({ searchParams }: PageProps<"/activities">) {
  return (
    <div className="mx-auto w-full max-w-6xl p-6">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-3xl font-bold">Activities</h1>
        <Link href="/dashboard" className="text-sm text-muted-foreground hover:text-foreground">
          ← Dashboard
        </Link>
      </div>
      <Suspense fallback={<p className="text-muted-foreground">Loading activities…</p>}>
        <FitnessContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

/** The `type` search param; null means "all activities". */
function parseType(value: string | string[] | undefined): string | null {
  const v = Array.isArray(value) ? value[0] : value;
  return v && v !== "all" ? v : null;
}

/** The `window` search param; anything other than "current" defaults to rolling. */
function parseWindow(value: string | string[] | undefined): TimeframeMode {
  const v = Array.isArray(value) ? value[0] : value;
  return v === "current" ? "current" : "rolling";
}

async function FitnessContent({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // Opt into request-time rendering so `new Date()` below is not baked in at prerender.
  await connection();

  const sp = await searchParams;
  const type = parseType(sp.type); // null = all activities
  const windowMode = parseWindow(sp.window); // rolling (default) | current

  const now = new Date();
  // ~6-month window covers the weekly + monthly charts; history is a separate capped query.
  // The yearly chart uses all-time data so each calendar year totals completely (the trend window would leave years partial).
  const [activities, recent, allTime] = await Promise.all([
    activityRepository.findSince(trendWindowStart(now), now),
    activityRepository.findRecent(50),
    activityRepository.findSince(null, now),
  ]);

  // Dropdown options come from the full dataset so every type stays selectable.
  const options: ActivityTypeOption[] = distinctActivityTypes(activities).map((t) => ({
    value: t,
    label: activityTypeLabel(t),
  }));

  // Charts reflect only the selected type; rowing is shown in meters, others in miles.
  const filtered = filterByActivityType(activities, type);
  const yearlyFiltered = filterByActivityType(allTime, type);
  const unit = distanceUnitForType(type);

  // Per-type totals use all-time data so every window (up to 365 days / this year) is complete.
  const typeRows = distanceTotalsByType(allTime, windowMode, now).filter((r) => !type || r.type === type);

  return (
    <>
      <div className="mb-6 flex items-center justify-between">
        <ActivityTypeFilter options={options} />
        <TimeframeToggle current={windowMode} />
      </div>
      <div className="mb-8">
        <TypeDistanceTable rows={typeRows} mode={windowMode} />
      </div>
      <div className="mb-8 grid gap-4 lg:grid-cols-2">
        <WeeklyMileageChart data={weeklyMileage(filtered, unit)} unit={unit} />
        <MonthlyMileageChart data={monthlyMileage(filtered, unit)} unit={unit} />
        <div className="lg:col-span-2">
          <YearlyMileageChart data={yearlyMileage(yearlyFiltered, unit)} unit={unit} />
        </div>
        <PaceTrendChart data={weeklyPaceTrend(filtered)} />
        <ElevationTrendChart data={weeklyElevation(filtered)} />
      </div>
      <ActivityHistory activities={recent} />
    </>
  );
}
