import { percentTable, plateStep } from '../exerciseDetail';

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

test('PR values: weight converted from lb, distance and pace in their unit', () => {
  const { formatPrValue } = require('../exerciseDetail');
  expect(formatPrValue({ kind: 'e1rm', unit: 'lb' }, 225, 'kg')).toBe('102.1 kg');
  expect(formatPrValue({ kind: 'heaviest', unit: 'lb' }, 185, 'lb')).toBe('185 lb');
  expect(formatPrValue({ kind: 'distance', unit: 'mi' }, 3.1)).toBe('3.1 mi');
  expect(formatPrValue({ kind: 'pace', unit: 'km' }, 345)).toBe('5:45/km');
});

describe('Current Est. 1RM helpers (exercise-page 01)', () => {
  const { allTimeLine, compactPercents, currentE1rmNote, formatMonthYear } = require('../exerciseDetail');
  const best = { value: 180, unit: 'lb', set: { weight: 150, reps: 6, weight_unit: 'lb' }, workout_id: 5, workout_day: '2025-12-26' };
  const current = { value: 177, unit: 'lb', set: { weight: 140, reps: 8, weight_unit: 'lb' }, workout_id: 50, workout_day: '2026-12-15', basis: 'recent' };
  const now = new Date(2026, 11, 22);

  test('compactPercents: 100/90/80/70/60 with the full table\'s weights', () => {
    expect(compactPercents(177, 'lb')).toEqual([
      { percent: 100, weight: 177 }, { percent: 90, weight: 159.5 }, { percent: 80, weight: 141.5 },
      { percent: 70, weight: 124 }, { percent: 60, weight: 106 },
    ]);
    expect(compactPercents(0)).toEqual([]);
  });
  test('formatMonthYear', () => {
    expect(formatMonthYear('2025-12-26')).toBe('Dec 2025');
    expect(formatMonthYear('2026-01-01')).toBe('Jan 2026');
    expect(formatMonthYear(null)).toBe('');
    expect(formatMonthYear('nope')).toBe('');
  });
  test('allTimeLine: shown only when the all-time number visibly differs', () => {
    expect(allTimeLine(best, current, 'lb')).toBe('All-time 180 lb · Dec 2025');
    expect(allTimeLine(best, { ...current, value: 180 }, 'lb')).toBeNull();
    expect(allTimeLine(best, { ...current, value: 180.04 }, 'lb')).toBeNull();
    expect(allTimeLine(best, { ...current, value: 179.9 }, 'lb')).toMatch(/^All-time 180 lb/);
    expect(allTimeLine(null, current)).toBeNull();
    expect(allTimeLine(best, null)).toBeNull();
    expect(allTimeLine(best, current, 'kg')).toMatch(/^All-time [\d.]+ kg · Dec 2025$/);
  });
  test('currentE1rmNote: set and day; "Last trained" first when nothing is recent', () => {
    expect(currentE1rmNote(current, null, 'lb', now)).toBe('8 × 140 lb · Dec 15');
    expect(currentE1rmNote({ ...best, basis: 'latest' }, null, 'lb', now)).toBe('Last trained Dec 26, 2025 · 6 × 150 lb');
    expect(currentE1rmNote(null)).toBe('');
  });
});
