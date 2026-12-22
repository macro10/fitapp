// "Consistency" on Progress: days trained per week over 3 or 6 months, empty weeks included.
// Days, not workouts, so a bar and the Habit Goal always agree.
// The average covers full weeks only; `goal` (days a week, optional) adds the dashed goal line.
import { consistencyStat } from "../../../utils/statDetail";
import { StatDetailSheet } from "../../ui/stat-detail-sheet";
import { LinkRow } from "../../ui/link-card";
import { ChoiceGroup } from "../../ui/choice-group";
import { Link } from "react-router-dom";
import { getWeeklyFrequencyAnalytics } from "../../../api";
import { useKeptData } from "../../../hooks/useKeptData";
import { useScreenState, useSheetState } from "../../../contexts/NavigationContext";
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
    <ChoiceGroup
      label="Range" labelHidden size="sm" value={value} onChange={onChange}
      options={RANGES.map(({ weeks, label, name }) => ({ value: weeks, label, ariaLabel: name }))}
      groupClassName="auto-cols-fr grid-flow-col grid-cols-none"
    />
  );
}

function Average({ weeks, onOpen }) {
  const full = weeks.slice(0, -1); // the last week is still in progress
  if (!full.length) {
    return <p className="text-sm leading-5 text-muted-foreground">Your average shows after your first full week.</p>;
  }
  const average = full.reduce((sum, w) => sum + w.dayCount, 0) / full.length;
  return (
    <LinkRow
      className="-mx-2 rounded-md px-2 py-0"
      linkClassName="font-normal"
      onOpen={onOpen}
      title={
        <span className="text-sm leading-5 text-muted-foreground">
          <span className="text-2xl font-semibold text-foreground num">{average.toFixed(1)}</span>{" "}
          days a week, empty weeks included
        </span>
      }
    />
  );
}

const fetchWeeks = async () => {
  const start = daysBefore(toDateKey(weekStart(new Date())), (MAX_WEEKS - 1) * 7);
  return (await getWeeklyFrequencyAnalytics(start, toDateKey())).weekly_frequency;
};

/** The last 26 weeks of days trained (oldest first, this week last), kept under "consistency". */
export function useConsistencyWeeks(options) {
  return useKeptData("consistency", fetchWeeks, options);
}

export default function ConsistencyCard({ goal = null }) {
  // a page reopened on another day must show that day's week
  const { data: allWeeks = [], status, reload } = useConsistencyWeeks({ refreshOnVisible: true });
  const [open, setOpen] = useSheetState("stat:consistency");
  const [range, setRange] = useScreenState("consistency-range", MAX_WEEKS);

  if (status === "loading") {
    return <div role="status" aria-label="Loading consistency" className="h-72 animate-pulse rounded-2xl bg-muted" />;
  }

  const weeks = allWeeks.slice(-range);
  const hasWeeks = status === "ready" && weeks.length > 0;

  return (
    <section aria-labelledby="consistency-title" className={cn("space-y-3 rounded-2xl border bg-card p-5", hasWeeks && "pb-2")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="consistency-title" className="text-lg font-semibold leading-6 tracking-normal md:text-lg">Consistency</h2>
        {hasWeeks && <RangeSwitch value={range} onChange={setRange} />}
      </div>
      {status === "error" && (
        <div role="alert" className="space-y-2 text-sm">
          <p>Couldn't load your weeks.</p>
          <Button variant="outline" className="h-11" onClick={reload}>Retry</Button>
        </div>
      )}
      {status === "ready" && !hasWeeks && (
        <p className="text-sm leading-5 text-muted-foreground">Your weeks show up here after your first workout.</p>
      )}
      {hasWeeks && (
        <>
          <Average weeks={weeks} onOpen={() => setOpen(true)} />
          <StatDetailSheet open={open} onOpenChange={setOpen} {...consistencyStat(weeks)} />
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
