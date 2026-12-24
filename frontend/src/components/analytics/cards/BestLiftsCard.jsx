// "Best lifts" on Progress: the Heaviest Lift of each exercise, then bodyweight and cardio bests.
// Each row opens its exercise.
import { getBestLifts } from "../../../api";
import { useWeightUnit } from "../../../contexts/PreferencesContext";
import { useKeptData } from "../../../hooks/useKeptData";
import { useScreenState } from "../../../contexts/NavigationContext";
import { LinkRow } from "../../ui/link-card";
import { cn } from "../../../lib/utils";
import { toDateKey } from "../../../utils/bodyWeight";
import { bestRowWords, NEW_THIS_WEEK, valueLegend } from "../../../utils/bestLifts";
import { formatWeight } from "../../../utils/weight";
import { Button } from "../../ui/button";

const FIRST_ROWS = 5;
const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** "285 lb × 5", added weight "+35 lb × 5", most reps "22 reps". */
export function setText({ kind, set }, unit) {
  if (kind === "reps") return `${set.reps} ${set.reps === 1 ? "rep" : "reps"}`;
  return `${kind === "added" ? "+" : ""}${formatWeight(set.weight, unit, set.weight_unit)} × ${set.reps}`;
}

function BestRow({ best, among }) {
  const unit = useWeightUnit();
  const words = bestRowWords(best, unit, among);
  return (
    <LinkRow
      to={`/exercises/${best.exercise_id}`}
      className="-mx-2 rounded-lg px-2 py-3 max-[340px]:[&>[data-chevron]]:hidden"
      afterRound="after:rounded-lg"
      linkClassName="flex items-center gap-x-2.5 whitespace-normal font-normal max-[300px]:flex-wrap max-[300px]:gap-x-1.5"
      title={(
        <>
          {/* one line: the name comes first: when name and day don't fit, the day wraps to a second line that is cut off, and only
              then the name gives way (ellipsis); under 360 px the day is only read out (sr-only); the value never breaks. Very narrow (200% zoom):
              the name gets the first lines to itself, whole words. Above that the dot's place is kept, so the names line up */}
          {best.is_new
            ? <span role="img" aria-label={NEW_THIS_WEEK} className="h-2 w-2 shrink-0 rounded-full bg-primary" />
            : <span aria-hidden="true" className="h-2 w-2 shrink-0 max-[300px]:hidden" />}
          <span className="flex h-5 min-w-0 grow flex-wrap content-start items-center gap-x-2.5 overflow-hidden max-[300px]:contents">
          <span className="min-w-0 truncate text-[15px] font-medium leading-5 max-[300px]:grow max-[300px]:basis-[calc(100%-14px)] max-[300px]:whitespace-normal">
            {words.fullName ? (
              <>
                <span aria-hidden="true">{words.name}</span>
                <span className="sr-only">{words.fullName}</span>
              </>
            ) : words.name}
          </span>{" "}
          <span className="shrink-0 whitespace-nowrap text-[13px] leading-5 text-muted-foreground min-[301px]:max-[359px]:sr-only">{words.day}</span>
          </span>{" "}
          <span className="ml-auto shrink-0 whitespace-nowrap text-[15px] font-bold leading-5 num">{words.value}</span>
          {words.pace && <span className="sr-only"> {words.pace}</span>}
        </>
      )}
    />
  );
}

function BestList({ label, rows, among }) {
  return (
    <ul aria-label={label} className="divide-y">
      {rows.map((best) => (
        <li key={best.exercise_id}>
          <BestRow best={best} among={among} />
        </li>
      ))}
    </ul>
  );
}

function Lifts({ lifts, among }) {
  const [all, setAll] = useScreenState("best-lifts-open", false);
  return (
    <div>
      <BestList label="Best lifts" rows={all ? lifts : lifts.slice(0, FIRST_ROWS)} among={among} />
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

function SmallGroup({ title, rows, among }) {
  return (
    <div className="pt-2">
      <h3 className="text-[13px] font-medium leading-[18px] tracking-normal text-muted-foreground">{title}</h3>
      <BestList label={title} rows={rows} among={among} />
    </div>
  );
}

export default function BestLiftsCard() {
  const unit = useWeightUnit();
  const { data: best, status, reload } = useKeptData("best-lifts", () => getBestLifts(toDateKey()), {
    refreshOnVisible: true, // a page reopened later must show what was logged since
  }); // { lifts, bodyweight, cardio }

  if (status === "loading") {
    return <div role="status" aria-label="Loading best lifts" className="h-80 animate-pulse rounded-2xl bg-muted" />;
  }

  const hasRows = status === "ready" && Object.values(best).some((rows) => rows.length > 0);
  // every row of the card: two lifts never show the same short name
  const among = hasRows ? Object.values(best).flat() : [];
  const hasWeights = hasRows && (best.lifts.length > 0 || best.bodyweight.some((row) => row.kind !== "reps"));

  return (
    <section aria-labelledby="best-lifts-title" className={cn("space-y-3 rounded-2xl border bg-card p-5", hasRows && "space-y-1 pb-2")}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="best-lifts-title" className="text-lg font-semibold leading-6 tracking-normal md:text-lg">Best lifts</h2>
        {hasWeights && <span className="whitespace-nowrap text-[13px] leading-[18px] text-muted-foreground">{valueLegend(unit)}</span>}
      </div>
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
          {best.lifts.length > 0 && <Lifts lifts={best.lifts} among={among} />}
          {best.bodyweight.length > 0 && <SmallGroup title="Bodyweight" rows={best.bodyweight} among={among} />}
          {best.cardio.length > 0 && <SmallGroup title="Cardio" rows={best.cardio} among={among} />}
        </>
      )}
    </section>
  );
}
