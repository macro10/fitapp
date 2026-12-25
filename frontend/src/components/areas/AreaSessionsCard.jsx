// "<Group> sessions" on the Area page: the workouts that trained this area, each with only this area's volume.
import { useWeightUnit } from "../../contexts/PreferencesContext";
import { areaSessionsTitle, lastSessionLine, sessionsNote, sessionsToggleLabel } from "../../utils/areaVerdict";
import { formatShortDate } from "../../utils/formatDate";
import { shortWorkoutTitle } from "../../utils/shortNames";
import { formatVolumeFull } from "../../utils/weight";
import { LinkRow } from "../ui/link-card";
import { SectionLabel } from "../ui/section-label";
import { ShowAllList } from "../ui/show-all-list";

const SHOWN_FIRST = 3;

export function AreaSessionsCard({ group, sessions, total, lastVsPrevious }) {
  const unit = useWeightUnit();
  if (!sessions?.length) return null;
  const line = lastSessionLine(lastVsPrevious);
  return (
    <section aria-labelledby="area-sessions-title" className="space-y-2">
      <SectionLabel id="area-sessions-title" className="mb-0">{areaSessionsTitle(group)}</SectionLabel>
      <div className="overflow-hidden rounded-2xl border bg-card">
        {line && <p className="border-b px-4 py-3 text-[15px] font-semibold">{line}</p>}
        <ShowAllList
          name="area-sessions"
          items={sessions}
          limit={SHOWN_FIRST}
          showLabel={sessionsToggleLabel(sessions.length, total)}
          expandedNote={sessionsNote(sessions.length, total)}
          getKey={(session) => session.workout_id}
          className="divide-y"
          renderItem={(session) => (
            <LinkRow
              to={`/workouts/${session.workout_id}`}
              afterRound="focus-visible:after:ring-inset"
              linkClassName="flex min-w-0 flex-wrap items-baseline gap-x-3 text-sm font-normal"
              title={(
                <>
                  <span className="w-14 shrink-0 font-medium">{formatShortDate(session.workout_day)}</span>
                  <span className="min-w-0 flex-1 text-muted-foreground">{shortWorkoutTitle(session.name)}</span>
                  <span className="font-semibold tabular-nums">{formatVolumeFull(session.area_volume, unit)}</span>
                </>
              )}
            />
          )}
        />
      </div>
    </section>
  );
}
