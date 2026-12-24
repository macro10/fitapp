// Read-only list of a saved workout's performed exercises (workout view, friend workout page, finish summary).
// One lift card per performed exercise (calmer-screens 02): short lift name (the full one stays the accessible
// name), one sets line ("3 × 8 @ 185 lb") and, when the lift set records in this workout, one trophy line
// ("Heaviest 185 lb · Est. 1RM 234.3 lb"). Superset members sit together under a "Superset" label with a
// bracket, in member order. `chips` = the older card (set chips with PR marks, sets · volume) the finish
// summary keeps beside its own PR section until calmer-screens 03.
// Own cards open the exercise detail page (tappable 03). `social` (a friend's workout, ADR 0004): no exercise-detail links (they'd open the viewer's own
// records) and set weights with their unit. Feed rows (own or a friend's) carry only `uses_body_weight`,
// never Body Weight Used, so rows that read as BW show no per-exercise volume (it would be wrong). A friend's
// Bodyweight Exercise never shows one, nor does any friend's row at 0.
import { Trophy } from "lucide-react";
import PrMark from "./ui/pr-mark";
import { prRowProps } from "./ui/pr-row";
import { LinkCard, LinkRow } from "./ui/link-card";
import { InfoCard } from "./ui/card";
import {
  displayItems,
  exerciseVolume,
  formatSetGroup,
  groupSets,
  orderedPerformedExercises,
  performedExerciseInfo,
} from "../utils/workoutDetail";
import { shortLiftName } from "../utils/shortNames";
import { formatCardioLine, isCardioEntry } from "../utils/cardio";
import { convertWeight, formatVolumeFull, normalizeUnit } from "../utils/weight";
import { formatSetWeight, isBodyweight, readsAsBodyweight } from "../utils/setLoad";
import { useWeightUnit } from "../contexts/PreferencesContext";

const exerciseIdOf = (pe) => (pe?.exercise && typeof pe.exercise === "object" ? pe.exercise.id : pe?.exercise);
// Own rows open the exercise detail page (the whole card); a friend's rows stay plain (ADR 0004).
const linkedRow = (pe, social) => !social && exerciseIdOf(pe) != null;

// The set groups of `pe` holding a record set (PR Mark): `prs` entries with this row's id and a set_index.
function markedGroups(pe, prs) {
  const sets = prs.filter((pr) => pr.performed_exercise_id != null && pr.performed_exercise_id === pe.id && pr.set_index != null);
  return (g) => sets.some((pr) => pr.set_index >= g.index && pr.set_index < g.index + g.count);
}

// The one sets line of a lift card, the unit once: equal sets fold to "3 × 8 @ 185 lb"; one weight with
// different reps lists the reps ("8 · 8 · 7 @ 140 lb"); different weights list each set
// ("10 × 50 · 8 × 55 · 6 × 60 lb"). A bodyweight row keeps its reading ("10 × BW + 25 lb ×2"), and an own
// row entered in the other unit keeps both units per run ("1 × 5 @ 60 kg (132.3 lb) · ...").
// Private for now: calmer-screens 03 switches to the shared helper (utils/setsLine.js).
function setsLine(pe, info, unit, social) {
  const options = { label: true, other: !social };
  const groups = groupSets(pe);
  if (readsAsBodyweight(info, pe)) {
    return groups.map((g) => formatSetGroup(g, unit, normalizeUnit(pe.weight_unit), info, pe, options)).join(" · ");
  }
  const weightOf = (i, opts = options) => formatSetWeight(info, pe, i, unit, opts);
  const at = (i) => (weightOf(i) ? ` @ ${weightOf(i)}` : "");
  const runs = () => groups.map((g) => `${g.count} × ${g.reps}${at(g.index)}`).join(" · ");
  if (groups.length <= 1) return runs();
  const sets = groups.flatMap((g) => Array.from({ length: g.count }, (_, k) => ({ reps: g.reps, index: g.index + k })));
  if (groups.every((g) => g.weight === groups[0].weight)) return `${sets.map((s) => s.reps).join(" · ")}${at(0)}`;
  if (!social && normalizeUnit(pe.weight_unit) !== normalizeUnit(unit)) return runs();
  const number = (i) => weightOf(i, { label: false }) || "0";
  const labelled = formatSetWeight(info, { ...pe, weights_per_set: [0] }, 0, unit, options);
  return `${sets.map((s) => `${s.reps} × ${number(s.index)}`).join(" · ")}${labelled.slice(1)}`;
}

