// The one definition of a set's load and how a set reads (mirrors the backend's
// performed_exercise_service load helpers: setLoad here = set_load_lb there, in lb). Every number or display string built from a
// logged set goes through here, so Bodyweight Exercises can change it in one spot.
//
// A row is a performed-exercise shape: { sets?, reps_per_set, weights_per_set, weight_unit,
// body_weight_used?, body_weight_used_unit? } (weights in the row's weight_unit, missing = lb,
// ADR 0002). In-progress sets ([{ reps, weight }]) become a row via rowFromSets. `exercise` may be null.
//
// Bodyweight Exercise (exercise.body_weight_share set): a row with a Body Weight Used (ADR 0003)
// loads share/100 × body weight (converted to the row's unit) + the logged (added) weight and reads
// "10 × BW + 25 lb"; a row without one (legacy / no entry) counts and reads its logged weight.
// A friend's row (social, ADR 0004) never carries Body Weight Used, only `uses_body_weight: true`:
// it reads "10 × BW (+ added)" the same way, but its load/volume can't be known here.
import { convertWeight, formatWeight, formatWeightNumber, normalizeUnit } from './weight';

const toNumber = (v) => (v === null || v === undefined || v === '' ? NaN : Number(v));

/**
 * A row built from in-progress sets [{ reps, weight }] entered in `weightUnit`; `bodyWeight`
 * (a Body Weight Entry { weight, weight_unit }) stands in for the Body Weight Used the server will snapshot.
 */
export function rowFromSets(sets = [], weightUnit = 'lb', bodyWeight = null) {
  const list = sets || [];
  return {
    sets: list.length,
    reps_per_set: list.map((s) => s?.reps),
    weights_per_set: list.map((s) => s?.weight),
    weight_unit: normalizeUnit(weightUnit),
    ...(bodyWeight ? { body_weight_used: bodyWeight.weight, body_weight_used_unit: normalizeUnit(bodyWeight.weight_unit) } : {}),
  };
}

/** A Bodyweight Exercise: a strength exercise with a Body Weight Share. */
export function isBodyweight(exercise) {
  return exercise?.body_weight_share != null && exercise?.category !== 'cardio';
}

/** The share (10..100) when the row counts body weight (Bodyweight Exercise + Body Weight Used), else null. */
function bodyWeightShare(exercise, row) {
  if (!isBodyweight(exercise)) return null;
  const bw = toNumber(row?.body_weight_used);
  return Number.isFinite(bw) && bw > 0 ? Number(exercise.body_weight_share) : null;
}

/** Whether the row's sets read "BW (+ added)": it counts body weight, or is a friend's row flagged as doing so. */
export function readsAsBodyweight(exercise, row) {
  return bodyWeightShare(exercise, row) !== null || (isBodyweight(exercise) && row?.uses_body_weight === true);
}

/** The weight logged for set `i` as entered (row's unit), or null when none/invalid. */
export function loggedWeight(row, i) {
  const w = toNumber((row?.weights_per_set || [])[i]);
  return Number.isFinite(w) ? w : null;
}

/** The load of set `i` in the row's unit: share × Body Weight Used + added, else the logged weight (0 without one). */
function setLoadInRowUnit(exercise, row, i) {
  const added = loggedWeight(row, i) ?? 0;
  const share = bodyWeightShare(exercise, row);
  if (share === null) return added;
  const body = convertWeight(Number(row.body_weight_used), row.body_weight_used_unit, row?.weight_unit);
  return (share / 100) * body + added;
}

/** The load of set `i` in lb. */
export function setLoad(exercise, row, i) {
  const w = setLoadInRowUnit(exercise, row, i);
  return w ? convertWeight(w, row?.weight_unit, 'lb') : 0;
}

/** The set indexes counted for a row: the first `sets` (default: all reps). */
function setCount(row) {
  const reps = row?.reps_per_set || [];
  return row?.sets == null ? reps.length : Math.min(Math.max(0, row.sets), reps.length);
}

/** Σ reps × load over the row's sets, in lb (cardio rows have no sets: 0). */
export function rowVolume(exercise, row) {
  const reps = row?.reps_per_set || [];
  let raw = 0;
  for (let i = 0; i < setCount(row); i++) raw += (Number(reps[i]) || 0) * setLoadInRowUnit(exercise, row, i);
  return raw ? convertWeight(raw, row?.weight_unit, 'lb') : 0;
}

/**
 * The weight part of set `i` shown in `unit`: "135 lb" (or "135" with `label: false`);
 * a bodyweight row: "BW" / "BW + 25 lb"; '' when the set has no weight.
 * `other: true` and a row entered in the other unit: entered weight first, `unit` in parens,
 * always labelled ("100 kg (220.5 lb)", "BW + 10 kg (22 lb)").
 */
export function formatSetWeight(exercise, row, i, unit = 'lb', { label = true, other = false } = {}) {
  const w = loggedWeight(row, i);
  const from = normalizeUnit(row?.weight_unit);
  const both = other && from !== normalizeUnit(unit);
  const fmt = (x) => {
    if (both) return `${formatWeight(x, from)} (${formatWeight(x, unit, from)})`;
    return label ? formatWeight(x, unit, from) : formatWeightNumber(x, unit, from);
  };
  if (readsAsBodyweight(exercise, row)) return w ? `BW + ${fmt(w)}` : 'BW';
  if (w === null) return '';
  return fmt(w);
}

/** Set `i` as "10 × 135 lb" in `unit` (`label: false` → "10 × 135"); bodyweight: "10 × BW + 25 lb". */
export function formatSet(exercise, row, i, unit = 'lb', options = {}) {
  const reps = (row?.reps_per_set || [])[i];
  return `${reps} × ${formatSetWeight(exercise, row, i, unit, options)}`;
}
