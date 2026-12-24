// Weekly goal card: a headline and one line of at most four words per Week Status.
import { weekWords } from '../habitGoal';

beforeEach(() => jest.useFakeTimers().setSystemTime(new Date(2026, 11, 16, 9)));
afterEach(() => jest.useRealTimers());

const goal = (status, done, days_per_week = 3, more = {}) => ({ days_per_week, week: { status, done }, ...more });
// Mon..Sun of a week whose today is `today` (0 = Monday); `active` = the days trained
const week = (today, active = []) =>
  Array.from({ length: 7 }, (_, i) => ({ active: active.includes(i), isToday: i === today, isFuture: i > today }));
const WEDNESDAY = week(2, [0]);

test('done: the days trained', () => {
  expect(weekWords(goal('done', 3), WEDNESDAY)).toEqual({ title: 'Done', line: '3 days trained' });
  expect(weekWords(goal('done', 1, 1), WEDNESDAY)).toEqual({ title: 'Done', line: '1 day trained' });
});

test('on track and last chance: what is left, by Sunday', () => {
  expect(weekWords(goal('on_track', 1), WEDNESDAY)).toEqual({ title: 'On track', line: '2 more by Sunday' });
  expect(weekWords(goal('last_chance', 1), week(5, [0]))).toEqual({ title: 'Last chance', line: '2 more by Sunday' });
});

test('only today left: "today", unless today is already trained', () => {
  expect(weekWords(goal('last_chance', 2), week(6, [0, 1]))).toEqual({ title: 'Last chance', line: '1 more today' });
  expect(weekWords(goal('on_track', 2), week(5, [0, 5]))).toEqual({ title: 'On track', line: '1 more by Sunday' });
});

test('a Break: the Monday training starts again', () => {
  const onBreak = goal('break', 0, 3, { break: { id: 1, starts_on: '2026-12-14', ends_on: '2026-12-27', weeks: 2 } });
  expect(weekWords(onBreak, WEDNESDAY)).toEqual({ title: 'On a break', line: 'Back Monday, Dec 28' });
});

test('a missed week, or no status: no headline, only the count', () => {
  expect(weekWords(goal('missed', 1), WEDNESDAY)).toEqual({ title: null, line: '1 of 3 days' });
  expect(weekWords(goal(null, 0, 1), WEDNESDAY)).toEqual({ title: null, line: '0 of 1 day' });
});

test('the supporting line never has more than four words', () => {
  const cases = [
    goal('done', 7, 7), goal('on_track', 0, 7), goal('last_chance', 6, 7), goal('missed', 0, 7), goal(null, 0, 7),
    goal('break', 0, 3, { break: { ends_on: '2026-12-27' } }),
  ];
  cases.forEach((g) => expect(weekWords(g, WEDNESDAY).line.split(' ').length).toBeLessThanOrEqual(4));
});
