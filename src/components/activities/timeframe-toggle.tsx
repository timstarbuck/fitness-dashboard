"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { TimeframeMode } from "../../domain/activity-metrics";

const OPTIONS: Array<{ value: TimeframeMode; label: string }> = [
  { value: "rolling", label: "Rolling" },
  { value: "current", label: "Current" },
];

/**
 * Rolling/current timeframe toggle. Writes the selection to the `window` search param,
 * which re-renders the page server-side; rolling (the default) omits the param.
 */
export function TimeframeToggle({ current }: { current: TimeframeMode }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function navigate(value: TimeframeMode) {
    const params = new URLSearchParams(searchParams.toString());
    if (value === "rolling") {
      params.delete("window");
    } else {
      params.set("window", value);
    }
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  return (
    <div className="flex gap-2">
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => navigate(o.value)}
          className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
            o.value === current ? "bg-forest text-white" : "border bg-card text-muted-foreground hover:text-foreground"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
