import {
  compareCardio,
  compareVolume,
  convertDistance,
  isCardioOnlyWorkout,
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
  test('in lb: a kg row is converted', () => {
    expect(topSetWeight({ ...pe(1, [100]), weight_unit: 'kg' })).toBeCloseTo(220.46, 2);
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

const cardio = (exercise, duration_sec, distance = null, distance_unit = null) => ({
  exercise, sets: 0, reps_per_set: [], weights_per_set: [], duration_sec, distance, distance_unit,
});
const cSession = (workout_id, duration_sec, distance = null, distance_unit = null) => ({
  workout_id, sets: 0, weights_per_set: [], duration_sec, distance, distance_unit,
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

describe('detectPRs (cardio)', () => {
  test('longest distance and fastest pace beat prior sessions', () => {
    const prs = detectPRs([cardio(4, 1800, 3.5, 'mi')], { 4: [cSession(1, 1800, 3.1, 'mi'), cSession(2, 1500, 2.5, 'mi')] }, 9);
    expect(prs).toEqual([
      { type: 'distance', exerciseId: 4, distance: 3.5, unit: 'mi', previousBest: 3.1 },
      { type: 'pace', exerciseId: 4, paceSec: 514, unit: 'mi', previousBest: 581 },
    ]);
  });
  test('never a PR for longest duration alone', () => {
    expect(detectPRs([cardio(4, 3600)], { 4: [cSession(1, 1800)] }, 9)).toEqual([]);
    expect(detectPRs([cardio(4, 3600, 3, 'mi')], { 4: [cSession(1, 1800, 3, 'mi')] }, 9)).toEqual([]);
  });
  test('mixed units are compared after converting', () => {
    // 5 km (3.107 mi) > 3 mi → distance PR in km; pace 30:00/5km = 6:00/km vs 27:00/3mi ≈ 5:35/km → no pace PR
    const prs = detectPRs([cardio(4, 1800, 5, 'km')], { 4: [cSession(1, 1620, 3, 'mi')] }, 9);
    expect(prs).toEqual([{ type: 'distance', exerciseId: 4, distance: 5, unit: 'km', previousBest: 4.83 }]);
    // 3 mi (4.83 km) < 5 km → no distance PR
    expect(detectPRs([cardio(4, 3000, 3, 'mi')], { 4: [cSession(1, 1800, 5, 'km')] }, 9)).toEqual([]);
  });
  test('no PR without a prior session, or without a prior distance', () => {
    expect(detectPRs([cardio(4, 1800, 3, 'mi')], { 4: [cSession(9, 1800, 3, 'mi')] }, 9)).toEqual([]);
    expect(detectPRs([cardio(4, 1800, 3, 'mi')], {}, 9)).toEqual([]);
    expect(detectPRs([cardio(4, 1800, 3, 'mi')], { 4: [cSession(1, 1200)] }, 9)).toEqual([]);
  });
  test('no PR when the gain vanishes at display precision', () => {
    // 3.11 mi = 5.005 km → shown 5.01 km, same as today
    expect(detectPRs([cardio(4, 1800, 5.01, 'km')], { 4: [cSession(1, 1800, 3.11, 'mi')] }, 9)
      .filter((p) => p.type === 'distance')).toEqual([]);
    // 580.2 s/mi vs 580.4 s/mi → both 9:40/mi
    expect(detectPRs([cardio(4, 1740.6, 3, 'mi')], { 4: [cSession(1, 1741.2, 3, 'mi')] }, 9)).toEqual([]);
  });
  test('two entries of one exercise: best distance and best pace across them', () => {
    const prs = detectPRs(
      [cardio(4, 500, 1, 'mi'), cardio(4, 2400, 4, 'mi')],
      { 4: [cSession(1, 1800, 3, 'mi')] },
      9
    );
    expect(prs.map((p) => [p.type, p.unit])).toEqual([['distance', 'mi'], ['pace', 'mi']]);
    expect(prs[0].distance).toBe(4);
    expect(prs[1].paceSec).toBe(500);
  });
  test('strength PRs unchanged alongside cardio', () => {
    const prs = detectPRs(
      [pe(1, [160]), cardio(4, 1800, 3, 'mi')],
      { 1: [session(5, [150])], 4: [cSession(5, 1800, 3, 'mi')] },
      9
    );
    expect(prs).toEqual([{ exerciseId: 1, weight: 160, previousBest: 150 }]);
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
