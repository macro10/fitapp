// Read-only list of a saved workout's performed exercises (workout view, friend workout page, finish summary).
// One lift card per performed exercise (calmer-screens 02): short lift name (the full one stays the accessible
// name), one sets line ("3 × 8 @ 185 lb") and, when the lift set records in this workout, one trophy line
// ("Heaviest 185 lb · Est. 1RM 234.3 lb"). Superset members sit together under a "Superset" label with a
// bracket, in member order.
// `lifts` (the own workout view, session-glance 03): ONE card for the whole list, a row per performed exercise;
// a strength row carries its trend line and one chip from the Session Glance (`lifts.glance`, may be missing
// while it loads) instead of the trophy line. Without `lifts` everything is as before.
// Own cards open the exercise detail page (tappable 03). `social` (a friend's workout, ADR 0004): no exercise-detail links (they'd open the viewer's own
// records) and set weights with their unit. Feed rows (own or a friend's) carry only `uses_body_weight`,
// never Body Weight Used, so rows that read as BW show no per-exercise volume (it would be wrong). A friend's
// Bodyweight Exercise never shows one, nor does any friend's row at 0.
import { Trophy } from "lucide-react";
import { prRowProps } from "./ui/pr-row";
import { LinkCard, LinkRow } from "./ui/link-card";
import { InfoCard } from "./ui/card";
import {
  displayItems,
  formatSetGroup,
  groupSets,
  orderedPerformedExercises,
  performedExerciseInfo,
} from "../utils/workoutDetail";
import { shortLiftName } from "../utils/shortNames";
import { formatCardioLine, isCardioEntry } from "../utils/cardio";
import { normalizeUnit } from "../utils/weight";
import { formatSetWeight, readsAsBodyweight } from "../utils/setLoad";
import { useWeightUnit } from "../contexts/PreferencesContext";
import { liftOf, liftRowLabel } from "../utils/sessionGlance";
import LiftTrend from "./workoutDetail/LiftTrend";

const exerciseIdOf = (pe) => (pe?.exercise && typeof pe.exercise === "object" ? pe.exercise.id : pe?.exercise);
// Own rows open the exercise detail page (the whole card); a friend's rows stay plain (ADR 0004).
const linkedRow = (pe, social) => !social && exerciseIdOf(pe) != null;

// The one sets line of a lift card, the unit once: equal sets fold to "3 × 8 @ 185 lb"; one weight with
// different reps lists the reps ("8 · 8 · 7 @ 140 lb"); different weights list each set
// ("10 × 50 · 8 × 55 · 6 × 60 lb"). A bodyweight row keeps its reading ("10 × BW + 25 lb ×2"), and an own
// row entered in the other unit keeps both units per run ("1 × 5 @ 60 kg (132.3 lb) · ...").
// Not utils/setsLine.js (session rows): that one groups different weights as "8 · 8 @ 195 · 6 @ 185" and takes
// ready-made weight texts; this line lists each set and knows both units and Body Weight Used.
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

// At 320 px with 200% text a lift name or a record word is wider than its line and would break inside the word:
// like the page titles, their size stops growing with the text size where the width runs out.
const NAME_SIZE = "text-[length:min(1rem,6vw)]";
const RECORDS_SIZE = "text-[length:min(0.875rem,5.25vw)]";

