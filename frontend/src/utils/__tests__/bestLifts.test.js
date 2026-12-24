// Words of the Best lifts card: one line per lift, the unit once in the header.
import { bestRowWords, bestValue, valueLegend } from '../bestLifts';

const set = (weight, reps, weight_unit = 'lb') => ({ weight, reps, weight_unit });

test('the legend names the unit once', () => {
  expect(valueLegend('lb')).toBe('lb × reps');
  expect(valueLegend('kg')).toBe('kg × reps');
});

describe('bestValue', () => {
  test('a lift: weight × reps without the unit, in the Weight Unit', () => {
    expect(bestValue({ set: set(285, 5) }, 'lb')).toBe('285 × 5');
    expect(bestValue({ set: set(225, 5) }, 'kg')).toBe('102.1 × 5');
    expect(bestValue({ set: set(100, 1, 'kg') }, 'kg')).toBe('100 × 1');
  });

  test('bodyweight: added weight with a plus, most reps in words', () => {
    expect(bestValue({ kind: 'added', set: set(35, 5) }, 'lb')).toBe('+35 × 5');
    expect(bestValue({ kind: 'reps', set: set(0, 22) }, 'lb')).toBe('22 reps');
    expect(bestValue({ kind: 'reps', set: set(0, 1) }, 'lb')).toBe('1 rep');
  });

  test('cardio: the distance with its own unit', () => {
    expect(bestValue({ entry: { distance: 3.5, distance_unit: 'mi', duration_sec: 1575 } }, 'kg')).toBe('3.5 mi');
  });
});

describe('bestRowWords', () => {
  beforeEach(() => jest.useFakeTimers().setSystemTime(new Date(2026, 11, 16, 9)));
  afterEach(() => jest.useRealTimers());
  const best = (exercise_name, more = {}) => ({ exercise_id: 1, exercise_name, set: set(205, 3), workout_day: '2026-12-15', ...more });

  test('a name that is already short has no second name', () => {
    expect(bestRowWords(best('Squat'), 'lb')).toEqual({ name: 'Squat', fullName: null, day: 'Yesterday', value: '205 × 3', pace: null });
  });

  test('a long name is shortened, the full one kept for the accessible name', () => {
    const words = bestRowWords(best('Barbell Bench Press - Medium Grip'), 'lb');
    expect(words.name).toBe('Bench Press');
    expect(words.fullName).toBe('Barbell Bench Press - Medium Grip');
  });

  test('a lift keeps its full name when another row would show the same short one', () => {
    const among = ['Barbell Bench Press', 'Dumbbell Bench Press'];
    expect(bestRowWords(best('Barbell Bench Press'), 'lb', among)).toMatchObject({ name: 'Barbell Bench Press', fullName: null });
    expect(bestRowWords(best('Dumbbell Bench Press'), 'lb', among)).toMatchObject({ name: 'Dumbbell Bench Press', fullName: null });
  });

  test('a custom exercise keeps the name as typed', () => {
    const mine = best('Barbell Bench Press - Medium Grip', { is_custom: true });
    expect(bestRowWords(mine, 'lb', [mine])).toMatchObject({ name: 'Barbell Bench Press - Medium Grip', fullName: null });
  });

  test('a catalog lift stays full beside a custom exercise that shows its short name', () => {
    const mine = best('Bench Press', { is_custom: true });
    const catalog = best('Dumbbell Bench Press', { exercise_id: 2, is_custom: false });
    expect(bestRowWords(catalog, 'lb', [mine, catalog])).toMatchObject({ name: 'Dumbbell Bench Press', fullName: null });
    expect(bestRowWords(mine, 'lb', [mine, catalog])).toMatchObject({ name: 'Bench Press', fullName: null });
  });

  test('cardio carries its pace, for the accessible name only', () => {
    const run = { exercise_id: 9, exercise_name: 'Run', entry: { distance: 3.5, distance_unit: 'mi', duration_sec: 1575 }, workout_day: '2026-12-01' };
    expect(bestRowWords(run, 'lb')).toEqual({ name: 'Run', fullName: null, day: 'Dec 1', value: '3.5 mi', pace: '7:30/mi' });
  });
});