// The records `pe` set in this workout, as the trophy line's text. A record sits on the row it names
// (`performed_exercise_id`), else on the workout's first row of its exercise, so a lift logged twice
// never shows one record twice. A value the viewer may not see (a friend's bodyweight Est. 1RM) shows its label only.
function recordsLine(pe, prs, rows, unit) {
  const exerciseId = exerciseIdOf(pe);
  const sameExercise = (row) => String(exerciseIdOf(row)) === String(exerciseId);
  const mine = prs.filter((pr) => {
    if (String(pr.exerciseId ?? pr.exercise_id) !== String(exerciseId)) return false;
    const named = pr.performed_exercise_id != null && rows.some((row) => row.id === pr.performed_exercise_id && sameExercise(row));
    return named ? pr.performed_exercise_id === pe.id : rows.find(sameExercise) === pe;
  });
  return mine
    .map((pr) => prRowProps(pr, unit))
    .map(({ label, value }) => (value ? `${label} ${value}` : label))
    .join(" · ");
}

function LiftCard({ Row = LinkRow, pe, exerciseMap, social, prs, rows, among, rowClassName, afterRound }) {
  const unit = useWeightUnit();
  const info = performedExerciseInfo(pe, exerciseMap);
  const name = info?.name || "Exercise";
  const short = shortLiftName(info || name, { among }) || name;
  const records = recordsLine(pe, prs, rows, unit);
  const lines = (
    <>
      {isCardioEntry(pe) ? (
        <p className="mt-1 text-sm text-muted-foreground tabular-nums" data-testid="cardio-line">{formatCardioLine(pe)}</p>
      ) : (
        <p className="mt-1 break-words text-sm text-muted-foreground tabular-nums" data-testid="sets-line">{setsLine(pe, info, unit, social)}</p>
      )}
      {records && (
        <p className="mt-1.5 flex items-start gap-1.5 text-sm font-medium text-pr" data-testid="records-line">
          <Trophy className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words"><span className="sr-only">Personal records: </span>{records}</span>
        </p>
      )}
    </>
  );
  if (linkedRow(pe, social)) {
    return (
      <Row to={`/exercises/${exerciseIdOf(pe)}`} title={short} aria-label={short === name ? undefined : name} className={rowClassName} afterRound={afterRound}>
        {lines}
      </Row>
    );
  }
  return (
    <>
      {short === name ? (
        <span className="block min-w-0 break-words font-semibold">{name}</span>
      ) : (
        <span className="block min-w-0 break-words font-semibold">
          <span aria-hidden="true">{short}</span>
          <span className="sr-only">{name}</span>
        </span>
      )}
      {lines}
    </>
  );
}

function ChipsCard({ Row = LinkRow, pe, exerciseMap, social, prs, rowClassName, afterRound }) {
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

export default function PerformedExerciseList({ workout, exerciseMap, className = "", social = false, prs = [], chips = false }) {
  const ExerciseCard = chips ? ChipsCard : LiftCard;
  const rows = orderedPerformedExercises(workout);
  // the lifts shown together: a short name another one would also show keeps its equipment word
  const among = rows.map((pe) => performedExerciseInfo(pe, exerciseMap)).filter(Boolean);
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
                  <ExerciseCard pe={pe} exerciseMap={exerciseMap} social={social} prs={prs} rows={rows} among={among} rowClassName="-mx-2 rounded-lg px-2 py-1" afterRound="after:rounded-lg" />
                </li>
              ))}
            </ul>
            </InfoCard>
          </li>
        ) : (
          <li key={item.key} className="relative">
            {linkedRow(item.pe, social) ? (
              <ExerciseCard pe={item.pe} exerciseMap={exerciseMap} social={social} prs={prs} rows={rows} among={among} Row={LinkCard} rowClassName="rounded-xl px-4 py-3" afterRound="after:rounded-xl" />
            ) : (
              <InfoCard className="rounded-xl px-4 py-3">
                <ExerciseCard pe={item.pe} exerciseMap={exerciseMap} social={social} prs={prs} rows={rows} among={among} />
              </InfoCard>
            )}
          </li>
        )
      )}
    </ul>
  );
}
