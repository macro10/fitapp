// Area page (`/areas/:group`): is this muscle group trained enough? Verdict first, then the sets behind it.
import { useParams } from "react-router-dom";
import { getArea } from "../../api";
import { Redirect, useBack } from "../../contexts/NavigationContext";
import { useKeptData } from "../../hooks/useKeptData";
import { AREA_GROUPS, areaSubline, areaVerdict, showsStartButton } from "../../utils/areaVerdict";
import { toDateKey } from "../../utils/bodyWeight";
import AreaSetsChart from "../analytics/charts/AreaSetsChart";
import { LoadError } from "../ui/load-error";
import { SectionLabel } from "../ui/section-label";
import { TopBar } from "../ui/top-bar";
import { AreaLiftsCard } from "./AreaLiftsCard";
import { AreaSessionsCard } from "./AreaSessionsCard";
import { StartAreaButton } from "./StartAreaButton";

function Area({ group }) {
  const goBack = useBack("/analytics");
  const { data: area, status, error, reload } = useKeptData(`area:${group}`, () => getArea(group, toDateKey()));

  return (
    <div className="min-h-screen bg-background pb-[env(safe-area-inset-bottom,0px)]">
      {/* the title stops growing at 6vw, so a long name ("Shoulders") stays whole on a narrow screen with large text */}
      <TopBar title={<span className="capitalize text-[length:min(1.125rem,6vw)]">{group}</span>} titleAs={status === "ready" ? "p" : undefined} onBack={goBack} />
      <main className="mx-auto max-w-3xl px-4 py-4">
        {status === "loading" && (
          <div className="py-16 text-center text-sm text-muted-foreground" role="status">Loading…</div>
        )}
        {status === "error" && (
          <LoadError title="Couldn't load this area" error={error} onRetry={reload} className="py-16" />
        )}
        {status === "ready" && (
          <div className="space-y-4">
            <header>
              <h1 className="text-2xl font-semibold leading-tight">{areaVerdict(area.state)}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{areaSubline(area)}</p>
            </header>
            <section aria-labelledby="area-sets-title" className="space-y-2 rounded-2xl border bg-card p-4">
              <div className="flex items-baseline justify-between gap-3">
                <SectionLabel id="area-sets-title" className="mb-0">Sets per week</SectionLabel>
                <span className="text-[13px] text-muted-foreground">last 8 weeks</span>
              </div>
              <AreaSetsChart weeks={area.weeks} usualSets={area.usual_sets} />
            </section>
            <AreaSessionsCard group={group} sessions={area.sessions} total={area.sessions_total}
              lastVsPrevious={area.last_vs_previous} />
            <AreaLiftsCard group={group} lifts={area.lifts} />
            {showsStartButton(area.state) && <StartAreaButton group={group} />}
          </div>
        )}
      </main>
    </div>
  );
}

export default function AreaPage() {
  const { group } = useParams();
  if (!AREA_GROUPS.includes(group)) return <Redirect to="/analytics" />;
  return <Area key={group} group={group} />;
}
