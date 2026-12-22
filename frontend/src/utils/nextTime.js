// The "Next time" target of the exercise detail page: progress through the Rep Range (6-12) on the last
// session's top set; reaching the top of the range means more weight and back to the bottom. Pure: no stored target.
import { isCardioEntry } from './cardio';
import { sessionSets } from './exerciseHistory';
import { defaultStep, maxWeight } from './setEntry';
import { isBodyweight } from './setLoad';
import { convertWeight, formatWeight, normalizeUnit } from './weight';

export const REP_RANGE = { min: 6, max: 12 };
const WEIGHT_UP = 1.05;

/** `weight` + 5%, rounded up to `step`, and at least one step more. */
function moreWeight(weight, step) {
  const raised = Math.ceil((weight * WEIGHT_UP) / step - 1e-9) * step;
  return Math.max(raised, weight + step);
}

/**
 * The last session out of `sessions` (history endpoint, newest first): every row of the newest workout, in the order
 * they were logged (an exercise can be in one workout more than once).
 */
export function lastSession(sessions) {
  const rows = (sessions || []).filter((s) => !isCardioEntry(s));
  return rows.filter((s) => s.workout_id === rows[0].workout_id).reverse();
}

/**
 * The target after the last session (`rows`: its history rows, or one row), or null when it has no countable set
 * (a set with reps). Everything stays in the Weight Unit the top set was entered in, with that unit's step: a
 * converted weight would not be one the user lifted.
 * Top set = heaviest weight across the rows, then most reps. Under 12 reps: one more rep at that weight. 12 or more:
 * 5% more weight (rounded up to 5 lb / 2.5 kg, at least one step, at most the wheel's max) for 6 reps; already at the
 * max: one more rep. A set without weight only ever adds a rep.
 * Bodyweight Exercise: the weight is the added weight ("BW" without one).
 * Returns { kind: 'rep'|'weight', reps, weight (0 = none), unit, bodyweight, last: { reps, weight } }.
 */
export function nextTime(rows, exercise = null) {
  const sets = [rows].flat().filter(Boolean).flatMap((row) => {
    const unit = normalizeUnit(row.weight_unit);
    return sessionSets(row)
      .filter((s) => s.reps >= 1)
      .map((s) => ({ reps: s.reps, weight: s.weight > 0 ? s.weight : 0, unit }));
  });
  if (sets.length === 0) return null;
  const lb = (s) => convertWeight(s.weight, s.unit, 'lb');
  const { unit, ...last } = sets.reduce((top, s) => (lb(s) > lb(top) || (lb(s) === lb(top) && s.reps > top.reps) ? s : top));
  const base = { unit, bodyweight: isBodyweight(exercise), last };
  const more = Math.min(moreWeight(last.weight, defaultStep(unit)), maxWeight(unit));
  if (last.weight === 0 || last.reps < REP_RANGE.max || more <= last.weight) {
    return { ...base, kind: 'rep', reps: last.reps + 1, weight: last.weight };
  }
  return { ...base, kind: 'weight', reps: REP_RANGE.min, weight: more };
}

/** "Try 9 × 140 lb" / "Try 11 × BW" / "Try 6 × BW + 30 lb" / "Try 21 reps" (no weight to show). */
export function nextTimeTarget(target) {
  const weight = target.weight > 0 ? formatWeight(target.weight, target.unit) : '';
  if (target.bodyweight) return `Try ${target.reps} × ${weight ? `BW + ${weight}` : 'BW'}`;
  return weight ? `Try ${target.reps} × ${weight}` : `Try ${target.reps} reps`;
}

/** Where the last top set sits in the Rep Range: "8 of 6-12 reps · add weight at 12". */
export function nextTimeNote(target) {
  const range = `${REP_RANGE.min}-${REP_RANGE.max}`;
  if (target.kind === 'weight') return `Top of the range: more weight, back to ${REP_RANGE.min}`;
  if (target.last.weight === 0 || target.last.reps >= REP_RANGE.max) return 'One more rep than last time';
  if (target.last.reps < REP_RANGE.min) return `Under ${range} reps · one more rep`;
  return `${target.last.reps} of ${range} reps · add weight at ${REP_RANGE.max}`;
}
