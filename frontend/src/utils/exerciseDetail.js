// Pure helpers for the exercise detail page (/exercises/:id).
import { groupSets } from './workoutDetail';
import { defaultStep } from './setEntry';
import { formatDistance, formatDuration } from './cardio';
import { convertWeight, formatWeight, normalizeUnit, snapToStep } from './weight';
import { formatSetWeight, loggedWeight } from './setLoad';

export const PERCENTS = [100, 95, 90, 85, 80, 75, 70, 65, 60, 55, 50];

/** The plate step the % table rounds to: the unit's default wheel step (5 lb / 2.5 kg). */
export const plateStep = (unit = 'lb') => defaultStep(normalizeUnit(unit));

/**
 * % table of an estimated 1RM given in lb: [{ percent, weight }] from 100% down to 50% in 5% steps,
 * each weight converted to `unit` and rounded to its plate step. [] when the 1RM isn't a positive number.
 */
export function percentTable(e1rmLb, unit = 'lb') {
  const value = convertWeight(e1rmLb, 'lb', unit);
  if (!Number.isFinite(value) || value <= 0) return [];
  const step = plateStep(unit);
  return PERCENTS.map((percent) => ({ percent, weight: snapToStep((value * percent) / 100, step) }));
}

/**
 * A strength session as "3 × 8 @ 135 lb, 1 × 6 @ 145 lb" (sets × reps @ weight; consecutive equal
 * sets grouped; weight 0 → just "3 × 10"), in `unit`.
 */
export function formatSessionSets(session, unit = 'lb', exercise = null) {
  return groupSets(session)
    .map(({ reps, count, index }) => {
      const shown = formatSetWeight(exercise, session, index, unit);
      // weight 0 reads "3 × 10" (a bodyweight row still reads "@ BW")
      const w = shown && (loggedWeight(session, index) || shown.startsWith('BW')) ? ` @ ${shown}` : '';
      return `${count} × ${reps}${w}`;
    })
    .join(', ');
}

export const PR_LABEL = { heaviest: 'Heaviest', e1rm: 'Est. 1RM', distance: 'Longest distance', pace: 'Fastest pace' };

/**
 * A PR event's value `v` (its value or previous_best) as text: distance "3.1 mi", pace "9:40/mi",
 * weights (sent in lb) converted to `unit` ("185 lb").
 */
export function formatPrValue(pr, v, unit = 'lb') {
  if (pr?.kind === 'distance') return `${formatDistance(v)} ${pr.unit}`;
  if (pr?.kind === 'pace') return `${formatDuration(v)}/${pr.unit}`;
  return formatWeight(v, unit, pr?.unit || 'lb');
}
