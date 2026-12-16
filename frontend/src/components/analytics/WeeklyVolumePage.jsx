// Weekly volume (`/analytics/volume`), opened from the Consistency card on Progress.
import { useLocation, useNavigate } from "react-router-dom";
import { TopBar } from "../ui/top-bar";
import WeeklyVolumeChart from "./charts/WeeklyVolumeChart";

export default function WeeklyVolumePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const back = () => (location.key !== "default" ? navigate(-1) : navigate("/analytics", { replace: true }));

  return (
    <div className="min-h-screen bg-background pb-[env(safe-area-inset-bottom,0px)]">
      <TopBar title="Weekly volume" subtitle="Total and average per workout, last 6 months" onBack={back} />
      <main className="mx-auto max-w-3xl px-4 py-4">
        <WeeklyVolumeChart />
      </main>
    </div>
  );
}
