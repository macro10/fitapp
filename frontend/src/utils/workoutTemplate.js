// Turn a saved workout (with performed_exercises) into the ordered
// [{ exercise_id, target_sets }] list the templates API expects.
// Exercises keep the order they were logged in (performed-exercise id order);
// target_sets = sets logged.
export function templateExercisesFromWorkout(workout) {
  const performed = Array.isArray(workout?.performed_exercises)
    ? workout.performed_exercises
    : [];
  return [...performed]
    .sort((a, b) => (a.id ?? 0) - (b.id ?? 0))
    .map((pe) => ({
      exercise_id: typeof pe.exercise === 'object' && pe.exercise !== null ? pe.exercise.id : pe.exercise,
      target_sets: pe.sets,
    }))
    .filter((item) => item.exercise_id != null && item.target_sets > 0);
}
