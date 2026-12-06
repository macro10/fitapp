import { formatAgo, exerciseSubtitle, buildExerciseSections } from '../exerciseList';

const now = new Date(2026, 11, 5, 12).getTime();
const daysBack = (n) => new Date(2026, 11, 5 - n, 9).getTime();

test('formatAgo gives compact labels', () => {
  expect(formatAgo(0, now)).toBe('');
  expect(formatAgo(daysBack(0), now)).toBe('Today');
  expect(formatAgo(daysBack(2), now)).toBe('2d');
  expect(formatAgo(daysBack(15), now)).toBe('2w');
  expect(formatAgo(daysBack(100), now)).toBe('3mo');
  expect(formatAgo(daysBack(800), now)).toBe('2y');
});

test('exerciseSubtitle joins muscle · equipment · last done, skipping blanks', () => {
  expect(exerciseSubtitle({ muscle_group: 'arms', equipment: 'barbell' }, daysBack(2), now)).toBe('Arms · Barbell · 2d');
  expect(exerciseSubtitle({ muscle_group: 'legs', equipment: null }, 0, now)).toBe('Legs');
});

const ex = [
  { id: 1, name: 'squat', muscle_group: 'legs' },
  { id: 2, name: 'Bench Press', muscle_group: 'chest' },
  { id: 3, name: 'Barbell Curl', muscle_group: 'arms' },
  { id: 4, name: 'Incline Bench', muscle_group: 'chest' },
];
const last = { 1: daysBack(5), 3: daysBack(1), 4: daysBack(3) };

test('recent is most-recent-first and capped; all is case-insensitive A–Z', () => {
  const { recent, all } = buildExerciseSections({ exercises: ex, lastCompletedMap: last, recentLimit: 2 });
  expect(recent.map((e) => e.id)).toEqual([3, 4]);
  expect(all.map((e) => e.name)).toEqual(['Barbell Curl', 'Bench Press', 'Incline Bench', 'squat']);
});

test('search and groups filter both sections', () => {
  const { recent, all } = buildExerciseSections({
    exercises: ex, search: ' bench ', groups: new Set(['chest']), lastCompletedMap: last,
  });
  expect(recent.map((e) => e.id)).toEqual([4]);
  expect(all.map((e) => e.id)).toEqual([2, 4]);
});
