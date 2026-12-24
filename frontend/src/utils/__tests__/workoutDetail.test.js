import {
  groupSets,
  formatSetGroup,
  workoutStats,
  formatVolume,
  repeatTemplateFromWorkout,
  orderedPerformedExercises,
  workoutMetaLine,
} from '../workoutDetail';

const pe = (id, exercise, reps, weights) => ({
  id, exercise, sets: reps.length, reps_per_set: reps, weights_per_set: weights,
});

test('groupSets collapses consecutive identical sets and keeps order', () => {
  const groups = groupSets(pe(1, 1, [8, 8, 6, 8], [145, 145, 155, 145]));
  expect(groups.map(formatSetGroup)).toEqual(['8 × 145 ×2', '6 × 155', '8 × 145']);
});

test('groupSets handles missing weights and empty input', () => {
  expect(groupSets(pe(1, 1, [10], [])).map(formatSetGroup)).toEqual(['10 × 0']);
  expect(groupSets(undefined)).toEqual([]);
});

test('workoutStats counts exercises and sets; volume prefers total_volume', () => {
  const w = { total_volume: 5000, performed_exercises: [pe(1, 1, [10, 10], [100, 100]), pe(2, 2, [5], [200])] };
  expect(workoutStats(w)).toEqual({ volume: 5000, exerciseCount: 2, setCount: 3 });
  expect(workoutStats({ ...w, total_volume: undefined }).volume).toBe(3000);
  expect(workoutStats({})).toEqual({ volume: 0, exerciseCount: 0, setCount: 0 });
});

test('formatVolume', () => {
  expect(formatVolume(14000)).toBe('14.0k');
  expect(formatVolume(950)).toBe('950');
  expect(formatVolume(null)).toBe('0');
});

test('orderedPerformedExercises sorts by logged order', () => {
  const w = { performed_exercises: [pe(3, 1, [1], [1]), pe(2, 2, [1], [1])] };
  expect(orderedPerformedExercises(w).map((p) => p.id)).toEqual([2, 3]);
});

test('repeatTemplateFromWorkout builds a template in logged order, resolving ids via the map', () => {
  const bench = { id: 1, name: 'Bench' };
  const row = { id: 5, name: 'Row' };
  const w = {
    name: 'Chest and Back Workout',
    performed_exercises: [
      pe(21, 5, [8, 8], [50, 50]),
      pe(20, bench, [10, 10, 10], [135, 135, 135]),
      pe(22, 99, [5], [5]), // unknown exercise → skipped
    ],
  };
  expect(repeatTemplateFromWorkout(w, { 5: row })).toEqual({
    name: 'Chest and Back Workout',
    exercises: [
      { exercise: bench, target_sets: 3, order: 0 },
      { exercise: row, target_sets: 2, order: 1 },
    ],
  });
});

test('repeatTemplateFromWorkout keeps superset groups', () => {
  const a = { id: 1, name: 'A' };
  const b = { id: 2, name: 'B' };
  const w = { name: 'W', performed_exercises: [
    { id: 1, exercise: a, sets: 2, superset_group: 3 },
    { id: 2, exercise: b, sets: 2, superset_group: 3 },
  ] };
  expect(repeatTemplateFromWorkout(w).exercises).toEqual([
    { exercise: a, target_sets: 2, superset_group: 3, order: 0 },
    { exercise: b, target_sets: 2, superset_group: 3, order: 1 },
  ]);
});

test('repeatTemplateFromWorkout keeps cardio exercises with a null target', () => {
  const run = { id: 8, name: 'Running', category: 'cardio' };
  const bench = { id: 1, name: 'Bench' };
  const w = { name: 'Chest Workout', performed_exercises: [
    { id: 1, exercise: 8, sets: 0, reps_per_set: [], duration_sec: 600 },
    { id: 2, exercise: bench, sets: 3 },
  ] };
  expect(repeatTemplateFromWorkout(w, { 8: run }).exercises).toEqual([
    { exercise: run, target_sets: null, order: 0 },
    { exercise: bench, target_sets: 3, order: 1 },
  ]);
});

test('repeatTemplateFromWorkout of a cardio-only workout keeps its cardio', () => {
  const run = { id: 8, name: 'Running', category: 'cardio' };
  const w = { name: 'Cardio Workout', performed_exercises: [
    { id: 1, exercise: run, sets: 0, reps_per_set: [], duration_sec: 1800, distance: 3.1, distance_unit: 'mi' },
  ] };
  expect(repeatTemplateFromWorkout(w).exercises).toEqual([{ exercise: run, target_sets: null, order: 0 }]);
});

describe('workoutMetaLine', () => {
  const now = new Date(2026, 11, 24, 12);
  const lifted = { workout_day: '2026-12-05', performed_exercises: [pe(1, 1, [10, 10], [100, 100])] };
  const cardioOnly = { workout_day: '2026-12-05', performed_exercises: [{ id: 2, exercise: 9, sets: 0, reps_per_set: [], weights_per_set: [], duration_sec: 900 }] };

  test('without a duration: day, volume, sets', () => {
    expect(workoutMetaLine(lifted, 'lb', { now })).toBe('Sat, Dec 5 · 2,000 lb · 2 sets');
  });

  test('with a duration (just finished) the day is left out: three facts at most', () => {
    expect(workoutMetaLine(lifted, 'lb', { now, duration: '47 min' })).toBe('47 min · 2,000 lb · 2 sets');
  });

  test('cardio only: day and duration, never an empty volume', () => {
    expect(workoutMetaLine(cardioOnly, 'lb', { now, duration: '47 min' })).toBe('Sat, Dec 5 · 47 min');
    expect(workoutMetaLine(cardioOnly, 'lb', { now })).toBe('Sat, Dec 5');
  });
});
