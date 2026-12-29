// Area page (`/areas/:group`): am I getting stronger here? One lift in real sets first, then all lifts and the sets.
import { useParams } from "react-router-dom";
import { getArea } from "../../api";
import { Redirect, useBack } from "../../contexts/NavigationContext";
import { useKeptData } from "../../hooks/useKeptData";
import { AREA_GROUPS, showsStartButton } from "../../utils/areaVerdict";
import { toDateKey } from "../../utils/bodyWeight";
import AreaSetsChart from "../analytics/charts/AreaSetsChart";
import { LoadError } from "../ui/load-error";
import { SectionLabel } from "../ui/section-label";
import { AreaSessionsCard } from "./AreaSessionsCard";
import { AreaStrength } from "./AreaStrength";
import { MuscleChips } from "./MuscleChips";
import { StartAreaButton } from "./StartAreaButton";

function Area({ group }) {
  const { data: area, status: kept, error, reload } = useKeptData(`area:${group}`, () => getArea(group, toDateKey()));
  // an answer kept by an older version has no `strength`: wait for the new one
  const status = kept === "ready" && !area.strength ? (error ? "error" : "loading") : kept;

  return (
    <main className="mx-auto max-w-3xl px-4 py-4">
        {status === "loading" && (
          <div className="py-16 text-center text-sm text-muted-foreground" role="status">Loading…</div>
        )}
        {status === "error" && (
          <LoadError title="Couldn't load this area" error={error} onRetry={reload} className="py-16" />
        )}
        {status === "ready" && (
          <div className="space-y-7">
            <AreaStrength group={group} strength={area.strength} />
            <section aria-labelledby="area-sets-title" className="space-y-2 rounded-2xl border bg-card p-4">
              <div className="flex items-baseline justify-between gap-3">
                <SectionLabel id="area-sets-title" className="mb-0">Sets per week</SectionLabel>
                <span className="text-[13px] text-muted-foreground">last 8 weeks</span>
              </div>
              <AreaSetsChart weeks={area.weeks} usualSets={area.usual_sets} />
            </section>
            <AreaSessionsCard group={group} sessions={area.sessions} total={area.sessions_total}
              lastVsPrevious={area.last_vs_previous} />
            {showsStartButton(area.state) && <StartAreaButton group={group} />}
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
    <div className="min-h-screen bg-background pb-[env(safe-area-inset-bottom,0px)]">
      <MuscleChips group={group} onBack={goBack} />
      <h1 className="sr-only">{`${group.charAt(0).toUpperCase()}${group.slice(1)}`}</h1>
      <Area key={group} group={group} />
    </div>
  );
}
