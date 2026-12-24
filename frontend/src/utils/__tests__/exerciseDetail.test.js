import { linkSessionRows, percentTable, plateStep } from '../exerciseDetail';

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

test('% table in kg: converted from lb, 100% exact, the rest rounded to 0.5 kg', () => {
  const rows = percentTable(225, 'kg'); // 102.06 kg
  expect(rows[0].weight).toBe(102.1); // 100% is the headline number itself (0.1), never re-rounded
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
  const { allTimeLine, compactPercents, formatMonthYear } = require('../exerciseDetail');
  const best = { value: 180, unit: 'lb', set: { weight: 150, reps: 6, weight_unit: 'lb' }, workout_id: 5, workout_day: '2025-12-26' };
  const current = { value: 177, unit: 'lb', set: { weight: 140, reps: 8, weight_unit: 'lb' }, workout_id: 50, workout_day: '2026-12-15', basis: 'recent' };
  const now = new Date(2026, 11, 22);

  test('compactPercents: 90/80/70/60 (the headline is the 100%) with the full table\'s weights', () => {
    expect(compactPercents(177, 'lb')).toEqual([
      { percent: 90, weight: 159.5 }, { percent: 80, weight: 141.5 },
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
});

describe('linkSessionRows (exercise-page 03)', () => {
  const sessions = [{ id: 501, workout_id: 50 }, { id: 401, workout_id: 40 }];
  const rows = [
    { id: 501, metrics: { top: 100 } },
    { id: 401, metrics: { top: 140 } },
  ];
  const series = [{ workout_id: 40, value: 177.33 }];

  test('each row opens its workout; the right number is that session\'s Est. 1RM, else its top set', () => {
    const out = linkSessionRows(rows, sessions, { series, seriesUnit: 'lb', unit: 'lb' });
    expect(out.map((r) => r.to)).toEqual(['/workouts/50', '/workouts/40']);
    expect(out[0].value).toMatch(/^Top 100\slb$/); // no eligible set in that session
    expect(out[0].valueLabel).toBeUndefined();
    // card-text 04: the number alone; its name is the column header (and the row's accessible name)
    expect(out[1].value).toMatch(/^177\.3\slb$/);
    expect(out[1].valueLabel).toBe('Est. 1RM');
  });

  test('Est. 1RM is converted from the series unit to the preference', () => {
    const [, row] = linkSessionRows(rows, sessions, { series, seriesUnit: 'lb', unit: 'kg' });
    expect(row.value).toMatch(/^80\.4\skg$/);
    expect(row.valueLabel).toBe('Est. 1RM');
  });

  test('cardio rows with a distance as value: the detail is duration and pace, the distance is there once', () => {
    const run = [{ id: 601, workout_id: 60, duration_sec: 1680, distance: '3.8', distance_unit: 'km' }];
    const [row] = linkSessionRows([{ id: 601, value: '3.8 km', detail: '28:00 · 3.8 km · 7:22/km' }], run, { cardio: true });
    expect(row).toMatchObject({ value: '3.8 km', detail: '28:00 · 7:22/km', to: '/workouts/60' });
    // no distance: no value, the duration stays the detail
    const [timed] = linkSessionRows([{ id: 601, detail: '28:00' }], [{ id: 601, workout_id: 60, duration_sec: 1680 }], { cardio: true });
    expect(timed.detail).toBe('28:00');
  });

  test('cardio row with a distance but no duration: the distance is the value only, not the detail too', () => {
    const [row] = linkSessionRows([{ id: 601, value: '3.8 km', detail: '3.8 km' }],
      [{ id: 601, workout_id: 60, duration_sec: null, distance: '3.80', distance_unit: 'km' }], { cardio: true });
    expect(row).toMatchObject({ value: '3.8 km', detail: '', to: '/workouts/60' });
  });

  test('cardio rows keep their value and only gain the link', () => {
    const [row] = linkSessionRows([{ id: 501, value: '5 km' }], sessions, { cardio: true });
    expect(row).toEqual({ id: 501, value: '5 km', to: '/workouts/50' });
  });

  test('two rows of the exercise in one workout: only the first is labelled, both open it', () => {
    const twice = [{ id: 401, workout_id: 40 }, { id: 402, workout_id: 40 }];
    const out = linkSessionRows([{ id: 401, metrics: { top: 140 } }, { id: 402, metrics: { top: 120 } }], twice, { series });
    expect(out.map((r) => r.to)).toEqual(['/workouts/40', '/workouts/40']);
    expect(out[0].value).toMatch(/^177\.3\slb$/);
    expect(out[0].valueLabel).toBe('Est. 1RM');
    expect(out[1].value).toBeNull();
    expect(out[1].valueLabel).toBeUndefined();
  });

  test('a row without a known session or weight stays unlinked and unlabelled', () => {
    const [row] = linkSessionRows([{ id: 9, metrics: {} }], sessions, {});
    expect(row.to).toBeUndefined();
    expect(row.value).toBeNull();
  });
});
