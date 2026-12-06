// Turn a saved workout (with performed_exercises) into the ordered
// [{ exercise_id, target_sets, superset_group? }] list the templates API expects.
// Exercises keep the order they were logged in (performed-exercise id order);
// target_sets = sets logged; superset members keep their group.
export function templateExercisesFromWorkout(workout) {
  const performed = Array.isArray(workout?.performed_exercises)
    ? workout.performed_exercises
    : [];
  return withValidSupersetGroups([...performed]
    .sort((a, b) => (a.id ?? 0) - (b.id ?? 0))
    .map((pe) => ({
      exercise_id: typeof pe.exercise === 'object' && pe.exercise !== null ? pe.exercise.id : pe.exercise,
      target_sets: pe.sets,
      ...(pe.superset_group != null ? { superset_group: pe.superset_group } : {}),
    }))
    .filter((item) => item.exercise_id != null && item.target_sets > 0));
}

// A superset needs 2+ members: a group left with one (others filtered out) becomes a plain item.
export function withValidSupersetGroups(items) {
  const counts = {};
  items.forEach((item) => {
    if (item.superset_group != null) counts[item.superset_group] = (counts[item.superset_group] || 0) + 1;
  });
  return items.map((item) => {
    if (item.superset_group == null || counts[item.superset_group] > 1) return item;
    const { superset_group, ...plain } = item;
    return plain;
  });
}
