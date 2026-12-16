// "Strength goals" on Progress: up to three goals, each with its best set and a bar from the best
// when the goal was set to the target, its Lift Trend and when the target may be reached. A goal opens its form;
// without goals, a short invitation. "Reached" opens the goals already reached, when there are any.
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getReachedStrengthGoals, getStrengthGoals } from "../../../api";
import { useWeightUnit } from "../../../contexts/PreferencesContext";
import { cn } from "../../../lib/utils";
import { toDateKey } from "../../../utils/bodyWeight";
import { formatShortDate } from "../../../utils/formatDate";
import { formatBest, formatGoalTarget, formatOutlook, MAX_GOALS, TREND_LABELS } from "../../../utils/strengthGoal";
import { Button } from "../../ui/button";
import LiftTrendLine from "../charts/LiftTrendLine";

const LINK = "inline-flex min-h-[44px] shrink-0 items-center rounded-md text-[15px] font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const TITLE = "text-lg font-semibold leading-6 tracking-normal md:text-lg";

function GoalRow({ goal, unit, today }) {
  const best = formatBest(goal.best, goal.exercise, unit);
  const trend = TREND_LABELS[goal.trend];
  const trendColor = goal.trend === "rising" ? "text-primary" : "text-muted-foreground";
  const outlook = formatOutlook(goal);
  return (
    <li>
      <Link
        to={`/goals/${goal.id}`}
        className="flex flex-col gap-2.5 rounded-md py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {/* name + target, then best + deadline: a long deadline never squeezes the name */}
        <span className="block">
          <span className="flex items-start justify-between gap-3 font-semibold">
            <span className="line-clamp-2 min-w-0 break-words">{goal.exercise.name}</span>
            <span className="shrink-0 whitespace-nowrap num">{formatGoalTarget(goal, unit)}</span>
          </span>
          <span className="flex flex-wrap justify-between gap-x-3 text-sm text-muted-foreground num">
            <span className="whitespace-nowrap">{best ? `Best ${best}` : "No best yet"}</span>
            <span className="whitespace-nowrap">{goal.deadline ? `goal by ${formatShortDate(goal.deadline)}` : "goal"}</span>
          </span>
        </span>
        {/* the line shares the bar's row, so it never takes width from a long name */}
        <span className="flex items-center gap-4">
          <span
            role="progressbar"
            aria-label={`${goal.exercise.name} progress`}
            aria-valuenow={goal.progress}
            aria-valuemin={0}
            aria-valuemax={100}
            className="block h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted"
          >
            <span className="block h-full rounded-full bg-primary" style={{ width: `${goal.progress}%` }} />
          </span>
          <span className={cn("contents", trendColor)}>
            <LiftTrendLine points={goal.points} today={today} label={`${goal.exercise.name} strength over 12 weeks: ${trend}`} />
          </span>
        </span>
        <span className="flex flex-wrap justify-between gap-x-3 text-sm text-muted-foreground">
          <span className={cn("font-medium", trendColor)}>{trend}</span>
          {outlook && <span className="num">{outlook}</span>}
        </span>
      </Link>
    </li>
  );
}

// Whether any goal was reached; a failed load just leaves the link out.
function useHasReached() {
  const [hasReached, setHasReached] = useState(false);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const reached = await getReachedStrengthGoals();
        if (alive) setHasReached(reached.length > 0);
      } catch { /* no link */ }
    })();
    return () => { alive = false; };
  }, []);
  return hasReached;
}

const ReachedLink = () => (
  <Link to="/goals/reached" aria-label="Reached strength goals" className={cn(LINK, "font-medium text-muted-foreground")}>
    Reached
  </Link>
);

/** `onReady()`: once it has an answer or failed. */
export default function StrengthGoalsCard({ onReady }) {
  const unit = useWeightUnit();
  const today = toDateKey();
  const [status, setStatus] = useState("loading"); // loading | ready | error
  const [goals, setGoals] = useState([]);
  const hasReached = useHasReached();

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      setGoals(await getStrengthGoals(toDateKey()));
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (status !== "loading") onReady?.(); }, [status, onReady]);

  if (status === "loading") {
    return <div role="status" aria-label="Loading strength goals" className="h-28 animate-pulse rounded-2xl bg-muted" />;
  }

  if (status === "ready" && goals.length === 0) {
    return (
      <section aria-labelledby="strength-goals-title" className="flex items-center justify-between gap-4 rounded-2xl border bg-card p-5">
        <div>
          <h2 id="strength-goals-title" className={TITLE}>Add a strength goal</h2>
          <p className="mt-0.5 text-sm leading-5 text-muted-foreground">Pick a lift and the set you want to hit.</p>
          {hasReached && <ReachedLink />}
        </div>
        <Link to="/goals/new" className={LINK}>Pick a lift</Link>
      </section>
    );
  }

  return (
    <section aria-labelledby="strength-goals-title" className="rounded-2xl border bg-card px-5 pb-1 pt-3">
      <div className="flex min-h-[44px] items-center justify-between gap-3">
        <h2 id="strength-goals-title" className={TITLE}>Strength goals</h2>
        {status === "ready" && (goals.length < MAX_GOALS
          ? <Link to="/goals/new" className={LINK}>Add goal</Link>
          : <span className="text-sm text-muted-foreground num">{goals.length > MAX_GOALS ? `${goals.length} goals` : `${goals.length} of ${MAX_GOALS}`}</span>)}
      </div>
      {status === "error" ? (
        <div role="alert" className="space-y-2 pb-4 text-sm">
          <p>Couldn't load your strength goals.</p>
          <Button variant="outline" className="h-11" onClick={load}>Retry</Button>
        </div>
      ) : (
        <ul className="divide-y">
          {goals.map((goal) => <GoalRow key={goal.id} goal={goal} unit={unit} today={today} />)}
        </ul>
      )}
      {hasReached && <div className="border-t"><ReachedLink /></div>}
    </section>
  );
}
