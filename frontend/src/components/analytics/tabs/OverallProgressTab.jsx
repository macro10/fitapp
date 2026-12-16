import VolumeProgressCard from "../cards/VolumeProgressCard";
import TopWorkoutsCard from "../cards/TopWorkoutsCard";
import WorkoutFrequencyCard from "../cards/WorkoutFrequencyCard";
import HabitGoalCard from "../cards/HabitGoalCard";
import StrengthGoalsCard from "../cards/StrengthGoalsCard";

export default function OverallProgressTab() {
  return (
    <div className="grid grid-cols-1 gap-4">
      <HabitGoalCard />
      <StrengthGoalsCard />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <VolumeProgressCard />
        <WorkoutFrequencyCard /> 
        <div>
          <TopWorkoutsCard />
        </div>
      </div>
    </div>
  );
}