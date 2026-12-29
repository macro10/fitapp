// Strength Goal display and form helpers. A goal and a best set read weight first ("225 lb × 5").
import { formatShortDate, parseDay } from './formatDate';
import { convertWeight, formatWeight, normalizeUnit } from './weight';
import { shortLiftName } from './shortNames';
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
  falling: 'Easing',
  unknown: 'Not enough yet to tell',
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthName = (date) => MONTHS[Number(date.slice(5, 7)) - 1]; // 'YYYY-MM' or 'YYYY-MM-DD', as written

/**
 * A goal's outlook in a few calm words. With a deadline that can be judged: "On track for February" or
 * "A bit behind for February" (the deadline's month). Otherwise the Lift Trend, and without a deadline the projected
 * month after it: "Rising · around February". '' when the Lift Trend is not known yet.
 */
export function goalOutlook(goal) {
  if (goal.deadline && goal.deadline_outlook) {
    return `${goal.deadline_outlook === 'ahead' ? 'On track' : 'A bit behind'} for ${monthName(goal.deadline)}`;
  }
  const trend = goal.trend === 'unknown' ? '' : (TREND_LABELS[goal.trend] ?? '');
  if (!trend || goal.deadline || !goal.projected_month) return trend;
  return `${trend} · around ${monthName(goal.projected_month)}`;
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

// Cards leave the unit out ("225 × 5"): the accessible name carries it.
const withoutUnit = (text, unit) => text.split(` ${normalizeUnit(unit)}`).join('');

/** A deadline on a card: "Feb 20"; with the year only when it is not the coming one. `today`: 'YYYY-MM-DD'. */
export function formatDeadlineShort(deadline, today) {
  const day = parseDay(deadline);
  const from = parseDay(today);
  const yearsOn = (n) => new Date(from.getFullYear() + n, from.getMonth(), from.getDate());
  const near = day > yearsOn(-1) && day < yearsOn(1); // the year only when over 12 months away, either way
  return formatShortDate(deadline, near ? day : new Date(day.getFullYear() - 1, 0, 1));
}

/**
 * A goal's words on the Strength goals card: short lift name (`among`: the goals shown together) and target
 * ("225 lb × 5"), then under the bar the `outlook` (see goalOutlook; `strong` = good news, shown in green) and
 * the best set as `now` ("now 195 × 8"). `label` says it all in full.
 */
export function goalCardWords(goal, unit, today, among = []) {
  const best = formatBest(goal.best, goal.exercise, unit);
  const outlook = goalOutlook(goal);
  const target = formatGoalTarget(goal, unit);
  return {
    name: shortLiftName(goal.exercise, { among }),
    target,
    now: best ? withoutUnit(`now ${best}`, unit) : 'No best yet',
    outlook,
    strong: outlook.startsWith('On track') || outlook.startsWith(TREND_LABELS.rising),
    label: [
      `${goal.exercise.name}, goal ${target}${goal.deadline ? ` by ${formatShortDate(goal.deadline)}` : ''}`,
      best ? `Now ${best}` : 'No best yet',
      outlook || TREND_LABELS[goal.trend],
    ].filter(Boolean).join('. '),
  };
}

/** The Strength goal sheet's verdict: the outlook words; without them the Lift Trend word, or "No trend yet". */
export function goalVerdict(goal) {
  const trend = goal.trend === 'unknown' ? '' : TREND_LABELS[goal.trend];
  return goalOutlook(goal) || trend || 'No trend yet';
}

/** Under the verdict: "Now 195 lb × 8. The goal is 225 lb × 5." (bodyweight: "Now BW + 25 lb × 5. The goal is +45 lb × 5."). */
export function goalSubline(goal, unit = 'lb') {
  const best = formatBest(goal.best, goal.exercise, unit);
  return `${best ? `Now ${best}` : 'No best yet'}. The goal is ${formatGoalTarget(goal, unit)}.`;
}

/**
 * ui/goal-chart.jsx props: the goal's points (Est. 1RM, in `unit`) by Workout Day, the goal line at the target's
 * Est. 1RM with its name, and a projection to the end of the projected month when there is one still ahead of the
 * latest point and the line is under the goal. `label` is the picture in a sentence. null without points.
 */
export function goalChart(goal, unit = 'lb') {
  const points = (goal.points || []).filter((p) => p.value != null)
    .map((p) => ({ x: p.workout_day, value: convertWeight(p.value, 'lb', unit) }));
  if (!points.length || goal.target_e1rm == null) return null;
  const target = formatGoalTarget(goal, unit);
  const value = convertWeight(goal.target_e1rm, 'lb', unit);
  const first = points[0];
  const last = points[points.length - 1];
  const end = goal.projected_month ? `${goal.projected_month.slice(0, 7)}-28` : null;
  const projection = end && end > last.x && last.value < value ? { x: end, label: monthName(end).slice(0, 3) } : null;
  const best = formatBest(goal.best, goal.exercise, unit);
  const at = (p) => `${formatWeight(p.value, unit)} on ${formatShortDate(p.x)}`;
  const label = `${[
    points.length > 1 ? `Est. 1RM from ${at(first)} to ${at(last)}` : `Est. 1RM ${at(first)}`,
    `The goal line is at ${formatWeight(value, unit)} (${target})`,
    projection && `At this pace it meets the goal line in ${monthName(end)}`,
  ].filter(Boolean).join('. ')}.`;
  return {
    points, projection, label, caption: `Est. 1RM, ${unit}`, formatValue: (v) => formatWeight(v, unit),
    goal: { value, label: `goal ${withoutUnit(target, unit)}` },
    nowLabel: best ? withoutUnit(best, unit) : '',
    firstLabel: formatShortDate(first.x), lastLabel: formatShortDate(last.x),
  };
}