function LiftCard({ Row = LinkRow, pe, exerciseMap, social, prs, rows, among, rowClassName, afterRound, lifts }) {
  const unit = useWeightUnit();
  const info = performedExerciseInfo(pe, exerciseMap);
  const name = info?.name || "Exercise";
  const short = shortLiftName(info || name, { among }) || name;
  const records = lifts ? "" : recordsLine(pe, prs, rows, unit);
  const lift = lifts ? liftOf(lifts.glance, pe) : null;
  const trailing = lifts && !isCardioEntry(pe) ? <LiftTrend lift={lift} unit={unit} /> : undefined;
  const plainLabel = short === name ? undefined : name;
  const lines = (
    <>
      {isCardioEntry(pe) ? (
        <p className="mt-1 text-sm text-muted-foreground tabular-nums" data-testid="cardio-line">{formatCardioLine(pe)}</p>
      ) : (
        <p className="mt-1 break-words text-sm text-muted-foreground tabular-nums" data-testid="sets-line">{setsLine(pe, info, unit, social)}</p>
      )}
      {records && (
        <p className={`mt-1.5 flex items-start gap-1.5 ${RECORDS_SIZE} font-medium leading-[1.45] text-pr`} data-testid="records-line">
          <Trophy className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words"><span className="sr-only">Personal records: </span>{records}</span>
        </p>
      )}
    </>
  );
  if (linkedRow(pe, social)) {
    return (
      <Row to={`/exercises/${exerciseIdOf(pe)}`} title={short} aria-label={lift ? liftRowLabel(name, lift.change, unit) : plainLabel} className={rowClassName} linkClassName={NAME_SIZE} afterRound={afterRound} trailing={trailing}>
        {lines}
      </Row>
    );
  }
  const plain = (
    <>
      {short === name ? (
        <span className={`block min-w-0 break-words ${NAME_SIZE} font-semibold`}>{name}</span>
      ) : (
        <span className={`block min-w-0 break-words ${NAME_SIZE} font-semibold`}>
          <span aria-hidden="true">{short}</span>
          <span className="sr-only">{name}</span>
        </span>
      )}
      {lines}
    </>
  );
  if (!trailing) return plain;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div className="min-w-[min(6.5rem,100%)] flex-1">{plain}</div>
      {trailing}
    </div>
  );
}

// The own workout view's list: one card, rows divided by a line; a superset keeps its label and bracket inside it.
function LiftRows({ workout, exerciseMap, className, lifts, among }) {
  const card = (pe, props) => <LiftCard pe={pe} exerciseMap={exerciseMap} social={false} among={among} lifts={lifts} {...props} />;
  return (
    <ul className={`divide-y overflow-hidden rounded-xl border bg-card text-card-foreground shadow-card ${className}`} aria-label="Exercises" data-testid="lift-list">
      {displayItems(workout).map((item) =>
        item.members ? (
          <li key={item.key} data-testid="superset-group" className="px-4 py-3">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Superset</span>
            <ul className="mt-2 space-y-3 border-l-2 border-primary/40 pl-3" aria-label={`Superset: ${item.members.map((pe) => performedExerciseInfo(pe, exerciseMap)?.name || "Exercise").join(", ")}`}>
              {item.members.map((pe, i) => (
                <li key={pe.id ?? i} data-testid="superset-member" className="relative">
                  {card(pe, { rowClassName: "-mx-2 rounded-lg px-2 py-1", afterRound: "after:rounded-lg" })}
                </li>
              ))}
            </ul>
          </li>
        ) : (
          <li key={item.key} className={linkedRow(item.pe, false) ? "relative" : "px-4 py-[13px]"}>
            {card(item.pe, { rowClassName: "py-[13px]" })}
          </li>
        )
      )}
    </ul>
  );
}

export default function PerformedExerciseList({ workout, exerciseMap, className = "", social = false, prs = [], lifts }) {
  const rows = orderedPerformedExercises(workout);
  // the lifts shown together: a short name another one would also show keeps its equipment word
  const among = rows.map((pe) => performedExerciseInfo(pe, exerciseMap)).filter(Boolean);
  if (lifts && !social) return <LiftRows workout={workout} exerciseMap={exerciseMap} className={className} lifts={lifts} among={among} />;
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
                  <LiftCard pe={pe} exerciseMap={exerciseMap} social={social} prs={prs} rows={rows} among={among} rowClassName="-mx-2 rounded-lg px-2 py-1" afterRound="after:rounded-lg" />
                </li>
              ))}
            </ul>
            </InfoCard>
          </li>
        ) : (
          <li key={item.key} className="relative">
            {linkedRow(item.pe, social) ? (
              <LiftCard pe={item.pe} exerciseMap={exerciseMap} social={social} prs={prs} rows={rows} among={among} Row={LinkCard} rowClassName="rounded-xl px-4 py-3" afterRound="after:rounded-xl" />
            ) : (
              <InfoCard className="rounded-xl px-4 py-3">
                <LiftCard pe={item.pe} exerciseMap={exerciseMap} social={social} prs={prs} rows={rows} among={among} />
              </InfoCard>
            )}
          </li>
        )
      )}
    </ul>
  );
}
