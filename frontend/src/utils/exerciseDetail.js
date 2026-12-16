// Pure helpers for the exercise detail page (/exercises/:id).
import { groupSets } from './workoutDetail';
import { defaultStep } from './setEntry';
import { formatDistance, formatDuration } from './cardio';
import { convertWeight, formatWeight, normalizeUnit, roundWeight, snapToStep } from './weight';
import { formatSet, formatSetWeight, isBodyweight, loggedWeight, setLoad } from './setLoad';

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

/**
 * The best est. 1RM set (records `best_e1rm.set`) in `unit`: "9 × 190 lb"; a bodyweight set with a
 * Body Weight Used also gives its load: "10 × BW + 25 lb (load 186 lb)". The share comes from the set
 * (falls back to the exercise's).
 */
export function formatBestSet(set, exercise = null, unit = 'lb') {
  if (!set) return '';
  const share = set.body_weight_share ?? exercise?.body_weight_share ?? null;
  const ex = { ...(exercise || {}), category: 'strength', body_weight_share: share };
  const row = {
    reps_per_set: [set.reps],
    weights_per_set: [set.weight],
    weight_unit: set.weight_unit,
    body_weight_used: set.body_weight_used,
    body_weight_used_unit: set.body_weight_used_unit,
  };
  const text = formatSet(ex, row, 0, unit);
  if (!isBodyweight(ex) || set.body_weight_used == null) return text;
  return `${text} (load ${formatWeight(setLoad(ex, row, 0), unit, 'lb')})`;
}

export const PR_LABEL = {
  reps: 'Most reps',
  heaviest: 'Heaviest',
  added: 'Heaviest added',
  e1rm: 'Est. 1RM',
  distance: 'Longest distance',
  pace: 'Fastest pace',
};

/**
 * A PR event's value `v` (its value or previous_best) as text: distance "3.1 mi", pace "9:40/mi",
 * reps "12 reps", weights (sent in lb) converted to `unit` ("185 lb").
 */
export function formatPrValue(pr, v, unit = 'lb') {
  if (pr?.kind === 'reps') return `${v} ${Number(v) === 1 ? 'rep' : 'reps'}`;
  if (pr?.kind === 'distance') return `${formatDistance(v)} ${pr.unit}`;
  if (pr?.kind === 'pace') return `${formatDuration(v)}/${pr.unit}`;
  return formatWeight(v, unit, pr?.unit || 'lb');
}

/** A PR with its set where the weight is the record: "285 lb × 5", added weight "+35 lb × 5"; else its value. */
export function formatPrSet(pr, unit = 'lb') {
  if (!pr.set || !['heaviest', 'added'].includes(pr.kind)) return formatPrValue(pr, pr.value, unit);
  const weight = formatWeight(pr.set.weight, unit, pr.set.weight_unit);
  return `${pr.kind === 'added' ? '+' : ''}${weight} × ${pr.set.reps}`;
}

/** How much a PR beat the previous best by: "+10 lb", "+2 reps", "+0.5 mi", "0:12 faster". */
export function formatPrGain(pr, unit = 'lb') {
  const { kind, value, previous_best: previous } = pr;
  if (kind === 'pace') return `${formatDuration(previous - value)} faster`;
  if (kind === 'reps' || kind === 'distance') return `+${formatPrValue(pr, value - previous, unit)}`;
  // Between the weights as shown. At least 0.1: the server rounds halves differently, and a PR never reads "+0 lb"
  const shown = (v) => roundWeight(convertWeight(v, pr.unit, unit));
  return `+${formatWeight(Math.max(0.1, shown(value) - shown(previous)), unit)}`;
}
