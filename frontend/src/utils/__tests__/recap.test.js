import { leadLine, recapDays, recapStats, weekDates } from '../recap';

const record = { kind: 'heaviest', exercise_name: 'Bench Press', value: 225, previous_best: 215, unit: 'lb', set: null };
const recap = (over = {}) => ({
  starts_on: '2026-12-07', ends_on: '2026-12-13', workout_days: ['2026-12-07', '2026-12-09'],
  sets: { value: 42, usual: 38.4 }, volume: { value: 14000, usual: null }, cardio_seconds: { value: 0, usual: null }, ...over,
});

test('the dates of a week, with the year only when it is another one', () => {
  const now = new Date(2026, 11, 18);
  expect(weekDates('2026-12-14', now)).toBe('Dec 14–20');
  expect(weekDates('2026-11-30', now)).toBe('Nov 30–Dec 6');
  expect(weekDates('2025-12-15', now)).toBe('Dec 15–21, 2025');
});

test('the lead in one line', () => {
  expect(leadLine({ kind: 'record', record }, 'lb')).toBe('Bench Press: 225 lb, heaviest yet');
  expect(leadLine({ kind: 'habit_goal', days_per_week: 3 }, 'lb')).toBe('You hit your goal of 3 days');
  expect(leadLine({ kind: 'habit_goal', days_per_week: 1 }, 'lb')).toBe('You hit your goal of 1 day');
  expect(leadLine({ kind: 'days', trained_days: 1 }, 'lb')).toBe('1 day trained');
  const goal = { exercise_name: 'Bench Press', weight: '225.00', weight_unit: 'lb', reps: 5, is_bodyweight: false };
  expect(leadLine({ kind: 'goal_reached', goal }, 'lb')).toBe('Goal reached: Bench Press 225 lb × 5');
});

test('"usually" only when given, and nothing for what there was none of', () => {
  expect(recapStats(recap(), 'lb')).toEqual([
    { label: 'Sets', value: '42', usual: '38' },
    { label: 'Volume', value: '14,000 lb', usual: null },
  ]);
  const cardio = recapStats(recap({ cardio_seconds: { value: 3900, usual: 1800 } }), 'lb')[2];
  expect(cardio).toEqual({ label: 'Cardio', value: '1 h 05 min', usual: '30 min' });
});

test('the days of a past week have no today and nothing still to come', () => {
  const days = recapDays(recap(), new Date(2026, 11, 18));
  expect(days.map((d) => d.active)).toEqual([true, false, true, false, false, false, false]);
  expect(days.some((d) => d.isToday || d.isFuture)).toBe(false);
  expect(recapDays(recap(), new Date(2026, 11, 9))[2].isToday).toBe(true);
});
