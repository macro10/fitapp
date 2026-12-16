// "Consistency" on Progress: days trained per week over 3 or 6 months, empty weeks included.
// Days, not workouts, so a bar and the Habit Goal always agree.
// The average covers full weeks only; `goal` (days a week, optional) adds the dashed goal line.
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { getWeeklyFrequencyAnalytics } from "../../../api";
import { cn } from "../../../lib/utils";
import { daysBefore, toDateKey } from "../../../utils/bodyWeight";
import { weekStart } from "../../../utils/workoutWeeks";
import { Button } from "../../ui/button";
import ConsistencyChart from "../charts/ConsistencyChart";

// Weeks drawn, the current one included
const RANGES = [
  { weeks: 13, label: "3M", name: "3 months" },
  { weeks: 26, label: "6M", name: "6 months" },
];
const MAX_WEEKS = 26;

function RangeSwitch({ value, onChange }) {
  return (
    <div className="flex rounded-xl bg-muted p-0.5">
      {RANGES.map(({ weeks, label, name }) => (
        <button
          key={weeks}
          type="button"
          aria-label={name}
          aria-pressed={weeks === value}
          onClick={() => onChange(weeks)}
          className={cn(
            "h-11 min-w-[48px] rounded-[10px] text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            weeks === value ? "bg-background text-foreground" : "text-muted-foreground"
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Average({ weeks }) {
  const full = weeks.slice(0, -1); // the last week is still in progress
  if (!full.length) {
    return <p className="text-sm leading-5 text-muted-foreground">Your average shows after your first full week.</p>;
  }
  const average = full.reduce((sum, w) => sum + w.dayCount, 0) / full.length;
  return (
    <p className="text-sm leading-5 text-muted-foreground">
      <span className="text-2xl font-semibold text-foreground num">{average.toFixed(1)}</span>{" "}
      days a week, empty weeks included
    </p>
  );
}

export default function ConsistencyCard({ goal = null }) {
  const [status, setStatus] = useState("loading"); // loading | ready | error
  const [allWeeks, setAllWeeks] = useState([]);
  const [range, setRange] = useState(MAX_WEEKS);

  const latest = useRef(0); // an older answer must not replace a newer one

  // `quiet`: a refresh keeps the chart on screen, also when it fails
  const load = useCallback(async ({ quiet = false } = {}) => {
    const call = ++latest.current;
    if (!quiet) setStatus("loading");
    try {
      const start = daysBefore(toDateKey(weekStart(new Date())), (MAX_WEEKS - 1) * 7);
      const { weekly_frequency } = await getWeeklyFrequencyAnalytics(start, toDateKey());
      if (call !== latest.current) return;
      setAllWeeks(weekly_frequency);
      setStatus("ready");
    } catch {
      if (call === latest.current) setStatus((s) => (quiet && s === "ready" ? s : "error"));
    }
  }, []);
  useEffect(() => {
    load();
    // Like the Habit Goal card: a page reopened on another day must show that day's week
    const onVisible = () => {
      if (document.visibilityState === "visible") load({ quiet: true });
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  if (status === "loading") {
    return <div role="status" aria-label="Loading consistency" className="h-72 animate-pulse rounded-2xl bg-muted" />;
  }

  const weeks = allWeeks.slice(-range);
  const hasWeeks = status === "ready" && weeks.length > 0;

  return (
    <section aria-labelledby="consistency-title" className={cn("space-y-3 rounded-2xl border bg-card p-5", hasWeeks && "pb-2")}>
      <div className="flex items-center justify-between gap-3">
        <h2 id="consistency-title" className="text-lg font-semibold leading-6 tracking-normal md:text-lg">Consistency</h2>
        {hasWeeks && <RangeSwitch value={range} onChange={setRange} />}
      </div>
      {status === "error" && (
        <div role="alert" className="space-y-2 text-sm">
          <p>Couldn't load your weeks.</p>
          <Button variant="outline" className="h-11" onClick={() => load()}>Retry</Button>
        </div>
      )}
      {status === "ready" && !hasWeeks && (
        <p className="text-sm leading-5 text-muted-foreground">Your weeks show up here after your first workout.</p>
      )}
      {hasWeeks && (
        <>
          <Average weeks={weeks} />
          <ConsistencyChart key={`${range} ${weeks[weeks.length - 1].week}`} weeks={weeks} goal={goal} />
          <Link
            to="/analytics/volume"
            className="inline-flex min-h-[44px] items-center rounded-md text-sm text-muted-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Weekly volume
          </Link>
        </>
      )}
    </section>
  );
}
