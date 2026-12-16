import { useState } from "react";
import HabitGoalCard from "../cards/HabitGoalCard";
import StrengthGoalsCard from "../cards/StrengthGoalsCard";
import ConsistencyCard from "../cards/ConsistencyCard";
import MuscleBalanceCard from "../cards/MuscleBalanceCard";
import RecentRecordsCard from "../cards/RecentRecordsCard";

export default function OverallProgressTab() {
  const [daysPerWeek, setDaysPerWeek] = useState(null); // the Habit Goal, for the line in Consistency

  return (
    <div className="grid grid-cols-1 gap-4">
      <HabitGoalCard onGoal={setDaysPerWeek} />
      <StrengthGoalsCard />
      <ConsistencyCard goal={daysPerWeek} />
      <MuscleBalanceCard />
      <RecentRecordsCard />
    </div>
  );
}
