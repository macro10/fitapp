import { lastTimeSummary } from '../sessionHistory';

const session = (reps, weights, extra = {}) => ({
  id: 1, workout_day: '2025-11-28', sets: reps.length, reps_per_set: reps, weights_per_set: weights, weight_unit: 'lb', ...extra,
});
const plain = (text) => text.replace(/\u00a0/g, ' ');

test('one weight: reps and the weight said once, in the asked unit', () => {
  const lb = lastTimeSummary(session([8, 8, 8], [195, 195, 195]), 'lb');
  expect(lb.reps).toEqual([8, 8, 8]);
  expect(plain(lb.weight)).toBe('@ 195 lb');
  expect(lb.spoken).toBe('8, 8, 8 at 195 lb');
  expect(plain(lastTimeSummary(session([5], [100], { weight_unit: 'kg' }), 'kg').weight)).toBe('@ 100 kg');
});

test('mixed weights: one compact line, no pills', () => {
  const mixed = lastTimeSummary(session([8, 8, 6], [195, 195, 185]), 'lb');
  expect(mixed.reps).toBeNull();
  expect(plain(mixed.line)).toBe('8 · 8 @ 195 · 6 @ 185 lb');
});

test('Bodyweight Exercise: added weight after BW, body weight alone is "@ BW"', () => {
  const pullUp = { id: 5, name: 'Pull-Up', body_weight_share: 100 };
  const used = { body_weight_used: 195, body_weight_used_unit: 'lb' };
  expect(plain(lastTimeSummary(session([10, 8], [25, 25], used), 'lb', pullUp).weight)).toBe('@ BW + 25 lb');
  const alone = lastTimeSummary(session([10, 8], [0, 0], used), 'lb', pullUp);
  expect(plain(alone.weight)).toBe('@ BW');
  expect(alone.spoken).toBe('10, 8 at BW');
});

test('no weight logged: pills only; no sets: nothing', () => {
  expect(lastTimeSummary(session([12, 12], [0, 0]), 'lb')).toMatchObject({ reps: [12, 12], weight: '' });
  expect(lastTimeSummary(session([], []), 'lb')).toBeNull();
  expect(lastTimeSummary(null, 'lb')).toBeNull();
});
