import { useCallback, useEffect, useState } from "react";
import HabitGoalCard from "../cards/HabitGoalCard";
import NextStepCard from "../cards/NextStepCard";
import StrengthGoalsCard from "../cards/StrengthGoalsCard";
import ConsistencyCard from "../cards/ConsistencyCard";
import MuscleBalanceCard from "../cards/MuscleBalanceCard";
import RecentRecordsCard from "../cards/RecentRecordsCard";

const MAX_WAIT = 800; // ms

/**
 * The top cards have no fixed height (a suggestion may not be there at all), so everything under the first one
 * stays hidden, but loading, until they have their answers: the page appears once instead of jumping.
 */
function useSettled(count) {
  const [ready, setReady] = useState(() => new Set());
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), MAX_WAIT);
    return () => clearTimeout(timer);
  }, []);
  const settle = useCallback((name) => setReady((r) => (r.has(name) ? r : new Set(r).add(name))), []);
  return [waited || ready.size >= count, settle];
}

export default function OverallProgressTab() {
  const [daysPerWeek, setDaysPerWeek] = useState(null); // the Habit Goal, for the line in Consistency
  const [habitChanges, setHabitChanges] = useState(0); // a new goal or Break can change the Next Step
  const [asking, setAsking] = useState(false); // the Habit Goal setup is open: one request at a time is enough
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
        <RecentRecordsCard />
      </div>
    </div>
  );
}
