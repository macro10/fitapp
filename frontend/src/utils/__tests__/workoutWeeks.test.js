import {
  groupWorkoutsByWeek, weekHeaderText, relativeDay, formatElapsed, weekStart, weekActivity,
} from '../workoutWeeks';

// Local-time dates so tests don't depend on the machine's timezone.
const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min);
const iso = (...args) => at(...args).toISOString();
const day = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
// Saturday Dec 5 2026, noon
const NOW = at(2026, 12, 5);

describe('weekStart', () => {
  test('is the Monday of the week (Sunday belongs to the previous Monday)', () => {
    expect(weekStart(at(2026, 12, 5))).toEqual(at(2026, 11, 30, 0));
    expect(weekStart(at(2026, 12, 6, 23))).toEqual(at(2026, 11, 30, 0));
    expect(weekStart(at(2026, 11, 30, 0, 5))).toEqual(at(2026, 11, 30, 0));
  });
});

describe('groupWorkoutsByWeek', () => {
  const workouts = [
    { id: 1, date: iso(2026, 12, 3), workout_day: day(2026, 12, 3), total_volume: 14000 },
    { id: 2, date: iso(2026, 12, 5, 8), workout_day: day(2026, 12, 5), total_volume: 1900 },
    { id: 3, date: iso(2026, 11, 30, 7), workout_day: day(2026, 11, 30), total_volume: 6200 },
    { id: 4, date: iso(2026, 11, 29), workout_day: day(2026, 11, 29), total_volume: 5000 }, // Sunday → last week
    { id: 5, date: iso(2026, 11, 18), workout_day: day(2026, 11, 18), total_volume: '800.5' },
    { id: 6, date: iso(2025, 12, 30), workout_day: day(2025, 12, 30), total_volume: null },
    { id: 7, date: 'garbage', workout_day: 'garbage', total_volume: 99 },
  ];

  test('groups by Mon–Sun week, newest first, with count and volume', () => {
    const groups = groupWorkoutsByWeek(workouts, NOW);
    expect(groups.map((g) => g.label)).toEqual([
      'This week', 'Last week', 'Week of Nov 16', 'Week of Dec 29, 2025',
    ]);
    expect(groups[0].workouts.map((w) => w.id)).toEqual([2, 1, 3]);
    expect(groups[0].count).toBe(3);
    expect(groups[0].volume).toBe(22100);
    expect(groups[2].volume).toBe(800.5);
    expect(groups[3].volume).toBe(0);
  });

  test('header text', () => {
    const groups = groupWorkoutsByWeek(workouts, NOW);
    expect(weekHeaderText(groups[0])).toBe('This week · 3 workouts · 22.1k lb');
    expect(weekHeaderText(groups[0], 'kg')).toBe('This week · 3 workouts · 10.0k kg');
    expect(weekHeaderText(groups[1])).toBe('Last week · 1 workout · 5.0k lb');
  });

  test('empty / missing input', () => {
    expect(groupWorkoutsByWeek([], NOW)).toEqual([]);
    expect(groupWorkoutsByWeek(undefined, NOW)).toEqual([]);
  });
});

describe('relativeDay', () => {
  test.each([
    [day(2026, 12, 5), 'Today'],
    [day(2026, 12, 4), 'Yesterday'],
    [day(2026, 12, 3), 'Thu'],
    [day(2026, 11, 29), 'Sun'],
    [day(2026, 11, 28), 'Nov 28'],
    [day(2025, 11, 28), 'Nov 28, 2025'],
    [day(2026, 12, 6), 'Dec 6'], // future: a date, not 'Today'
  ])('%s → %s', (d, expected) => {
    expect(relativeDay(d, NOW)).toBe(expected);
  });
  test('invalid → empty', () => expect(relativeDay('nope', NOW)).toBe(''));
});

describe('formatElapsed', () => {
  test.each([
    [0, 'now'],
    [23 * 60e3, '23m'],
    [65 * 60e3, '1h 05m'],
    [3 * 86400e3 + 5, '3d'],
  ])('%d ms → %s', (ms, expected) => {
    expect(formatElapsed(new Date(NOW - ms).toISOString(), NOW)).toBe(expected);
  });
});

