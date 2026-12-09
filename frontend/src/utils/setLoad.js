// The one definition of a set's load and how a set reads (mirrors the backend's
// performed_exercise_service load helpers: setLoad here = set_load_lb there, in lb). Every number or display string built from a
// logged set goes through here, so Bodyweight Exercises can change it in one spot.
//
// A row is a performed-exercise shape: { sets?, reps_per_set, weights_per_set, weight_unit }
// (weights in the row's weight_unit, missing = lb, ADR 0002). In-progress sets
// ([{ reps, weight }]) become a row via rowFromSets. `exercise` may be null.
import { convertWeight, formatWeight, formatWeightNumber, normalizeUnit } from './weight';

const toNumber = (v) => (v === null || v === undefined || v === '' ? NaN : Number(v));

/** A row built from in-progress sets [{ reps, weight }] entered in `weightUnit`. */
export function rowFromSets(sets = [], weightUnit = 'lb') {
  const list = sets || [];
  return {
    sets: list.length,
    reps_per_set: list.map((s) => s?.reps),
    weights_per_set: list.map((s) => s?.weight),
    weight_unit: normalizeUnit(weightUnit),
  };
}

/** The weight logged for set `i` as entered (row's unit), or null when none/invalid. */
export function loggedWeight(row, i) {
  const w = toNumber((row?.weights_per_set || [])[i]);
  return Number.isFinite(w) ? w : null;
}

/** The load of set `i` in the row's unit (today: the logged weight); 0 without one. */
function setLoadInRowUnit(exercise, row, i) {
  return loggedWeight(row, i) ?? 0;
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
 * '' when the set has no weight.
 */
export function formatSetWeight(exercise, row, i, unit = 'lb', { label = true } = {}) {
  const w = loggedWeight(row, i);
  if (w === null) return '';
  const from = normalizeUnit(row?.weight_unit);
  return label ? formatWeight(w, unit, from) : formatWeightNumber(w, unit, from);
}

/** Set `i` as "10 × 135 lb" in `unit` (`label: false` → "10 × 135"). */
export function formatSet(exercise, row, i, unit = 'lb', options = {}) {
  const reps = (row?.reps_per_set || [])[i];
  return `${reps} × ${formatSetWeight(exercise, row, i, unit, options)}`;
}
