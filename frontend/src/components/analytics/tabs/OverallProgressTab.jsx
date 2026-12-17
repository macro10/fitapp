import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { useKeptState } from "../../../hooks/useKeptData";
import HabitGoalCard from "../cards/HabitGoalCard";
import NextStepCard from "../cards/NextStepCard";
import StrengthGoalsCard from "../cards/StrengthGoalsCard";
import ConsistencyCard from "../cards/ConsistencyCard";
import MuscleBalanceCard from "../cards/MuscleBalanceCard";
import BestLiftsCard from "../cards/BestLiftsCard";

const MAX_WAIT = 800; // ms

/**
 * The top cards have no fixed height (a suggestion may not be there at all), so everything under the first one
 * stays hidden, but loading, until they have their answers: the page appears once instead of jumping.
 * Once it has appeared, a return shows it at once.
 */
function useSettled(count) {
  const [ready, setReady] = useState(() => new Set());
  const [shown, setShown] = useKeptState("progress-shown", false);
  const settled = shown || ready.size >= count;
  useEffect(() => {
    if (settled) {
      setShown(true);
      return undefined;
    }
    const timer = setTimeout(() => setShown(true), MAX_WAIT);
    return () => clearTimeout(timer);
  }, [settled, setShown]);
  const settle = useCallback((name) => setReady((r) => (r.has(name) ? r : new Set(r).add(name))), []);
  return [settled, settle];
}

export default function OverallProgressTab() {
  // Both kept: the first frame of a return must have the height the page was left with
  const [daysPerWeek, setDaysPerWeek] = useKeptState("progress-goal", null); // the Habit Goal, for the line in Consistency
  const [habitChanges, setHabitChanges] = useState(0); // a new goal or Break can change the Next Step
  const [asking, setAsking] = useKeptState("progress-asking", false); // the Habit Goal setup is open: one request at a time is enough
  const [settled, settle] = useSettled(3);

  return (
    <div className="grid grid-cols-1 gap-4">
      <HabitGoalCard
        onGoal={setDaysPerWeek}
        onChange={() => setHabitChanges((n) => n + 1)}
        onAsking={setAsking}
        onReady={useCallback(() => settle("habit"), [settle])}
      />
      <div className={settled ? "contents" : "hidden"}>
        <NextStepCard refresh={habitChanges} quiet={asking} late={settled} onReady={useCallback(() => settle("next"), [settle])} />
        <StrengthGoalsCard onReady={useCallback(() => settle("goals"), [settle])} />
        <ConsistencyCard goal={daysPerWeek} />
        <MuscleBalanceCard />
        <BestLiftsCard />
        <Link
          to="/recap"
          className="flex min-h-[44px] items-center justify-between gap-3 rounded-2xl border bg-card px-5 py-3 text-sm font-medium transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Earlier weeks
          <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />
        </Link>
      </div>
    </div>
  );
}
