// "Strength goals" on Progress: up to three goals, each with its best set and a bar from the best
// when the goal was set to the target. A goal opens its form; without goals, a short invitation.
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getStrengthGoals } from "../../../api";
import { useWeightUnit } from "../../../contexts/PreferencesContext";
import { formatShortDate } from "../../../utils/formatDate";
import { formatBest, formatGoalTarget, MAX_GOALS } from "../../../utils/strengthGoal";
import { Button } from "../../ui/button";

const LINK = "inline-flex min-h-[44px] shrink-0 items-center rounded-md text-[15px] font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const TITLE = "text-lg font-semibold leading-6 tracking-normal md:text-lg";

function GoalRow({ goal, unit }) {
  const best = formatBest(goal.best, goal.exercise, unit);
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
        <span
          role="progressbar"
          aria-label={`${goal.exercise.name} progress`}
          aria-valuenow={goal.progress}
          aria-valuemin={0}
          aria-valuemax={100}
          className="block h-1.5 overflow-hidden rounded-full bg-muted"
        >
          <span className="block h-full rounded-full bg-primary" style={{ width: `${goal.progress}%` }} />
        </span>
      </Link>
    </li>
  );
}

export default function StrengthGoalsCard() {
  const unit = useWeightUnit();
  const [status, setStatus] = useState("loading"); // loading | ready | error
  const [goals, setGoals] = useState([]);

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      setGoals(await getStrengthGoals());
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (status === "loading") {
    return <div role="status" aria-label="Loading strength goals" className="h-28 animate-pulse rounded-2xl bg-muted" />;
  }

  if (status === "ready" && goals.length === 0) {
    return (
      <section aria-labelledby="strength-goals-title" className="flex items-center justify-between gap-4 rounded-2xl border bg-card p-5">
        <div>
          <h2 id="strength-goals-title" className={TITLE}>Add a strength goal</h2>
          <p className="mt-0.5 text-sm leading-5 text-muted-foreground">Pick a lift and the set you want to hit.</p>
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
          : <span className="text-sm text-muted-foreground num">{goals.length} of {MAX_GOALS}</span>)}
      </div>
      {status === "error" ? (
        <div role="alert" className="space-y-2 pb-4 text-sm">
          <p>Couldn't load your strength goals.</p>
          <Button variant="outline" className="h-11" onClick={load}>Retry</Button>
        </div>
      ) : (
        <ul className="divide-y">
          {goals.map((goal) => <GoalRow key={goal.id} goal={goal} unit={unit} />)}
        </ul>
      )}
    </section>
  );
}
