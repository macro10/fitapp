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

/** "9 × 140 lb" / "11 × BW" / "6 × BW + 30 lb" / "21 reps" (no weight to show). */
export function nextTimeTarget(target) {
  const weight = target.weight > 0 ? formatWeight(target.weight, target.unit) : '';
  if (target.bodyweight) return `${target.reps} × ${weight ? `BW + ${weight}` : 'BW'}`;
  return weight ? `${target.reps} × ${weight}` : `${target.reps} reps`;
}

/** Where the last top set sits in the Rep Range: "8 of 6-12 reps · add weight at 12". The accessible name of the bar. */
export function nextTimeNote(target) {
  const range = `${REP_RANGE.min}-${REP_RANGE.max}`;
  if (target.kind === 'weight') return `Top of the range: more weight, back to ${REP_RANGE.min}`;
  if (target.last.weight === 0 || target.last.reps >= REP_RANGE.max) return 'One more rep than last time';
  if (target.last.reps < REP_RANGE.min) return `Under ${range} reps · one more rep`;
  return `${target.last.reps} of ${range} reps · add weight at ${REP_RANGE.max}`;
}

/**
 * The Rep Range bar: one step per rep count 6..12, each 'filled' (reached by the last top set), 'target' (the next
 * rep count at the same weight) or 'empty'. At the top of the range every step is filled and none is the target:
 * the target starts a new bar at more weight. `end` is the right end label: "12 reps" where no weight can follow
 * (no weight, or already the wheel's max).
 */
export function repBar(target) {
  const steps = [];
  for (let reps = REP_RANGE.min; reps <= REP_RANGE.max; reps += 1) {
    const state = reps <= target.last.reps ? 'filled' : target.kind === 'rep' && reps === target.reps ? 'target' : 'empty';
    steps.push({ reps, state });
  }
  const noMoreWeight = target.last.weight === 0 || target.last.weight >= maxWeight(target.unit);
  return {
    steps,
    start: `${REP_RANGE.min} reps`,
    end: noMoreWeight ? `${REP_RANGE.max} reps` : `${REP_RANGE.max}, then more weight`,
    label: nextTimeNote(target),
  };
}

/**
 * The last session's sets (`rows`: its history rows) as pills beside the target: { weight, pills: [{ reps, weight }] }.
 * A pill is its reps; the weight shows only where it differs from the target's. When every set was done at one
 * weight that differs (top of the range: the target is heavier), it is given once as `weight` instead of on each pill.
 */
export function lastSets(rows, target) {
  const sets = [rows].flat().filter(Boolean).flatMap((row) => {
    const unit = normalizeUnit(row.weight_unit);
    return sessionSets(row).filter((s) => s.reps >= 1).map((s) => ({ reps: s.reps, weight: s.weight > 0 ? s.weight : 0, unit }));
  });
  const text = (s) => {
    if (s.weight === target.weight && (s.weight === 0 || s.unit === target.unit)) return null;
    const weight = s.weight > 0 ? formatWeight(s.weight, s.unit) : '';
    if (target.bodyweight) return weight ? `BW + ${weight}` : 'BW';
    return weight || null;
  };
  const weights = sets.map(text);
  const shared = weights.length > 0 && weights.every((w) => w === weights[0]) ? weights[0] : null;
  return { weight: shared, pills: sets.map((s, i) => ({ reps: s.reps, weight: shared ? null : weights[i] })) };
}
