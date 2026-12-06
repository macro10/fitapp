import {
  compareVolume,
  detectPRs,
  findPreviousWorkout,
  formatDuration,
  topSetWeight,
} from '../finishSummary';

const pe = (exercise, weights, sets = weights.length) => ({
  exercise,
  sets,
  reps_per_set: weights.map(() => 5),
  weights_per_set: weights,
});
const session = (workout_id, weights) => ({ workout_id, sets: weights.length, weights_per_set: weights });

describe('topSetWeight', () => {
  test('max over logged sets only', () => {
    expect(topSetWeight(pe(1, [100, 120, 200], 2))).toBe(120);
  });
  test('0 with no sets', () => {
    expect(topSetWeight(pe(1, []))).toBe(0);
    expect(topSetWeight(null)).toBe(0);
  });
});

describe('detectPRs', () => {
  test('top set above prior max is a PR', () => {
    const prs = detectPRs([pe(1, [135, 155])], { 1: [session(5, [145]), session(4, [150])] }, 9);
    expect(prs).toEqual([{ exerciseId: 1, weight: 155, previousBest: 150 }]);
  });

  test('equal to or below prior max is not a PR', () => {
    expect(detectPRs([pe(1, [150])], { 1: [session(4, [150])] }, 9)).toEqual([]);
    expect(detectPRs([pe(1, [140])], { 1: [session(4, [150])] }, 9)).toEqual([]);
  });

  test('ignores the saved workout itself in history', () => {
    expect(detectPRs([pe(1, [200])], { 1: [session(9, [200])] }, 9)).toEqual([]);
    expect(detectPRs([pe(1, [200])], { 1: [session(9, [200]), session(3, [180])] }, 9)).toEqual([
      { exerciseId: 1, weight: 200, previousBest: 180 },
    ]);
  });

  test('with a workout date, only earlier sessions count as prior', () => {
    const hist = { 1: [
      { workout_id: 12, date: '2026-12-08T10:00:00Z', sets: 1, weights_per_set: [220] },
      { workout_id: 3, date: '2026-11-20T10:00:00Z', sets: 1, weights_per_set: [180] },
    ] };
    expect(detectPRs([pe(1, [200])], hist, 9, '2026-12-01T10:00:00Z')).toEqual([
      { exerciseId: 1, weight: 200, previousBest: 180 },
    ]);
    expect(detectPRs([pe(1, [200])], hist, 9)).toEqual([]);
  });

  test('first time doing an exercise or missing history is not a PR', () => {
    expect(detectPRs([pe(1, [100])], { 1: [] }, 9)).toEqual([]);
    expect(detectPRs([pe(1, [100])], {}, 9)).toEqual([]);
  });

  test('nested exercise objects; repeated exercise counts once with its best set', () => {
    const prs = detectPRs(
      [pe({ id: 2, name: 'Squat' }, [200]), pe({ id: 2, name: 'Squat' }, [230]), pe(1, [100])],
      { 1: [session(1, [90])], 2: [session(1, [225])] },
      9
    );
    expect(prs).toEqual([
      { exerciseId: 2, weight: 230, previousBest: 225 },
      { exerciseId: 1, weight: 100, previousBest: 90 },
    ]);
  });

  test('bodyweight (0 lb) sets are never PRs', () => {
    expect(detectPRs([pe(1, [0])], { 1: [session(1, [0])] }, 9)).toEqual([]);
  });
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
