// Area page (`/areas/:group`): am I getting stronger here? One lift in real sets first, then all lifts and the weekly sets.
import { useParams } from "react-router-dom";
import { getArea } from "../../api";
import { Redirect, useBack } from "../../contexts/NavigationContext";
import { useGoalSaving } from "../../hooks/useAreas";
import { useKeptData } from "../../hooks/useKeptData";
import { AREA_GROUPS } from "../../utils/areaVerdict";
import { toDateKey } from "../../utils/bodyWeight";
import { areaKey } from "../../utils/keptWorkouts";
import { BottomActionBar } from "../ui/bottom-action-bar";
import { LoadError } from "../ui/load-error";
import { AreaStrength } from "./AreaStrength";
import { MuscleChips } from "./MuscleChips";
import { StartAreaButton } from "./StartAreaButton";
import { WeeklySets } from "./WeeklySets";

function Area({ group }) {
  const saving = useGoalSaving(group); // until it is answered, both the kept page and the server may have the old goal
  const { data: area, status: kept, error, reload } = useKeptData(areaKey(group), () => getArea(group, toDateKey()), { when: !saving });
  // an answer kept by an older version lacks one of these: wait for the new one
  const complete = area?.strength && area.weekly_sets;
  const status = saving ? "loading" : kept === "ready" && !complete ? (error ? "error" : "loading") : kept;

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-7 pt-4">
        {status === "loading" && (
          <div className="py-16 text-center text-sm text-muted-foreground" role="status">Loading…</div>
        )}
        {status === "error" && (
          <LoadError title="Couldn't load this area" error={error} onRetry={reload} className="py-16" />
        )}
        {status === "ready" && (
          <div className="space-y-7">
            <AreaStrength group={group} strength={area.strength} />
            <WeeklySets group={group} weeklySets={area.weekly_sets} />
          </div>
        )}
      </main>
  );
}

export default function AreaPage() {
  const { group } = useParams();
  const goBack = useBack("/analytics");
  if (!AREA_GROUPS.includes(group)) return <Redirect to="/analytics" />;
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <MuscleChips group={group} onBack={goBack} />
      <h1 className="sr-only">{`${group.charAt(0).toUpperCase()}${group.slice(1)}`}</h1>
      <Area key={group} group={group} />
      {/* outside Area: there while it loads, and in the page's flow, so the content always ends above it */}
      <BottomActionBar className="bg-background backdrop-blur-none" primary={<StartAreaButton group={group} />} />
    </div>
  );
}
