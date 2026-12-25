// The Consistency sheet's line of explanation and its bars (utils/consistency.js).
import { consistencyExplanation, weekBars } from '../consistency';

const week = (w, dayCount, goal = 3) => ({ week: w, dayCount, workoutCount: dayCount, goal });
const weeksOf = (days, goal) => days.map((d, i) => week(`2026-W${43 + i}`, d, goal)).concat(week('2026-W52', 1, goal));

describe('consistencyExplanation', () => {
  test('met every week since the Monday the run began', () => {
    expect(consistencyExplanation(weeksOf([1, 1, 1, 1, 3, 3, 4, 3, 3]), 3)).toMatch(/^Your goal is 3 days\. You have met it every week since Nov 16(, 2026)?\.$/);
  });

  test('the latest full week missed: how many of the last weeks met it', () => {
    expect(consistencyExplanation(weeksOf([1, 1, 1, 1, 3, 3, 3, 3, 0]), 3)).toBe('Your goal is 3 days. You met it in 4 of the last 9 weeks.');
  });

  test('each week is judged by the goal it had; a week without one is left out', () => {
    const weeks = [week('2026-W48', 5, null), week('2026-W49', 2, 2), week('2026-W50', 2, 2), week('2026-W51', 3, 3), week('2026-W52', 0, 3)];
    expect(consistencyExplanation(weeks, 3)).toMatch(/^Your goal is 3 days\. You have met it every week since Nov 30/);
  });

  test('Break weeks are skipped, never a miss', () => {
    const weeks = [week('2026-W49', 3), week('2026-W50', 3), { ...week('2026-W51', 0), onBreak: true }, week('2026-W52', 0)];
    expect(consistencyExplanation(weeks, 3)).toMatch(/You have met it every week since Nov 30/);
  });

  test('one day, and no full week with a goal yet', () => {
    expect(consistencyExplanation([week('2026-W52', 1, 1)], 1)).toBe('Your goal is 1 day.');
  });

  test('without a goal: the average in plain words', () => {
    expect(consistencyExplanation(weeksOf([1, 1, 1, 1, 3, 3, 3, 3, 2], null), null)).toMatch(/^No weekly goal\. You have trained 2 days every week since Nov 16(, 2026)?\.$/) // a run is dated; the average is the no-run line;
    expect(consistencyExplanation([week('2026-W52', 1, null)], null)).toBe('No weekly goal.');
  });
});

describe('weekBars', () => {
  test('the last 12 weeks, oldest first, the last one is the week in progress', () => {
    const bars = weekBars(weeksOf([0, 1, 2, 3, 3, 3, 3, 3, 3]).concat(week('2026-W53', 2), week('2027-W01', 1), week('2027-W02', 0), week('2027-W03', 1)));
    expect(bars).toHaveLength(12);
    expect(bars[0]).toEqual({ id: '2026-11-02', dayCount: 2, goal: 3, met: false, onBreak: false, current: false });
    expect(bars[11]).toMatchObject({ dayCount: 1, met: null, current: true });
  });
});

// A run the Progress row names ("3 days a week for 4 weeks") is always dated, in words that stay true.
describe('consistencyExplanation: since when a run holds', () => {
  const before = (days, goal) => days.map((d, i) => week(`2026-W${43 + i}`, d, goal));

  test('a goal set only now, the weeks before it had its days: met since the run began', () => {
    const weeks = before([1, 3, 3, 4, 3], null).concat(week('2026-W52', 1, 3));
    expect(consistencyExplanation(weeks, 3)).toMatch(/^Your goal is 3 days\. You have met it every week since Oct 26(, 2026)?\.$/);
  });

  test('a run under the goal says the days trained, not that the goal was met', () => {
    const weeks = before([1, 3, 3, 3], 4).concat(week('2026-W52', 1, 4));
    expect(consistencyExplanation(weeks, 4)).toMatch(/^Your goal is 4 days\. You have trained 3 days every week since Oct 26(, 2026)?\.$/);
  });

  test('a run above a goal set only now says the days trained', () => {
    const weeks = before([1, 4, 5, 4], null).concat(week('2026-W52', 1, 2));
    expect(consistencyExplanation(weeks, 2)).toMatch(/^Your goal is 2 days\. You have trained 4 days every week since Oct 26(, 2026)?\.$/);
  });

  test('without a goal a run says the days trained since its first Monday', () => {
    const weeks = before([1, 3, 3, 3], null).concat(week('2026-W52', 1, null));
    expect(consistencyExplanation(weeks, null)).toMatch(/^No weekly goal\. You have trained 3 days every week since Oct 26(, 2026)?\.$/);
  });

  test('no run: the line of before', () => {
    const weeks = before([3, 1, 2, 0], null).concat(week('2026-W52', 1, null));
    expect(consistencyExplanation(weeks, null)).toBe('No weekly goal. You averaged 1.5 days a week over the last 4 weeks.');
  });
});
