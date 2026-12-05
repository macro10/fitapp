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
