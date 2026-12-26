import type { PeriodKey, TimeframeMode, TypeDistanceRow } from "../../domain/activity-metrics";
import { activityTypeIcon } from "../../lib/formatting";

const PERIOD_HEADERS: Record<TimeframeMode, Record<PeriodKey, string>> = {
  rolling: { week: "Last 7 days", month: "Last 30 days", year: "Last 365 days" },
  current: { week: "This week", month: "This month", year: "This year" },
};

/** Header for the trailing average-per-day column, keyed to the selected range. */
const PER_DAY_HEADERS: Record<TimeframeMode, string> = {
  rolling: "Avg / day (365d)",
  current: "Avg / day (YTD)",
};

function formatValue(value: number, unit: TypeDistanceRow["unit"]): string {
  if (unit === "minutes") return `${Math.round(value).toLocaleString()} min`;
  return unit === "miles" ? `${value.toFixed(1)} mi` : `${Math.round(value).toLocaleString()} m`;
}

function formatPerDay(value: number, unit: TypeDistanceRow["unit"]): string {
  if (unit === "minutes") return `${value.toFixed(1)} min/day`;
  return unit === "miles" ? `${value.toFixed(2)} mi/day` : `${Math.round(value).toLocaleString()} m/day`;
}

export function TypeDistanceTable({ rows, mode }: { rows: TypeDistanceRow[]; mode: TimeframeMode }) {
  const periods: PeriodKey[] = ["week", "month", "year"];
  return (
    <div className="rounded-xl border bg-card p-6 shadow-sm">
      <h3 className="mb-4 text-lg font-medium">Distance by activity type</h3>
      {rows.length === 0 ? (
        <p className="text-muted-foreground">No activities in this window.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-muted-foreground">
                <th className="p-2" />
                <th className="p-2 text-left font-medium">Activity</th>
                {periods.map((p) => (
                  <th key={p} className="p-2 text-right font-medium">
                    {PERIOD_HEADERS[mode][p]}
                  </th>
                ))}
                <th className="p-2 text-right font-medium">{PER_DAY_HEADERS[mode]}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.type} className="border-b transition-colors hover:bg-sand/20">
                  <td className="p-2 text-center" aria-hidden>
                    {activityTypeIcon(r.type)}
                  </td>
                  <td className="p-2">{r.label}</td>
                  {periods.map((p) => (
                    <td key={p} className="p-2 text-right tabular-nums">
                      {formatValue(r[p], r.unit)}
                    </td>
                  ))}
                  <td className="p-2 text-right tabular-nums">{formatPerDay(r.perDay, r.unit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
