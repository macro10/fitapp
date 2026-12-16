// Strength Goal display and form helpers. A goal and a best set read weight first ("225 lb × 5").
import { formatMonth } from './formatDate';
import { convertWeight, formatWeight, normalizeUnit } from './weight';
import { defaultStep, defaultWeight, maxWeight, snapWeight } from './setEntry';
import { formatSetWeight, isBodyweight, setLoad } from './setLoad';

export const MAX_GOALS = 3;
export const MAX_GOAL_REPS = 12;
const DEFAULT_REPS = 5;

/** The goal's target in `unit`: "225 lb × 5"; added weight "+45 lb × 5"; bodyweight alone "BW × 10". */
export function formatGoalTarget(goal, unit = 'lb') {
  const weight = formatWeight(goal.weight, unit, goal.weight_unit);
  if (!isBodyweight(goal.exercise)) return `${weight} × ${goal.reps}`;
  return `${Number(goal.weight) ? `+${weight}` : 'BW'} × ${goal.reps}`;
}

/** Lift Trend as worded in the app (neutral: stalled is "Steady"). */
export const TREND_LABELS = {
  rising: 'Rising',
  stalled: 'Steady',
  falling: 'Below your best',
  unknown: 'Not enough yet to tell',
};

/** When the target may be reached: against the deadline if there is one, else the month; '' when unknown. */
export function formatOutlook(goal) {
  if (goal.deadline_outlook) return goal.deadline_outlook === 'ahead' ? 'On pace for your date' : 'Likely after your date';
  return goal.projected_month ? `Around ${formatMonth(goal.projected_month)}` : '';
}

const rowOf = (set) => ({ ...set, reps_per_set: [set.reps], weights_per_set: [set.weight] });

/** The best set (a best_e1rm) in `unit`: "205 lb × 5" | "BW + 25 lb × 5" (no body weight: "+25 lb × 5"); '' without one. */
export function formatBest(best, exercise, unit = 'lb') {
  if (!best?.set) return '';
  const addedOnly = isBodyweight(exercise) && best.set.body_weight_used == null;
  return `${addedOnly ? '+' : ''}${formatSetWeight(exercise, rowOf(best.set), 0, unit)} × ${best.set.reps}`;
}

/**
 * Form start values: one step above `lifted` (the heaviest weight already lifted for those reps, so the
 * target is never refused as already lifted), or the app's usual starting weight without one.
 */
export function suggestTarget(lifted, exercise, unit = 'lb') {
  const bodyweight = isBodyweight(exercise);
  if (!lifted || (!bodyweight && !Number(lifted.weight))) {
    return { weight: bodyweight ? 0 : defaultWeight(unit), reps: DEFAULT_REPS };
  }
  const step = defaultStep(unit);
  const weight = snapWeight(convertWeight(lifted.weight, lifted.weight_unit, unit), step, unit);
  return { weight: Math.min(weight + step, maxWeight(unit)), reps: lifted.reps };
}

/** Epley, as the backend's estimated_1rm. */
const estimated1rm = (load, reps) => (reps === 1 ? load : load * (1 + reps / 30));

/**
 * How the target compares with the best by Estimated 1RM: "10% stronger than your best" or
 * "You can likely do this already". null when they can't be compared (no best, or a Bodyweight
 * Exercise's best without a body weight).
 */
export function compareWithBest({ weight, unit, reps }, best, exercise) {
  if (!best?.set || !(reps >= 1)) return null;
  if (isBodyweight(exercise) && best.set.body_weight_used == null) return null;
  const target = setLoad(exercise, {
    weights_per_set: [weight],
    weight_unit: normalizeUnit(unit),
    body_weight_used: best.set.body_weight_used,
    body_weight_used_unit: best.set.body_weight_used_unit,
  }, 0);
  const gain = (estimated1rm(target, reps) / best.value - 1) * 100;
  if (gain < 0.05) return 'You can likely do this already';
  return `${Math.max(1, Math.round(gain))}% stronger than your best`;
}