describe('home hero helpers', () => {
  const { greeting, muscleGroupsFromName } = require('../workoutWeeks');

  test('greeting follows the time of day', () => {
    expect(greeting(at(2026, 12, 5, 7))).toBe('Good morning');
    expect(greeting(at(2026, 12, 5, 12))).toBe('Good afternoon');
    expect(greeting(at(2026, 12, 5, 18))).toBe('Good evening');
  });

  test('weekActivity marks active days Mon–Sun and totals this/last week', () => {
    const a = weekActivity([
      { date: iso(2026, 12, 5, 8), workout_day: day(2026, 12, 5), total_volume: 1900 },   // Sat (today)
      { date: iso(2026, 12, 3), workout_day: day(2026, 12, 3), total_volume: 14000 },     // Thu
      { date: iso(2026, 12, 3, 18), workout_day: day(2026, 12, 3), total_volume: 100 },   // Thu again
      { date: iso(2026, 11, 30, 7), workout_day: day(2026, 11, 30), total_volume: 6200 },  // Mon
      { date: iso(2026, 11, 29), workout_day: day(2026, 11, 29), total_volume: 5000 },     // last week
      { date: iso(2026, 11, 18), workout_day: day(2026, 11, 18), total_volume: 800 },      // older
      { date: 'garbage', workout_day: 'garbage', total_volume: 99 },
    ], NOW);
    expect(a.count).toBe(4);
    expect(a.volume).toBe(22200);
    expect(a.lastCount).toBe(1);
    expect(a.days.map((d) => d.active)).toEqual([true, false, false, true, false, true, false]);
    expect(a.days.map((d) => d.isToday)).toEqual([false, false, false, false, false, true, false]);
    expect(a.days.map((d) => d.isFuture)).toEqual([false, false, false, false, false, false, true]);
  });

  test('muscleGroupsFromName reads groups out of auto-generated names', () => {
    expect(muscleGroupsFromName('Chest and Arms Workout')).toEqual(['chest', 'arms']);
    expect(muscleGroupsFromName('Leg Workout')).toEqual(['legs']);
    expect(muscleGroupsFromName('Morning session')).toEqual([]);
    expect(muscleGroupsFromName(null)).toEqual([]);
  });

  test('workoutHasCardio: cardio row or "Cardio" in the name', () => {
    const { workoutHasCardio } = require('../workoutWeeks');
    expect(workoutHasCardio({ name: 'Cardio Workout', performed_exercises: [] })).toBe(true);
    expect(workoutHasCardio({ name: 'Chest Workout', performed_exercises: [{ duration_sec: 600 }] })).toBe(true);
    expect(workoutHasCardio({ name: 'Chest Workout', performed_exercises: [{ sets: 3, duration_sec: null }] })).toBe(false);
    expect(workoutHasCardio({ name: 'Leg Workout' })).toBe(false);
    expect(workoutHasCardio({ name: 'Chest Workout', cardio_duration_sec: 600 })).toBe(true);
    expect(workoutHasCardio({ name: 'Chest Workout', cardio_duration_sec: 0 })).toBe(false);
    expect(workoutHasCardio(null)).toBe(false);
  });
});

describe('a workout done in another time zone', () => {
  // Saved Monday 7 AM in Makassar: still Sunday in UTC and New York
  const monday = { id: 1, date: '2026-11-29T23:00:00Z', workout_day: '2026-11-30', total_volume: 500 };
  // Saved later, but on the Sunday, after flying to New York
  const sunday = { id: 2, date: '2026-11-30T02:00:00Z', workout_day: '2026-11-29', total_volume: 100 };

  test('is grouped by its Workout Day, weeks newest first', () => {
    expect(groupWorkoutsByWeek([monday, sunday], NOW).map((g) => [g.key, g.workouts.map((w) => w.id)]))
      .toEqual([['2026-11-30', [1]], ['2026-11-23', [2]]]);
  });

  test('marks its Workout Day in the Home hero', () => {
    const { count, lastCount, days } = weekActivity([monday, sunday], NOW);
    expect([count, lastCount, days[0].active, days[6].active]).toEqual([1, 1, true, false]);
  });
});
