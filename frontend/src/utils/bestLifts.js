// Words of the "Best lifts" card on Progress: one line per lift, the unit once in the header.
import { formatDistance, formatPace } from './cardio';
import { shortLiftName } from './shortNames';
import { formatWeightNumber } from './weight';
import { relativeDay } from './workoutWeeks';

export const NEW_THIS_WEEK = 'New this week';

/** The header's legend for the values below it: "lb × reps". */
export const valueLegend = (unit) => `${unit} × reps`;

/** A row of the card (or just a name) as shortLiftName takes it. */
const asLift = (row) => (typeof row === 'string' ? row : { name: row.exercise_name, is_custom: row.is_custom });

/** A row's value without its unit: "285 × 5", added weight "+35 × 5", most reps "22 reps", cardio "3.5 mi". */
export function bestValue({ kind, set, entry }, unit) {
  if (entry) return `${formatDistance(entry.distance)} ${entry.distance_unit}`;
  if (kind === 'reps') return `${set.reps} ${set.reps === 1 ? 'rep' : 'reps'}`;
  return `${kind === 'added' ? '+' : ''}${formatWeightNumber(set.weight, unit, set.weight_unit)} × ${set.reps}`;
}

/**
 * A row's words: { name (short; a custom exercise as typed; `among` = every row of the card, so two never share
 * one), fullName (only when it differs: for the accessible name), day, value, pace (cardio: read out, not shown) }.
 */
export function bestRowWords(best, unit, among = []) {
  const name = shortLiftName(asLift(best), { among: among.map(asLift) });
  const { entry } = best;
  return {
    name,
    fullName: name === best.exercise_name ? null : best.exercise_name,
    day: relativeDay(best.workout_day),
    value: bestValue(best, unit),
    pace: entry ? formatPace(entry.duration_sec, entry.distance, entry.distance_unit) : null,
  };
}
