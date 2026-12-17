// Weekly volume (`/analytics/volume`), opened from the Consistency card on Progress.
import useGoBack from "../../hooks/useGoBack";
import { TopBar } from "../ui/top-bar";
import WeeklyVolumeChart from "./charts/WeeklyVolumeChart";

export default function WeeklyVolumePage() {
  const goBack = useGoBack("/analytics");

  return (
    <div className="min-h-screen bg-background pb-[env(safe-area-inset-bottom,0px)]">
      <TopBar title="Weekly volume" subtitle="Total and average per workout, last 6 months" onBack={goBack} />
      <main className="mx-auto max-w-3xl px-4 py-4">
        <WeeklyVolumeChart />
      </main>
    </div>
  );
}
