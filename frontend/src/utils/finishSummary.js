// Pure helpers for the finish summary screen (PRs, comparison with the last similar workout).
import { isCardioEntry } from './cardio';
import { convertWeight } from './weight';

const KM_PER_UNIT = { km: 1, mi: 1.609344 };

/** Distance converted to `toUnit` (mi|km), or null when missing/invalid/non-positive. */
export function convertDistance(distance, fromUnit, toUnit) {
  const d = Number(distance);
  if (distance == null || !Number.isFinite(d) || d <= 0 || !KM_PER_UNIT[fromUnit] || !KM_PER_UNIT[toUnit]) return null;
  return (d * KM_PER_UNIT[fromUnit]) / KM_PER_UNIT[toUnit];
}

const round2 = (n) => Math.round(n * 100) / 100;

/** Seconds per km of a cardio entry, or null without a distance/duration. */
const secPerKm = (entry) => {
  const km = convertDistance(entry?.distance, entry?.distance_unit, 'km');
  const t = Number(entry?.duration_sec);
  return km && Number.isFinite(t) && t > 0 ? t / km : null;
};

const exerciseIdOf = (pe) =>
  pe?.exercise && typeof pe.exercise === 'object' ? pe.exercise.id : pe?.exercise;

/** Heaviest weight among the logged sets (the first `sets` entries), in lb (row's `weight_unit` converted); 0 with none. */
export function topSetWeight(pe) {
  const n = pe?.sets ?? (pe?.weights_per_set || []).length;
  const weights = (pe?.weights_per_set || []).slice(0, n).map((w) => Number(w) || 0);
  const top = weights.length ? Math.max(0, ...weights) : 0;
  return top ? convertWeight(top, pe?.weight_unit, 'lb') : 0;
}

/**
 * PRs of a just-saved workout. `historyByExercise` maps exercise id → sessions from the history
 * endpoint (`{ workout_id, date, sets, weights_per_set, duration_sec, distance, distance_unit }`);
 * sessions of `workoutId` itself are ignored, and with `workoutDate` so are sessions dated
 * at/after it. Exercises with no prior session (first time) or no history loaded are not PRs.
 * - Strength: top-set weight beats the max top-set weight of prior sessions →
 *   { exerciseId, weight, previousBest } (no `type`; both in lb, compared across units).
 * - Cardio (never duration): longest distance → { type: 'distance', exerciseId, distance, unit,
 *   previousBest } and fastest pace → { type: 'pace', exerciseId, paceSec, unit, previousBest }
 *   (whole sec per `unit`). Units are compared after converting; values are in the unit of this
 *   workout's best entry, at display precision (2 dp / whole seconds), so a PR always shows a
 *   visible improvement. Needs a prior session with a distance.
 * Returns PRs in workout order (weight, or distance then pace, per exercise).
 */
export function detectPRs(performedExercises = [], historyByExercise = {}, workoutId = null, workoutDate = null) {
  const before = workoutDate ? new Date(workoutDate).getTime() : NaN;
  // exerciseId → { weight, dist: best entry by distance, pace: best entry by pace } (first-seen order)
  const bests = new Map();
  (performedExercises || []).forEach((pe) => {
    const id = exerciseIdOf(pe);
    if (id == null) return;
    const b = bests.get(id) ?? { weight: 0, dist: null, pace: null };
    b.weight = Math.max(b.weight, topSetWeight(pe));
    if (isCardioEntry(pe) && secPerKm(pe) != null) {
      const km = convertDistance(pe.distance, pe.distance_unit, 'km');
      if (!b.dist || km > b.dist.km) b.dist = { km, entry: pe };
      if (!b.pace || secPerKm(pe) < b.pace.spk) b.pace = { spk: secPerKm(pe), entry: pe };
    }
    bests.set(id, b);
  });
  const prs = [];
  bests.forEach((b, exerciseId) => {
    const prior = (historyByExercise?.[exerciseId] || []).filter(
      (s) => (workoutId == null || s.workout_id !== workoutId) &&
        // only sessions done before this workout (a reopened older summary isn't judged by later ones)
        (!Number.isFinite(before) || !(new Date(s.date).getTime() >= before))
    );
    if (!prior.length) return;
    if (b.weight > 0) {
      const previousBest = Math.max(...prior.map(topSetWeight));
      if (b.weight > previousBest) prs.push({ exerciseId, weight: b.weight, previousBest });
    }
    const priorCardio = prior.filter((s) => isCardioEntry(s) && secPerKm(s) != null);
    if (!b.dist || !priorCardio.length) return;
    // compared at display precision (distance 2 dp, pace whole seconds) in the shown unit
    const distUnit = b.dist.entry.distance_unit;
    const prevKm = Math.max(...priorCardio.map((s) => convertDistance(s.distance, s.distance_unit, 'km')));
    const distance = round2(Number(b.dist.entry.distance));
    const prevDistance = round2(convertDistance(prevKm, 'km', distUnit));
    if (distance > prevDistance) {
      prs.push({ type: 'distance', exerciseId, unit: distUnit, distance, previousBest: prevDistance });
    }
    const paceUnit = b.pace.entry.distance_unit;
    const prevSpk = Math.min(...priorCardio.map(secPerKm));
    const paceSec = Math.round(b.pace.spk * KM_PER_UNIT[paceUnit]);
    const prevPace = Math.round(prevSpk * KM_PER_UNIT[paceUnit]);
    if (paceSec < prevPace) {
      prs.push({ type: 'pace', exerciseId, unit: paceUnit, paceSec, previousBest: prevPace });
    }
  });
  return prs;
}

