// Read-only list of a saved workout's performed exercises (workout detail, finish summary):
// one card per exercise with its grouped sets; superset members sit together under a
// "Superset" label with a bracket, in member order.
// Own cards open the exercise detail page (tappable 03). `social` (a friend's workout, ADR 0004): no exercise-detail links (they'd open the viewer's own
// records) and set weights with their unit. Feed rows (own or a friend's) carry only `uses_body_weight`,
// never Body Weight Used, so rows that read as BW show no per-exercise volume (it would be wrong). A friend's
// Bodyweight Exercise never shows one, nor does any friend's row at 0.
import PrMark from "./ui/pr-mark";
import { LinkCard, LinkRow } from "./ui/link-card";
import { InfoCard } from "./ui/card";
import {
  displayItems,
  exerciseVolume,
  formatSetGroup,
  groupSets,
  performedExerciseInfo,
} from "../utils/workoutDetail";
import { formatCardioLine, isCardioEntry } from "../utils/cardio";
import { convertWeight, formatVolumeFull, normalizeUnit } from "../utils/weight";
import { isBodyweight, readsAsBodyweight } from "../utils/setLoad";
import { useWeightUnit } from "../contexts/PreferencesContext";

const exerciseIdOf = (pe) => (pe?.exercise && typeof pe.exercise === "object" ? pe.exercise.id : pe?.exercise);
// Own rows open the exercise detail page (the whole card); a friend's rows stay plain (ADR 0004).
const linkedRow = (pe, social) => !social && exerciseIdOf(pe) != null;

// The set groups of `pe` holding a record set (PR Mark): `prs` entries with this row's id and a set_index.
function markedGroups(pe, prs) {
  const sets = prs.filter((pr) => pr.performed_exercise_id != null && pr.performed_exercise_id === pe.id && pr.set_index != null);
  return (g) => sets.some((pr) => pr.set_index >= g.index && pr.set_index < g.index + g.count);
}

function ExerciseCard({ Row = LinkRow, pe, exerciseMap, social, prs, rowClassName, afterRound }) {
  const isMarked = markedGroups(pe, prs);
  const unit = useWeightUnit();
  const info = performedExerciseInfo(pe, exerciseMap);
  const name = info?.name || "Exercise";
  const setsText = `${pe.sets} ${pe.sets === 1 ? "set" : "sets"}`;
  // A row that reads as BW without a Body Weight Used (a feed row, own or a friend's) has no knowable volume.
  const unknownVolume = readsAsBodyweight(info, pe) && pe.body_weight_used == null;
  const volumeLb = exerciseVolume(pe, exerciseMap);
  const volume = formatVolumeFull(volumeLb, unit);
  const hideVolume = unknownVolume || (social && (isBodyweight(info) || Math.round(convertWeight(volumeLb, "lb", unit)) === 0));
  const cardio = isCardioEntry(pe);
  const meta = cardio ? (
    <span className="shrink-0 text-sm text-muted-foreground tabular-nums" data-testid="cardio-line">
      {formatCardioLine(pe)}
    </span>
  ) : (
    <span className="ml-auto text-xs text-muted-foreground tabular-nums">
      {hideVolume ? setsText : `${setsText} · ${volume}`}
    </span>
  );
  const sets = !cardio && (
    <ul className="mt-2 flex flex-wrap gap-2" aria-label={`${name} sets`}>
      {groupSets(pe).map((g, i) => (
        <li key={i} className="inline-flex items-center gap-1 rounded-md bg-muted/40 px-2.5 py-1 text-sm tabular-nums">
          {isMarked(g) && <PrMark />}
          {formatSetGroup(g, unit, normalizeUnit(pe.weight_unit), info, pe, { label: !!social, other: !social })}
          {isMarked(g) && <span className="sr-only">, PR set</span>}
        </li>
      ))}
    </ul>
  );
  if (linkedRow(pe, social)) {
    return (
      <Row to={`/exercises/${exerciseIdOf(pe)}`} title={name} className={rowClassName} afterRound={afterRound}>
        <p className="mt-0.5">{meta}</p>
        {sets}
      </Row>
    );
  }
  return (
    <>
      <div className={cardio ? "flex items-baseline justify-between gap-3" : "flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5"}>
        <span className="min-w-0 break-words font-semibold">{name}</span>
        {meta}
      </div>
      {sets}
    </>
  );
}

export default function PerformedExerciseList({ workout, exerciseMap, className = "", social = false, prs = [] }) {
  return (
    <ul className={`space-y-2 ${className}`} aria-label="Exercises">
      {displayItems(workout).map((item) =>
        item.members ? (
          <li key={item.key} data-testid="superset-group">
            <InfoCard className="rounded-xl px-4 py-3">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Superset</span>
            <ul className="mt-2 space-y-3 border-l-2 border-primary/40 pl-3" aria-label={`Superset: ${item.members.map((pe) => performedExerciseInfo(pe, exerciseMap)?.name || "Exercise").join(", ")}`}>
              {item.members.map((pe, i) => (
                <li key={pe.id ?? i} data-testid="superset-member" className="relative">
                  <ExerciseCard pe={pe} exerciseMap={exerciseMap} social={social} prs={prs} rowClassName="-mx-2 rounded-lg px-2 py-1" afterRound="after:rounded-lg" />
                </li>
              ))}
            </ul>
            </InfoCard>
          </li>
        ) : (
          <li key={item.key} className="relative">
            {linkedRow(item.pe, social) ? (
              <ExerciseCard pe={item.pe} exerciseMap={exerciseMap} social={social} prs={prs} Row={LinkCard} rowClassName="rounded-xl px-4 py-3" afterRound="after:rounded-xl" />
            ) : (
              <InfoCard className="rounded-xl px-4 py-3">
                <ExerciseCard pe={item.pe} exerciseMap={exerciseMap} social={social} prs={prs} />
              </InfoCard>
            )}
          </li>
        )
      )}
    </ul>
  );
}
