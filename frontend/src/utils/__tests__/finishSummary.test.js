import {
  compareCardio,
  compareVolume,
  convertDistance,
  isCardioOnlyWorkout,
  findPreviousWorkout,
  formatDuration,
} from '../finishSummary';

const pe = (exercise, weights, sets = weights.length) => ({
  exercise,
  sets,
  reps_per_set: weights.map(() => 5),
  weights_per_set: weights,
});
describe('findPreviousWorkout', () => {
  const current = { id: 9, name: 'Chest Workout', date: '2026-12-05T10:00:00Z' };
  test('most recent earlier workout with the same name', () => {
    const list = [
      current,
      { id: 7, name: 'chest workout ', date: '2026-12-01T10:00:00Z' },
      { id: 8, name: 'Back Workout', date: '2026-12-03T10:00:00Z' },
      { id: 5, name: 'Chest Workout', date: '2026-11-20T10:00:00Z' },
    ];
    expect(findPreviousWorkout(list, current).id).toBe(7);
  });
  test('null when there is none (or only later ones)', () => {
    expect(findPreviousWorkout([current], current)).toBeNull();
    expect(
      findPreviousWorkout([{ id: 10, name: 'Chest Workout', date: '2026-12-06T10:00:00Z' }], current)
    ).toBeNull();
    expect(findPreviousWorkout([], { ...current, name: '' })).toBeNull();
  });
});

describe('compareVolume', () => {
  test('delta and rounded percent', () => {
    expect(compareVolume(11000, 10000)).toEqual({ delta: 1000, percent: 10 });
    expect(compareVolume(9000, 10000)).toEqual({ delta: -1000, percent: -10 });
  });
  test('percent null when previous is 0', () => {
    expect(compareVolume(500, 0)).toEqual({ delta: 500, percent: null });
  });
});

describe('formatDuration', () => {
  test('minutes and hours', () => {
    expect(formatDuration(47 * 60000 + 30000)).toBe('47 min');
    expect(formatDuration(65 * 60000)).toBe('1 h 05 min');
    expect(formatDuration(20000)).toBe('<1 min');
  });
  test('null for missing/invalid', () => {
    expect(formatDuration(undefined)).toBeNull();
    expect(formatDuration(-5)).toBeNull();
    expect(formatDuration('x')).toBeNull();
  });
});

const cardio = (exercise, duration_sec, distance = null, distance_unit = null) => ({
  exercise, sets: 0, reps_per_set: [], weights_per_set: [], duration_sec, distance, distance_unit,
});
describe('convertDistance', () => {
  test('mi ↔ km, null for missing/invalid', () => {
    expect(convertDistance(1, 'mi', 'km')).toBeCloseTo(1.609344);
    expect(convertDistance('5', 'km', 'mi')).toBeCloseTo(3.10686);
    expect(convertDistance(2, 'km', 'km')).toBe(2);
    expect(convertDistance(null, 'km', 'mi')).toBeNull();
    expect(convertDistance(0, 'km', 'mi')).toBeNull();
    expect(convertDistance(3, null, 'mi')).toBeNull();
  });
});

describe('isCardioOnlyWorkout / compareCardio', () => {
  const w = (...performed_exercises) => ({ performed_exercises });
  test('cardio-only needs at least one entry, all cardio', () => {
    expect(isCardioOnlyWorkout(w(cardio(4, 600)))).toBe(true);
    expect(isCardioOnlyWorkout(w(cardio(4, 600), pe(1, [100])))).toBe(false);
    expect(isCardioOnlyWorkout(w())).toBe(false);
    expect(isCardioOnlyWorkout({ id: 1 })).toBe(false);
  });
  test('compares total duration and, when both have it, distance in the current unit', () => {
    expect(compareCardio(w(cardio(4, 1800, 5, 'km'), cardio(5, 600)), w(cardio(4, 1800, 3, 'mi')))).toEqual({
      duration: { delta: 600, percent: 33 },
      distance: { delta: expect.closeTo(5 - 4.828, 3), unit: 'km' },
    });
  });
  test('no distance comparison when either lacks a distance', () => {
    expect(compareCardio(w(cardio(4, 1200)), w(cardio(4, 1800, 3, 'mi')))).toEqual({
      duration: { delta: -600, percent: -33 },
      distance: null,
    });
    expect(compareCardio(w(cardio(4, 1200, 2, 'mi')), w(cardio(4, 1800))).distance).toBeNull();
  });
  test('null when either workout is not cardio-only (mixed → volume)', () => {
    expect(compareCardio(w(cardio(4, 1200), pe(1, [100])), w(cardio(4, 1800)))).toBeNull();
    expect(compareCardio(w(cardio(4, 1200)), w(pe(1, [100])))).toBeNull();
    expect(compareCardio(w(cardio(4, 1200)), { id: 3 })).toBeNull();
  });
});
