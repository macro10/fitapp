import { Card } from "../../ui/card";
import VolumeProgressCard from "../cards/VolumeProgressCard";
import TopWorkoutsCard from "../cards/TopWorkoutsCard";
import WorkoutFrequencyCard from "../cards/WorkoutFrequencyCard";
import StrengthGoalsCard from "../cards/StrengthGoalsCard";
import CurrentWeekCard from "../cards/CurrentWeekCard";

export default function OverallProgressTab() {
  console.log('OverallProgressTab rendered');
  
  return (
    <div className="grid grid-cols-1 gap-4">
      <StrengthGoalsCard />
      <CurrentWeekCard />
      
      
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