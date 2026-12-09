import { convertWeight, formatWeightNumber } from './weight';
import { keepsTemplateItem, templateTarget, withValidSupersetGroups } from './workoutTemplate';

// Helpers for the saved-workout detail page (/workouts/:id).

/** Performed exercises in the order they were logged (performed-exercise id order). */
export function orderedPerformedExercises(workout) {
  const list = Array.isArray(workout?.performed_exercises) ? workout.performed_exercises : [];
  return [...list].sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
}

/** The exercise object of a performed exercise (nested object, or looked up by id). */
export function performedExerciseInfo(pe, exerciseMap = {}) {
  if (pe?.exercise && typeof pe.exercise === 'object') return pe.exercise;
  return exerciseMap?.[pe?.exercise] || null;
}

/**
 * Consecutive identical (reps, weight) sets collapsed into groups, in set order:
 * [{ reps, weight, count }]. Non-consecutive repeats stay separate so the list
 * still reads in the order the sets were done.
 */
export function groupSets(pe) {
  const sets = pe?.sets ?? 0;
  const reps = pe?.reps_per_set || [];
  const weights = pe?.weights_per_set || [];
  const groups = [];
  for (let i = 0; i < sets; i++) {
    const r = reps[i] ?? 0;
    const w = weights[i] ?? 0;
    const last = groups[groups.length - 1];
    if (last && last.reps === r && last.weight === w) last.count++;
    else groups.push({ reps: r, weight: w, count: 1 });
  }
  return groups;
}

/** "8 × 145" or "8 × 145 ×2" (weight stored in `from`, shown in `unit`). */
export function formatSetGroup({ reps, weight, count }, unit = 'lb', from = 'lb') {
  return `${reps} × ${formatWeightNumber(weight, unit, from)}${count > 1 ? ` ×${count}` : ''}`;
}

/** Σ reps × weight over the exercise's logged sets (the first `sets` entries), in lb (row's `weight_unit` converted). */
export function exerciseVolume(pe) {
  const reps = (pe?.reps_per_set || []).slice(0, pe?.sets ?? 0);
  const weights = pe?.weights_per_set || [];
  const raw = reps.reduce((sum, r, i) => sum + (r || 0) * (weights[i] || 0), 0);
  return raw ? convertWeight(raw, pe?.weight_unit, 'lb') : 0;
}

/** { volume, exerciseCount, setCount } — volume prefers the stored total. */
export function workoutStats(workout) {
  const pes = orderedPerformedExercises(workout);
  const computed = pes.reduce((s, pe) => s + exerciseVolume(pe), 0);
  return {
    volume: workout?.total_volume ?? computed,
    exerciseCount: pes.length,
    setCount: pes.reduce((s, pe) => s + (pe.sets || 0), 0),
  };
}

export { formatVolume } from './weight';

/**
 * A template-shaped object ({ name, exercises: [{ exercise, order, target_sets, superset_group? }] })
 * built from a saved workout, so "Repeat workout" can go through draftFromTemplate.
 * Cardio exercises are kept with a null target; strength ones without a resolvable exercise
 * object or with no sets are skipped.
 */
export function repeatTemplateFromWorkout(workout, exerciseMap = {}) {
  const kept = orderedPerformedExercises(workout)
    .map((pe) => {
      const exercise = performedExerciseInfo(pe, exerciseMap);
      return { exercise, ...templateTarget(pe, exercise) };
    })
    .filter((item) => item.exercise && keepsTemplateItem(item));
  const exercises = withValidSupersetGroups(kept).map((item, order) => ({ ...item, order }));
  return { name: workout?.name || null, exercises };
}

/**
 * Logged-order performed exercises as display items: a standalone exercise is
 * { key, pe }; a superset (2+ members sharing superset_group) is one item at its first
 * member's position, { key, members: [pe, …] } in member order. A group with a single
 * member present shows as a standalone exercise.
 */
export function displayItems(workout) {
  const pes = orderedPerformedExercises(workout);
  const byGroup = new Map();
  pes.forEach((pe) => {
    const g = pe.superset_group;
    if (g == null) return;
    if (!byGroup.has(g)) byGroup.set(g, []);
    byGroup.get(g).push(pe);
  });
  const items = [];
  pes.forEach((pe, idx) => {
    const members = pe.superset_group == null ? null : byGroup.get(pe.superset_group);
    if (!members || members.length < 2) items.push({ key: `pe-${pe.id ?? `i${idx}`}`, pe });
    else if (members[0] === pe) items.push({ key: `ss-${pe.superset_group}`, members });
  });
  return items;
}
