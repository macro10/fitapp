import { formatSet, loggedWeight, rowFromSets, rowVolume } from './setLoad';
import { formatWorkoutDay } from './formatDate';
import { formatVolumeFull } from './weight';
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
 * [{ reps, weight, count, index }] (`index` = the group's first set). Non-consecutive repeats
 * stay separate so the list still reads in the order the sets were done.
 */
export function groupSets(pe) {
  const sets = pe?.sets ?? 0;
  const reps = pe?.reps_per_set || [];
  const groups = [];
  for (let i = 0; i < sets; i++) {
    const r = reps[i] ?? 0;
    const w = loggedWeight(pe, i) ?? 0;
    const last = groups[groups.length - 1];
    if (last && last.reps === r && last.weight === w) last.count++;
    else groups.push({ reps: r, weight: w, count: 1, index: i });
  }
  return groups;
}

/**
 * "8 × 145" or "8 × 145 ×2" in `unit` ("8 × 145 lb" with `label`): the group's first set of `row` (with
 * `exercise`), `other` as in formatSetWeight, or without a row (or for a set missing its reps/weight) the group's own values (weight 0) in `from`.
 */
export function formatSetGroup(group, unit = 'lb', from = 'lb', exercise = null, row = null, { label = false, other = false } = {}) {
  const { reps, weight, count, index } = group;
  const text = row && index != null && loggedWeight(row, index) !== null && (row.reps_per_set || [])[index] != null
    ? formatSet(exercise, row, index, unit, { label, other })
    : formatSet(exercise, rowFromSets([{ reps, weight }], from), 0, unit, { label, other });
  return `${text}${count > 1 ? ` ×${count}` : ''}`;
}

/** Σ reps × load over the exercise's logged sets (the first `sets` entries), in lb. */
export function exerciseVolume(pe, exerciseMap = {}) {
  return rowVolume(performedExerciseInfo(pe, exerciseMap), { ...pe, sets: pe?.sets ?? 0 });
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

/**
 * The one line under a workout's title: "Thu, Dec 24 · 4,440 lb · 3 sets" (Workout Day, volume in `unit`,
 * set count). No sets (cardio only) → the day alone; `showVolume: false` leaves the volume out.
 * `duration` ("47 min", known right after finishing) takes the day's place: the workout is today's and the line
 * holds three facts at most. Cardio only → day and duration.
 * `showDay: false` (the workout view, whose top bar has the day) → "4,440 lb · 3 sets", empty for cardio only.
 */
export function workoutMetaLine(workout, unit = 'lb', { showVolume = true, showDay = true, now, duration } = {}) {
  const { volume, setCount } = workoutStats(workout);
  return [
    showDay && !(duration && setCount > 0) && formatWorkoutDay(workout, now),
    duration,
    showVolume && setCount > 0 && formatVolumeFull(volume || 0, unit),
    setCount > 0 && `${setCount} ${setCount === 1 ? 'set' : 'sets'}`,
  ].filter(Boolean).join(' · ');
}
