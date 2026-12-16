import { formatSessionSets, percentTable, plateStep, formatPrGain } from '../exerciseDetail';

test('plate step is 5 lb / 2.5 kg', () => {
  expect(plateStep('lb')).toBe(5);
  expect(plateStep('kg')).toBe(2.5);
});

test('% table: 100 to 50 in 5% steps, rounded to 5 lb', () => {
  const rows = percentTable(247, 'lb');
  expect(rows.map((r) => r.percent)).toEqual([100, 95, 90, 85, 80, 75, 70, 65, 60, 55, 50]);
  // 247 → 245, 234.65 → 235, 222.3 → 220, 123.5 → 125
  expect(rows[0].weight).toBe(245);
  expect(rows[1].weight).toBe(235);
  expect(rows[2].weight).toBe(220);
  expect(rows[10].weight).toBe(125);
});

test('% table in kg: converted from lb then rounded to 2.5 kg', () => {
  const rows = percentTable(225, 'kg'); // 102.06 kg
  expect(rows[0].weight).toBe(102.5);
  expect(rows[2].weight).toBe(92.5); // 91.85
  expect(rows[10].weight).toBe(50); // 51.03
});

test('% table empty without a positive 1RM', () => {
  expect(percentTable(null)).toEqual([]);
  expect(percentTable(0)).toEqual([]);
});

test('session sets: sets × reps @ weight, in the user unit', () => {
  const s = { sets: 4, reps_per_set: [8, 8, 8, 6], weights_per_set: [100, 100, 100, 110], weight_unit: 'kg' };
  expect(formatSessionSets(s, 'kg')).toBe('3 × 8 @ 100 kg, 1 × 6 @ 110 kg');
  expect(formatSessionSets({ ...s, weight_unit: 'lb', weights_per_set: [135, 135, 135, 135] }, 'lb')).toBe('3 × 8 @ 135 lb, 1 × 6 @ 135 lb');
  expect(formatSessionSets({ sets: 2, reps_per_set: [10, 10], weights_per_set: [0, 0] }, 'lb')).toBe('2 × 10');
});

test('PR values: weight converted from lb, distance and pace in their unit', () => {
  const { formatPrValue } = require('../exerciseDetail');
  expect(formatPrValue({ kind: 'e1rm', unit: 'lb' }, 225, 'kg')).toBe('102.1 kg');
  expect(formatPrValue({ kind: 'heaviest', unit: 'lb' }, 185, 'lb')).toBe('185 lb');
  expect(formatPrValue({ kind: 'distance', unit: 'mi' }, 3.1)).toBe('3.1 mi');
  expect(formatPrValue({ kind: 'pace', unit: 'km' }, 345)).toBe('5:45/km');
});

test('a PR never reads as a gain of 0, also where the server rounds a half the other way', () => {
  expect(formatPrGain({ kind: 'e1rm', value: 120.33, previous_best: 120.25, unit: 'lb' })).toBe('+0.1 lb');
  expect(formatPrGain({ kind: 'heaviest', value: 285, previous_best: 275, unit: 'lb' })).toBe('+10 lb');
});
