import { templateExercisesFromWorkout } from '../workoutTemplate';

describe('templateExercisesFromWorkout', () => {
  it('maps performed exercises to ordered exercise_id/target_sets', () => {
    const workout = {
      performed_exercises: [
        { id: 12, exercise: { id: 3, name: 'Row' }, sets: 5 },
        { id: 10, exercise: { id: 7, name: 'Squat' }, sets: 4 },
        { id: 11, exercise: { id: 1, name: 'Bench' }, sets: 3 },
      ],
    };
    expect(templateExercisesFromWorkout(workout)).toEqual([
      { exercise_id: 7, target_sets: 4 },
      { exercise_id: 1, target_sets: 3 },
      { exercise_id: 3, target_sets: 5 },
    ]);
  });

  it('accepts a bare exercise id', () => {
    expect(
      templateExercisesFromWorkout({ performed_exercises: [{ id: 1, exercise: 9, sets: 2 }] })
    ).toEqual([{ exercise_id: 9, target_sets: 2 }]);
  });

  it('returns [] for missing or unloaded exercises', () => {
    expect(templateExercisesFromWorkout(undefined)).toEqual([]);
    expect(templateExercisesFromWorkout({})).toEqual([]);
  });

  it('keeps superset groups; a group left with one member becomes plain', () => {
    const workout = {
      performed_exercises: [
        { id: 1, exercise: 7, sets: 3, superset_group: 2 },
        { id: 2, exercise: 1, sets: 3, superset_group: 2 },
        { id: 3, exercise: 4, sets: 2, superset_group: 5 },
        { id: 4, exercise: 5, sets: 0, superset_group: 5 },
        { id: 5, exercise: 6, sets: 1, superset_group: null },
      ],
    };
    expect(templateExercisesFromWorkout(workout)).toEqual([
      { exercise_id: 7, target_sets: 3, superset_group: 2 },
      { exercise_id: 1, target_sets: 3, superset_group: 2 },
      { exercise_id: 4, target_sets: 2 },
      { exercise_id: 6, target_sets: 1 },
    ]);
  });

  it('keeps cardio rows with a null target and no superset group', () => {
    const run = { id: 8, name: 'Running', category: 'cardio' };
    const workout = {
      performed_exercises: [
        { id: 1, exercise: run, sets: 0, reps_per_set: [], duration_sec: 600, distance: 1, distance_unit: 'mi' },
        { id: 2, exercise: 1, sets: 3 },
        { id: 3, exercise: 8, sets: 0, reps_per_set: [], duration_sec: 300 },
      ],
    };
    expect(templateExercisesFromWorkout(workout)).toEqual([
      { exercise_id: 8, target_sets: null },
      { exercise_id: 1, target_sets: 3 },
      { exercise_id: 8, target_sets: null },
    ]);
  });

  it('a cardio-only workout yields a template', () => {
    expect(templateExercisesFromWorkout({
      performed_exercises: [{ id: 1, exercise: 8, sets: 0, duration_sec: 1800 }],
    })).toEqual([{ exercise_id: 8, target_sets: null }]);
  });

  it('the exercise Kind decides: a duration entry on a now-strength exercise is not kept as cardio', () => {
    const burpees = { id: 9, name: 'Burpees', category: 'strength' };
    expect(templateExercisesFromWorkout({
      performed_exercises: [
        { id: 1, exercise: burpees, sets: 0, reps_per_set: [], duration_sec: 120 },
        { id: 2, exercise: 1, sets: 2 },
      ],
    })).toEqual([{ exercise_id: 1, target_sets: 2 }]);
  });
});
