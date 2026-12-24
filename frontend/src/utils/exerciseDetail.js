// Pure helpers for the exercise detail page (/exercises/:id).
import { formatDistance, formatDuration, formatPace } from './cardio';
import { convertWeight, formatWeight, formatWeightNumber, snapToStep } from './weight';
import { glueUnits } from './sessionHistory';
import { formatSet, isBodyweight, setLoad } from './setLoad';
import { parseDay } from './formatDate';

export const PERCENTS = [100, 95, 90, 85, 80, 75, 70, 65, 60, 55, 50];

/** The step the % table rounds to, in the row's unit: 0.5 lb or 0.5 kg (exact enough for microplates). */
export const plateStep = () => 0.5;

/**
 * % table of an estimated 1RM given in lb: [{ percent, weight }] from 100% down to 50% in 5% steps,
 * each weight converted to `unit` and rounded to 0.5; the 100% row is the number itself as the headline
 * shows it (177.3, not 177.5). [] when the 1RM isn't a positive number.
 */
export function percentTable(e1rmLb, unit = 'lb') {
  const value = convertWeight(e1rmLb, 'lb', unit);
  if (!Number.isFinite(value) || value <= 0) return [];
  const step = plateStep(unit);
  return PERCENTS.map((percent) => ({
    percent,
    weight: percent === 100 ? Number(formatWeightNumber(value, unit)) : snapToStep((value * percent) / 100, step),
  }));
}

/** The page's compact row: the same weights as the full table, for these percents only. */
export const COMPACT_PERCENTS = [90, 80, 70, 60];
export function compactPercents(e1rmLb, unit = 'lb') {
  return percentTable(e1rmLb, unit).filter((row) => COMPACT_PERCENTS.includes(row.percent));
}

/** A workout day as "Dec 2025"; '' for a missing or invalid day. */
export function formatMonthYear(day) {
  const d = day ? parseDay(day) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

/**
 * The line under the Current Est. 1RM: "All-time 180 lb · Dec 2025". null when the All-time Est. 1RM
 * shows the same number (to 0.1 in `unit`), or either is missing.
 */
export function allTimeLine(best, current, unit = 'lb') {
  if (!best || !current) return null;
  const shown = (r) => Math.round(convertWeight(r.value, r.unit || 'lb', unit) * 10);
  if (shown(best) === shown(current)) return null;
  const when = formatMonthYear(best.workout_day);
  return `All-time ${formatWeight(best.value, unit, best.unit || 'lb')}${when ? ` · ${when}` : ''}`;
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

/**
 * The page's session rows (utils/sessionHistory rows of `sessions`): each opens its workout, and a strength
 * row's right side is that session's Est. 1RM from the records `series` ("177 lb", `valueLabel` "Est. 1RM": the
 * list names it once in its column header and in each row's accessible name), or its top set when it has none
 * ("Top 140 lb"). Cardio rows keep their value (the distance); their detail is then duration and pace only
 * ("28:00 · 7:22/km"), so the distance is there once.
 * The series has one value per workout: when a workout has the exercise twice, only its first row is labelled.
 */
export function linkSessionRows(rows, sessions, { series = [], seriesUnit = 'lb', unit = 'lb', cardio = false } = {}) {
  const sessionOf = new Map((sessions || []).map((s) => [s.id, s]));
  const e1rmOf = new Map((series || []).map((p) => [p.workout_id, p.value]));
  const labelled = new Set();
  return (rows || []).map((row) => {
    const session = sessionOf.get(row.id);
    const workoutId = session?.workout_id;
    const linked = workoutId == null ? row : { ...row, to: `/workouts/${workoutId}` };
    if (cardio) {
      if (row.value == null) return linked;
      if (session?.duration_sec == null) return row.detail ? { ...linked, detail: '' } : linked;
      const pace = formatPace(session.duration_sec, session.distance, session.distance_unit);
      return { ...linked, detail: [formatDuration(session.duration_sec), pace].filter(Boolean).join(' · ') };
    }
    if (workoutId != null && labelled.has(workoutId)) return { ...linked, value: null };
    labelled.add(workoutId);
    const e1rm = e1rmOf.get(workoutId);
    const top = row.metrics?.top;
    if (e1rm != null) return { ...linked, value: glueUnits(formatWeight(e1rm, unit, seriesUnit)), valueLabel: 'Est. 1RM' };
    return { ...linked, value: top != null ? `Top ${glueUnits(formatWeight(top, unit))}` : null };
  });
}
