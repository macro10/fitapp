// Pure helpers for the finish summary screen (PRs, comparison with the last similar workout).

const exerciseIdOf = (pe) =>
  pe?.exercise && typeof pe.exercise === 'object' ? pe.exercise.id : pe?.exercise;

/** Heaviest weight among the logged sets (the first `sets` entries); 0 with none. */
export function topSetWeight(pe) {
  const n = pe?.sets ?? (pe?.weights_per_set || []).length;
  const weights = (pe?.weights_per_set || []).slice(0, n).map((w) => Number(w) || 0);
  return weights.length ? Math.max(0, ...weights) : 0;
}

/**
 * PRs of a just-saved workout: exercises whose top-set weight beats the max top-set weight of
 * their prior sessions. `historyByExercise` maps exercise id → sessions from the history
 * endpoint (`{ workout_id, sets, weights_per_set }`); sessions of `workoutId` itself are
 * ignored, and with `workoutDate` so are sessions dated at/after it. Exercises with no prior session (first time) or no history loaded are not PRs.
 * Returns [{ exerciseId, weight, previousBest }] in workout order, one per exercise.
 */
export function detectPRs(performedExercises = [], historyByExercise = {}, workoutId = null, workoutDate = null) {
  const before = workoutDate ? new Date(workoutDate).getTime() : NaN;
  const tops = new Map(); // exerciseId → top weight in this workout (first-seen order)
  (performedExercises || []).forEach((pe) => {
    const id = exerciseIdOf(pe);
    if (id == null) return;
    tops.set(id, Math.max(tops.get(id) ?? 0, topSetWeight(pe)));
  });
  const prs = [];
  tops.forEach((weight, exerciseId) => {
    const prior = (historyByExercise?.[exerciseId] || []).filter(
      (s) => (workoutId == null || s.workout_id !== workoutId) &&
        // only sessions done before this workout (a reopened older summary isn't judged by later ones)
        (!Number.isFinite(before) || !(new Date(s.date).getTime() >= before))
    );
    if (!prior.length || weight <= 0) return;
    const previousBest = Math.max(...prior.map(topSetWeight));
    if (weight > previousBest) prs.push({ exerciseId, weight, previousBest });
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

/** Duration ms → "47 min", "1 h 05 min", "<1 min"; null for missing/invalid/negative. */
export function formatDuration(ms) {
  if (ms == null || !Number.isFinite(Number(ms)) || Number(ms) < 0) return null;
  const mins = Math.floor(Number(ms) / 60000);
  if (mins < 1) return '<1 min';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`;
}
