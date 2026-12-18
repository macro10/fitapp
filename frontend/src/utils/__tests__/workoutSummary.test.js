import { formatSetSummary, formatElapsed, setsVolume } from '../workoutSummary';

test('formatSetSummary shows set count and weight range', () => {
  expect(formatSetSummary([10, 8, 8, 6], [145, 155, 165, 160])).toBe('4 × 145–165');
});

test('formatSetSummary collapses a single weight', () => {
  expect(formatSetSummary([10, 10, 10], [50, 50, 50])).toBe('3 × 50');
  expect(formatSetSummary([5], [102.5])).toBe('1 × 102.5');
});

test('formatSetSummary handles bodyweight, empty and short weight arrays', () => {
  expect(formatSetSummary([12, 10], [0, 0])).toBe('2 sets');
  expect(formatSetSummary([12], [])).toBe('1 set');
  expect(formatSetSummary([], [])).toBe('');
  expect(formatSetSummary(undefined, undefined)).toBe('');
});

test('formatSetSummary only counts the first `sets` entries', () => {
  expect(formatSetSummary([10, 10, 10], [100, 120, 200], 2)).toBe('2 × 100–120');
});

test('formatElapsed formats minutes and hours', () => {
  expect(formatElapsed(0)).toBe('0:00');
  expect(formatElapsed(245000)).toBe('4:05');
  expect(formatElapsed((23 * 60 + 14) * 1000)).toBe('23:14');
  expect(formatElapsed((3600 + 2 * 60 + 9) * 1000)).toBe('1:02:09');
  expect(formatElapsed(-5000)).toBe('0:00');
  expect(formatElapsed(NaN)).toBe('0:00');
});

test('setsVolume sums reps × weight', () => {
  expect(setsVolume([{ reps: 10, weight: 100 }, { reps: 5, weight: 50 }])).toBe(1250);
  expect(setsVolume([])).toBe(0);
});

describe('cardio totals', () => {
  const { totalCardioSec, cardioCardText } = require('../workoutSummary');
  const w = (rows) => ({ performed_exercises: rows });
  const strength = { sets: 3, reps_per_set: [10, 10, 10], weights_per_set: [50, 50, 50], duration_sec: null };

  test('totalCardioSec sums cardio durations, ignoring strength rows', () => {
    expect(totalCardioSec([strength, { duration_sec: 600 }, { duration_sec: 1230 }])).toBe(1830);
    expect(totalCardioSec([strength])).toBe(0);
    expect(totalCardioSec(undefined)).toBe(0);
  });

  test('cardioCardText rounds total minutes, empty without cardio', () => {
    expect(cardioCardText(w([{ duration_sec: 1800 }]))).toBe('+ 30 min cardio');
    expect(cardioCardText(w([{ duration_sec: 600 }, { duration_sec: 1230 }]))).toBe('+ 31 min cardio');
    expect(cardioCardText(w([{ duration_sec: 20 }]))).toBe('+ 1 min cardio');
    expect(cardioCardText(w([strength]))).toBe('');
    expect(cardioCardText(w([]))).toBe('');
    expect(cardioCardText(undefined)).toBe('');
  });

  test('cardioCardText reads the summary list total when present', () => {
    expect(cardioCardText({ cardio_duration_sec: 2430 })).toBe('+ 41 min cardio');
    expect(cardioCardText({ cardio_duration_sec: 0 })).toBe('');
  });
});

test('setsVolume converts kg sets to lb', () => {
  expect(setsVolume([{ reps: 10, weight: 100 }], 'kg')).toBeCloseTo(2204.62, 2);
  expect(setsVolume([{ reps: 10, weight: 100 }])).toBe(1000);
  expect(setsVolume([], 'kg')).toBe(0);
});

test('formatSetSummary shows kg-entered sets in lb and lb sets in kg', () => {
  expect(formatSetSummary([5, 5], [100, 100], 2, 'lb', 'kg')).toBe('2 × 220.5');
  expect(formatSetSummary([5, 5], [135, 225], 2, 'kg', 'lb')).toBe('2 × 61.2–102.1');
});

test('formatSetSummary other: entered unit first, preference in parens when they differ', () => {
  expect(formatSetSummary([5, 5], [100, 100], 2, 'lb', 'kg', { other: true })).toBe('2 × 100 kg (220.5 lb)');
  expect(formatSetSummary([5, 5], [100, 110], 2, 'lb', 'kg', { other: true })).toBe('2 × 100–110 kg (220.5–242.5 lb)');
  expect(formatSetSummary([5], [10], 1, 'lb', 'kg', { other: true, bodyweight: true })).toBe('1 × BW + 10 kg (22 lb)');
  expect(formatSetSummary([5], [135], 1, 'lb', 'lb', { other: true })).toBe('1 × 135');
});
