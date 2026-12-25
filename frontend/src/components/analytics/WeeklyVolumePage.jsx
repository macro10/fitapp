// Weekly volume (`/analytics/volume`): reached by its address only since Progress lost the Consistency card.
import { TopBar } from "../ui/top-bar";
import WeeklyVolumeChart from "./charts/WeeklyVolumeChart";
import { useBack } from "../../contexts/NavigationContext";

export default function WeeklyVolumePage() {
  const goBack = useBack("/analytics");

  return (
    <div className="min-h-screen bg-background pb-[env(safe-area-inset-bottom,0px)]">
      <TopBar title="Weekly volume" subtitle="Total and average per workout, last 6 months" onBack={goBack} />
      <main className="mx-auto max-w-3xl px-4 py-4">
        <WeeklyVolumeChart />
      </main>
    </div>
  );
}
