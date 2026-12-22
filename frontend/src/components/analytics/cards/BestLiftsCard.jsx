// "Best lifts" on Progress: the Heaviest Lift of each exercise, then bodyweight and cardio bests.
// Each row opens its exercise.
import { getBestLifts } from "../../../api";
import { useWeightUnit } from "../../../contexts/PreferencesContext";
import { useKeptData } from "../../../hooks/useKeptData";
import { useScreenState } from "../../../contexts/NavigationContext";
import { LinkRow } from "../../ui/link-card";
import { cn } from "../../../lib/utils";
import { toDateKey } from "../../../utils/bodyWeight";
import { formatDistance, formatPace } from "../../../utils/cardio";
import { formatWeight } from "../../../utils/weight";
import { relativeDay } from "../../../utils/workoutWeeks";
import { Button } from "../../ui/button";

const FIRST_ROWS = 5;
const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** "285 lb × 5", added weight "+35 lb × 5", most reps "22 reps". */
export function setText({ kind, set }, unit) {
  if (kind === "reps") return `${set.reps} ${set.reps === 1 ? "rep" : "reps"}`;
  return `${kind === "added" ? "+" : ""}${formatWeight(set.weight, unit, set.weight_unit)} × ${set.reps}`;
}

const pill = "whitespace-nowrap rounded-full px-2 text-[0.6875rem] font-medium";

/** "1.5× body weight" (read out as "1.5 times body weight") or "2 plates a side". */
function Milestone({ kind, value }) {
  return (
    <span className={cn(pill, "bg-muted text-foreground")}>
      {kind === "body_weight" ? (
        <>
          <span aria-hidden="true">{value}× body weight</span>
          <span className="sr-only">{value} times body weight</span>
        </>
      ) : (
        `${value} ${value === 1 ? "plate" : "plates"} a side`
      )}
    </span>
  );
}

function BestRow({ best }) {
  const unit = useWeightUnit();
  const { entry } = best; // cardio only
  return (
    <LinkRow
      to={`/exercises/${best.exercise_id}`}
      className="-mx-2 rounded-lg px-2 py-3"
      afterRound="after:rounded-lg"
      linkClassName="flex items-center gap-3 whitespace-normal font-normal"
      title={(
        <>
          <span className="min-w-0 flex-1">
            <span className="block break-words text-[15px] font-medium leading-5">{best.exercise_name}</span>{" "}
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] leading-[18px] text-muted-foreground">
              {relativeDay(best.workout_day)}{" "}
              {best.is_new && <span className={cn(pill, "bg-primary/10 text-primary")}>New</span>}
              {best.is_new && best.milestone && " "}
              {best.milestone && <Milestone {...best.milestone} />}
            </span>
          </span>
          {(best.is_new || best.milestone) && " "}
          <span className="shrink-0 whitespace-nowrap text-right num">
            <span className="block text-[15px] font-semibold leading-5">
              {entry ? `${formatDistance(entry.distance)} ${entry.distance_unit}` : setText(best, unit)}
            </span>
            {entry && (
              <>
                {" "}
                <span className="block text-[13px] leading-[18px] text-muted-foreground">
                  {formatPace(entry.duration_sec, entry.distance, entry.distance_unit)}
                </span>
              </>
            )}
          </span>
        </>
      )}
    />
  );
}

function BestList({ label, rows }) {
  return (
    <ul aria-label={label} className="divide-y">
      {rows.map((best) => (
        <li key={best.exercise_id}>
          <BestRow best={best} />
        </li>
      ))}
    </ul>
  );
}

function Lifts({ lifts }) {
  const [all, setAll] = useScreenState("best-lifts-open", false);
  return (
    <div>
      <BestList label="Best lifts" rows={all ? lifts : lifts.slice(0, FIRST_ROWS)} />
      {lifts.length > FIRST_ROWS && (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className={cn("min-h-[44px] rounded-md text-sm text-muted-foreground underline-offset-4 hover:underline", focusRing)}
        >
          {all ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  );
}

function SmallGroup({ title, rows }) {
  return (
    <div className="pt-2">
      <h3 className="text-[13px] font-medium leading-[18px] tracking-normal text-muted-foreground">{title}</h3>
      <BestList label={title} rows={rows} />
    </div>
  );
}

export default function BestLiftsCard() {
  const { data: best, status, reload } = useKeptData("best-lifts", () => getBestLifts(toDateKey()), {
    refreshOnVisible: true, // a page reopened later must show what was logged since
  }); // { lifts, bodyweight, cardio }

  if (status === "loading") {
    return <div role="status" aria-label="Loading best lifts" className="h-80 animate-pulse rounded-2xl bg-muted" />;
  }

  const hasRows = status === "ready" && Object.values(best).some((rows) => rows.length > 0);

  return (
    <section aria-labelledby="best-lifts-title" className={cn("space-y-3 rounded-2xl border bg-card p-5", hasRows && "space-y-1 pb-2")}>
      <h2 id="best-lifts-title" className="text-lg font-semibold leading-6 tracking-normal md:text-lg">Best lifts</h2>
      {status === "error" && (
        <div role="alert" className="space-y-2 text-sm">
          <p>Couldn't load your best lifts.</p>
          <Button variant="outline" className="h-11" onClick={reload}>Retry</Button>
        </div>
      )}
      {status === "ready" && !hasRows && (
        <p className="text-sm leading-5 text-muted-foreground">Log a workout and your heaviest lifts show up here.</p>
      )}
      {hasRows && (
        <>
          {best.lifts.length > 0 && <Lifts lifts={best.lifts} />}
          {best.bodyweight.length > 0 && <SmallGroup title="Bodyweight" rows={best.bodyweight} />}
          {best.cardio.length > 0 && <SmallGroup title="Cardio" rows={best.cardio} />}
        </>
      )}
    </section>
  );
}