const normName = (name) => (name || '').trim().toLowerCase();

/**
 * The most recent other workout with the same name (trimmed, case-insensitive) dated
 * before `workout`, or null.
 */
export function findPreviousWorkout(workouts = [], workout) {
  const name = normName(workout?.name);
  if (!name) return null;
  const at = new Date(workout.date).getTime();
  let best = null;
  (workouts || []).forEach((w) => {
    if (!w || w.id === workout.id || normName(w.name) !== name) return;
    const t = new Date(w.date).getTime();
    if (!Number.isFinite(t) || (Number.isFinite(at) && t >= at)) return;
    if (!best || t > best.t) best = { w, t };
  });
  return best ? best.w : null;
}

/** Volume change vs a previous volume: { delta, percent } (percent null when previous is 0). */
export function compareVolume(current, previous) {
  const cur = Number(current) || 0;
  const prev = Number(previous) || 0;
  return { delta: cur - prev, percent: prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null };
}

const performedOf = (workout) =>
  Array.isArray(workout?.performed_exercises) ? workout.performed_exercises : [];

/** A workout whose performed exercises are all cardio entries (at least one). */
export function isCardioOnlyWorkout(workout) {
  const pes = performedOf(workout);
  return pes.length > 0 && pes.every(isCardioEntry);
}

/** Total cardio distance of a workout in `unit`, or null when no entry has a distance. */
function totalDistance(workout, unit) {
  const ds = performedOf(workout)
    .filter(isCardioEntry)
    .map((pe) => convertDistance(pe.distance, pe.distance_unit, unit))
    .filter((d) => d != null);
  return ds.length ? ds.reduce((a, b) => a + b, 0) : null;
}

/**
 * "vs last" of two cardio-only workouts (with performed_exercises): total duration change
 * { delta (sec), percent } and, when both have a distance, { delta, unit } in the unit of the
 * current workout's first distance. null when either workout isn't cardio-only.
 */
export function compareCardio(current, previous) {
  if (!isCardioOnlyWorkout(current) || !isCardioOnlyWorkout(previous)) return null;
  const sumSec = (w) => performedOf(w).reduce((t, pe) => t + (Number(pe.duration_sec) || 0), 0);
  const duration = compareVolume(sumSec(current), sumSec(previous));
  const unit = performedOf(current).find((pe) => convertDistance(pe.distance, pe.distance_unit, 'km') != null)?.distance_unit;
  const cur = unit ? totalDistance(current, unit) : null;
  const prev = unit ? totalDistance(previous, unit) : null;
  const distance = cur != null && prev != null ? { delta: cur - prev, unit } : null;
  return { duration, distance };
}

/** Duration ms → "47 min", "1 h 05 min", "<1 min"; null for missing/invalid/negative. */
export function formatDuration(ms) {
  if (ms == null || !Number.isFinite(Number(ms)) || Number(ms) < 0) return null;
  const mins = Math.floor(Number(ms) / 60000);
  if (mins < 1) return '<1 min';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`;
}
