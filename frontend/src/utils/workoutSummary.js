// Pure helpers for the in-progress workout screen (set summaries, elapsed time).
import { formatWeightNumber, normalizeUnit } from './weight';
import { loggedWeight, rowFromSets, rowVolume } from './setLoad';

/**
 * One-line summary of logged sets: "4 × 145–165" (weight range), "3 × 50" (one weight),
 * "3 sets" when no weight was used, "" with no sets.
 */
// `bodyweight`: a Bodyweight Exercise row with a body weight → "3 × BW" / "3 × BW + 25" / "3 × BW + 20–25".
// `other`: sets entered in the other unit read entered first, `unit` in parens: "3 × 100 kg (220.5 lb)".
export function formatSetSummary(repsPerSet = [], weightsPerSet = [], sets = repsPerSet?.length ?? 0, unit = 'lb', from = 'lb', { bodyweight = false, other = false } = {}) {
  const n = Math.max(0, sets || 0);
  if (n === 0) return '';
  const row = { weights_per_set: weightsPerSet || [] };
  const weights = Array.from({ length: n }, (_, i) => loggedWeight(row, i) || 0);
  const min = Math.min(...weights);
  const max = Math.max(...weights);
  const rangeIn = (to) => {
    const f = (w) => formatWeightNumber(w, to, from);
    return min === max ? f(max) : `${f(min)}–${f(max)}`;
  };
  const [to, entered] = [normalizeUnit(unit), normalizeUnit(from)];
  const range = other && entered !== to ? `${rangeIn(entered)} ${entered} (${rangeIn(to)} ${to})` : rangeIn(to);
  if (bodyweight) return max === 0 ? `${n} × BW` : `${n} × BW + ${range}`;
  if (max === 0) return `${n} ${n === 1 ? 'set' : 'sets'}`;
  return `${n} × ${range}`;
}

/** Elapsed ms → "4:05", "23:14", "1:02:09". Negative/invalid → "0:00". */
export function formatElapsed(ms) {
  const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (x) => String(x).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** Σ reps × load over sets given as [{ reps, weight }] entered in `from`, in lb (`bodyWeight`: entry counted for a Bodyweight Exercise). */
export function setsVolume(sets = [], from = 'lb', exercise = null, bodyWeight = null) {
  return rowVolume(exercise, rowFromSets(sets, from, bodyWeight));
}

/** Total seconds of cardio over performed exercises (rows with a duration); strength rows add 0. */
export function totalCardioSec(performedExercises = []) {
  return (performedExercises || []).reduce((sum, pe) => {
    const d = Number(pe?.duration_sec);
    return pe?.duration_sec != null && Number.isFinite(d) && d > 0 ? sum + d : sum;
  }, 0);
}

/**
 * A workout's total cardio seconds: the summary list's `cardio_duration_sec`, else summed from
 * its `performed_exercises` (full workout shape).
 */
export function workoutCardioSec(workout) {
  const n = Number(workout?.cardio_duration_sec);
  if (workout?.cardio_duration_sec != null && Number.isFinite(n)) return Math.max(0, n);
  return totalCardioSec(workout?.performed_exercises);
}

/** A workout's cardio time in whole minutes (rounded, at least 1), 0 when it has no cardio time. */
export function cardioMinutes(workout) {
  const sec = workoutCardioSec(workout);
  return sec > 0 ? Math.max(1, Math.round(sec / 60)) : 0;
}

/** "30 min cardio", or '' when there is no cardio time. */
export function cardioText(workout) {
  const minutes = cardioMinutes(workout);
  return minutes > 0 ? `${minutes} min cardio` : '';
}
