import { formatSessionSets, percentTable, plateStep } from '../exerciseDetail';

test('plate step is 0.5 in both units', () => {
  expect(plateStep('lb')).toBe(0.5);
  expect(plateStep('kg')).toBe(0.5);
});

test('% table: 100 to 50 in 5% steps, rounded to 0.5 lb', () => {
  const rows = percentTable(247, 'lb');
  expect(rows.map((r) => r.percent)).toEqual([100, 95, 90, 85, 80, 75, 70, 65, 60, 55, 50]);
  // 247, 234.65 → 234.5, 222.3 → 222.5, 123.5
  expect(rows[0].weight).toBe(247);
  expect(rows[1].weight).toBe(234.5);
  expect(rows[2].weight).toBe(222.5);
  expect(rows[10].weight).toBe(123.5);
});

test('% table in kg: converted from lb then rounded to 0.5 kg', () => {
  const rows = percentTable(225, 'kg'); // 102.06 kg
  expect(rows[0].weight).toBe(102);
  expect(rows[2].weight).toBe(92); // 91.85
  expect(rows[10].weight).toBe(51); // 51.03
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
