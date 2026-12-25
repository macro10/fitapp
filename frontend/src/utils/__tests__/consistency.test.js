import { consistencySentence, markBreak } from '../consistency';
import { heroWords } from '../habitGoal';

// weekly-frequency rows, oldest first; the last one is the current week
const weeks = (counts, goal = null) => counts.map((c, i) => (
  typeof c === 'object' ? { week: `2026-W${10 + i}`, goal, ...c } : { week: `2026-W${10 + i}`, dayCount: c, goal }
));
const onBreak = { dayCount: 0, onBreak: true };

describe('consistencySentence', () => {
  test('a run of full weeks plus the current week that already reached the count', () => {
    expect(consistencySentence(weeks([1, 3, 3, 3, 3, 3, 3, 3], 3))).toBe('3 days a week for 7 weeks');
  });
  test('the current week does not count before it reached the count, and never breaks the run', () => {
    expect(consistencySentence(weeks([1, 3, 3, 3, 1], 3))).toBe('3 days a week for 3 weeks');
  });
  test('weeks above the goal still reach it', () => {
    expect(consistencySentence(weeks([3, 5, 4, 0], 3))).toBe('3 days a week for 3 weeks');
  });
  test('without a goal: equal weeks', () => {
    expect(consistencySentence(weeks([2, 2, 2, 0]))).toBe('2 days a week for 3 weeks');
  });
  test('goal not reached: the run is on the count they did reach', () => {
    expect(consistencySentence(weeks([2, 2, 1], 3))).toBe('2 days a week for 2 weeks');
  });
  test('singular day', () => {
    expect(consistencySentence(weeks([1, 1, 1, 0]))).toBe('1 day a week for 3 weeks');
  });
  test('a broken run of one week falls back to the average of the last 8 full weeks', () => {
    expect(consistencySentence(weeks([7, 7, 3, 1, 3, 1, 3, 1, 2, 0, 3, 0]))).toBe('Averaging 2 days a week');
    expect(consistencySentence(weeks([2, 0, 2, 0, 1, 0]))).toBe('Averaging 1 day a week');
  });
  test('the unfinished current week never lowers the count named', () => {
    expect(consistencySentence(weeks([4, 4, 4, 4, 1], 4))).toBe('4 days a week for 4 weeks');
    expect(consistencySentence(weeks([4, 4, 4, 4, 1]))).toBe('4 days a week for 4 weeks');
  });
  test('the current week joins the run once it has reached the count named', () => {
    expect(consistencySentence(weeks([4, 4, 4, 4, 4], 4))).toBe('4 days a week for 5 weeks');
  });
  test('with a goal the count named is the goal, also when weeks went over it', () => {
    expect(consistencySentence(weeks([3, 5, 4], 3))).toBe('3 days a week for 3 weeks');
    expect(consistencySentence(weeks([4, 5, 4, 4, 0], 4))).toBe('4 days a week for 4 weeks');
  });
  test('a latest full week above the weeks before it is a run of one: the average', () => {
    expect(consistencySentence(weeks([2, 3, 2]))).toBe('Averaging 3 days a week');
    expect(consistencySentence(weeks([2, 2, 3, 1], 4))).toBe('Averaging 2 days a week'); // goal never met
    expect(consistencySentence(weeks([3, 3, 2, 0]))).toBe('2 days a week for 3 weeks'); // weeks above the count stay in
  });
  test('a zero week breaks the run', () => {
    expect(consistencySentence(weeks([3, 0, 3, 2, 1]))).toBe('2 days a week for 2 weeks');
    expect(consistencySentence(weeks([4, 4, 0, 4, 1], 4))).toBe('Averaging 3 days a week');
  });
  test('one full week and a current week that reached it make a run of 2', () => {
    expect(consistencySentence(weeks([3, 3], 3))).toBe('3 days a week for 2 weeks');
  });
  test('Break weeks are skipped and do not break a run', () => {
    expect(consistencySentence(weeks([3, 3, onBreak, onBreak, 3, 1], 3))).toBe('3 days a week for 3 weeks');
    expect(consistencySentence(weeks([3, 3, 3, onBreak], 3))).toBe('3 days a week for 3 weeks');
  });
  test('Break weeks stay out of the average', () => {
    expect(consistencySentence(weeks([4, onBreak, 2, 0, 0]))).toBe('Averaging 2 days a week');
  });
  test('a very low average is not rounded to zero', () => {
    expect(consistencySentence(weeks([1, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe('Averaging under 1 day a week');
  });
  test('no data', () => {
    expect(consistencySentence()).toBeNull();
    expect(consistencySentence([])).toBeNull();
    expect(consistencySentence(weeks([2]))).toBeNull(); // only the week in progress
    expect(consistencySentence(weeks([0, 0, 0, 0]))).toBeNull();
  });
});

describe('heroWords', () => {
  const goal = (status, done, streak) => ({ days_per_week: 3, week: { status, done }, streak });
  test('count and streak', () => {
    expect(heroWords(goal('done', 3, { current: 1 }), [])).toEqual({ title: 'Done', line: '3 of 3 days · 1 week in a row' });
    expect(heroWords(goal('on_track', 1, { current: 4 }), [])).toEqual({ title: 'On track', line: '1 of 3 days · 4 weeks in a row' });
  });
  test('no streak: the count alone', () => {
    expect(heroWords(goal('last_chance', 2, { current: 0 }), []).line).toBe('2 of 3 days');
    expect(heroWords(goal('missed', 1, null), [])).toEqual({ title: null, line: '1 of 3 days' });
    expect(heroWords({ days_per_week: 1, week: { status: 'on_track', done: 0 }, streak: null }, []).line).toBe('0 of 1 day');
  });
  test('a Break keeps its own line', () => {
    const g = { ...goal('break', 0, { current: 5 }), break: { ends_on: '2026-12-13' } };
    expect(heroWords(g, [])).toEqual({ title: 'On a break', line: expect.stringMatching(/^Back Monday, /) });
  });
});

describe('markBreak', () => {
  const rows = ['2026-W49', '2026-W50', '2026-W51'].map((week) => ({ week, dayCount: 3, goal: 3 })); // Mondays Nov 30, Dec 7, Dec 14
  test('marks the weeks inside the Break, by their Monday', () => {
    expect(markBreak(rows, { starts_on: '2026-12-07', ends_on: '2026-12-13' }).map((w) => Boolean(w.onBreak))).toEqual([false, true, false]);
    expect(markBreak(rows, { starts_on: '2026-12-07', ends_on: '2026-12-20' }).map((w) => Boolean(w.onBreak))).toEqual([false, true, true]);
  });
  test('a coming Break or none changes nothing', () => {
    expect(markBreak(rows, { starts_on: '2026-12-21', ends_on: '2026-12-27' })).toEqual(rows);
    expect(markBreak(rows, null)).toBe(rows);
  });
});

describe('consistencySentence: the count is the latest full week', () => {
  test('an older, lower week does not name the count', () => {
    expect(consistencySentence(weeks([1, 3, 3, 3, 3, 3, 3, 3, 3, 3, 0]))).toBe('3 days a week for 9 weeks');
  });
  test('with a goal that the latest full week met, the count is the goal', () => {
    expect(consistencySentence(weeks([4, 5, 4, 4, 0], 4))).toBe('4 days a week for 4 weeks');
  });
  test('a run of one week reads as the average', () => {
    expect(consistencySentence(weeks([3, 2, 4, 0], 3))).toBe('Averaging 3 days a week');
  });
  test('the current week adds one once it has the count', () => {
    expect(consistencySentence(weeks([4, 4, 4, 4, 1]))).toBe('4 days a week for 4 weeks');
    expect(consistencySentence(weeks([4, 4, 4, 4, 4]))).toBe('4 days a week for 5 weeks');
  });
  test('a latest full week without a day reads as the average', () => {
    expect(consistencySentence(weeks([3, 3, 0, 1]))).toBe('Averaging 2 days a week');
  });
});
