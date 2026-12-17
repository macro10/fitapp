import { gainText, groupByDay, headlineText, trainedText } from '../feed';

const headline = (kind, value, extra = {}) => ({
  exercise_id: 1, exercise_name: 'Bench Press', kind, value, unit: 'lb', gain: null, set: null, more_records: 0, ...extra,
});

test('groups by Workout Day, newest day first, keeping the Feed order within a day', () => {
  const items = [
    { workout_id: 1, workout_day: '2026-12-07' }, // done after travel: later moment, earlier day
    { workout_id: 2, workout_day: '2026-12-08' },
    { workout_id: 3, workout_day: '2026-12-07' },
    { workout_id: 4 },
  ];
  expect(groupByDay(items).map((g) => [g.day, g.items.map((i) => i.workout_id)])).toEqual([
    ['2026-12-08', [2]], ['2026-12-07', [1, 3]], ['', [4]],
  ]);
});

test('Crew moments join their day or get their own; with more pages to come, not below the last day loaded', () => {
  const items = [{ workout_id: 1, workout_day: '2026-12-08' }, { workout_id: 2, workout_day: '2026-12-04' }, { workout_id: 3 }];
  const moments = ['2026-12-08', '2026-12-05', '2026-11-27'].map((day) => ({ day }));
  const shown = (more) => groupByDay(items, moments, more).map((g) => [g.day, g.items.length, g.moments.map((m) => m.day)]);
  const loaded = [['2026-12-08', 1, ['2026-12-08']], ['2026-12-05', 0, ['2026-12-05']], ['2026-12-04', 1, []]];
  expect(shown(true)).toEqual([...loaded, ['', 1, []]]);
  expect(shown(false)).toEqual([...loaded, ['2026-11-27', 0, ['2026-11-27']], ['', 1, []]]);
});

test('several moments of one day keep their order', () => {
  const moments = [{ day: '2026-12-08', id: 1 }, { day: '2026-12-08', id: 2 }];
  expect(groupByDay([], moments).map((g) => g.moments.map((m) => m.id))).toEqual([[1, 2]]);
});

test.each([
  ['heaviest', 325, {}, 'lb', '325 lb', 'heaviest yet'],
  ['heaviest', 220.46, {}, 'kg', '100 kg', 'heaviest yet'],
  ['added', 25, {}, 'lb', 'BW + 25 lb', 'heaviest added weight yet'],
  ['reps', 12, { unit: 'reps' }, 'lb', '12 reps', 'most reps yet'],
  ['distance', 6.2, { unit: 'km' }, 'lb', '6.2 km', 'longest distance yet'],
  ['pace', 290, { unit: 'km' }, 'lb', '4:50/km', 'fastest pace yet'],
  ['e1rm', 234.3, { set: { weight: 185, reps: 8, weight_unit: 'lb', uses_body_weight: false } }, 'lb', '185 lb × 8', 'strongest yet'],
  ['e1rm', 234.3, { set: { weight: 100, reps: 8, weight_unit: 'kg', uses_body_weight: false } }, 'lb', '220.5 lb × 8', 'strongest yet'],
  ['e1rm', 234.3, { set: { weight: 25, reps: 8, weight_unit: 'lb', uses_body_weight: true } }, 'lb', '8 × BW + 25 lb', 'strongest yet'],
  ['e1rm', 234.3, { set: { weight: 0, reps: 8, weight_unit: 'lb', uses_body_weight: true } }, 'lb', '8 × BW', 'strongest yet'],
  ['e1rm', null, {}, 'lb', '', 'strongest yet'],
])('%s %s reads in plain words', (kind, value, extra, unit, shown, what) => {
  expect(headlineText(headline(kind, value, extra), unit)).toEqual({ value: shown, what });
});

test.each([
  ['heaviest', 10, 'lb', 'lb', '+10 lb'],
  ['added', 22.05, 'lb', 'kg', '+10 kg'],
  ['reps', 1, 'reps', 'lb', '+1 rep'],
  ['reps', 2, 'reps', 'lb', '+2 reps'],
  ['distance', 1.25, 'km', 'lb', '+1.25 km'],
  ['pace', 20, 'km', 'lb', '20 sec/km faster'],
  ['pace', 90, 'km', 'lb', '1:30/km faster'],
  ['pace', 0.3, 'km', 'lb', ''], // never a "0"
  ['heaviest', 0.01, 'lb', 'lb', ''],
  ['heaviest', null, 'lb', 'lb', ''],
  ['e1rm', 12, 'lb', 'lb', ''], // gained by the estimate, not by the set shown
])('gain of %s %s', (kind, gain, unit, shownUnit, text) => {
  expect(gainText(headline(kind, 100, { unit, gain }), shownUnit)).toBe(text);
});

test('what a workout trained, in words', () => {
  expect(trainedText({ main: ['back'], secondary: [] })).toBe('Trained back');
  expect(trainedText({ main: ['back', 'arms'], secondary: ['shoulders'] })).toBe('Trained back and arms, also shoulders');
  expect(trainedText({ main: ['chest', 'back', 'legs'], secondary: ['arms', 'core'] }))
    .toBe('Trained chest, back and legs, also arms and core');
  expect(trainedText({ main: [], secondary: [] })).toBe('');
  expect(trainedText(undefined)).toBe('');
});
