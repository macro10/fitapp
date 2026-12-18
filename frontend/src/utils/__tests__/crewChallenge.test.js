import { challengeLines, challengeReachedText, challengeTitle, isOnCard, nextAmount, weekText } from '../crewChallenge';

const DAYS = {
  id: 9, kind: 'days', amount: 3, muscle_group: null, starts_on: '2026-12-14', members: 4, is_in: true, hidden: false,
  can_join: false, can_leave: true, can_take_back: false, progress: { done: 2, of: 4 }, your_days: 2,
};
const SETS = { ...DAYS, kind: 'sets', amount: 100, muscle_group: 'legs', progress: { done: 62, of: 100 }, your_days: null };
const OUT = { ...DAYS, is_in: false, can_join: true, can_leave: false, progress: null, your_days: null };
const THIS = '2026-12-14';
const LAST = '2026-12-07';

test('what it is', () => {
  expect(challengeTitle(DAYS)).toBe('Everyone trains 3 days');
  expect(challengeTitle({ ...DAYS, amount: 1 })).toBe('Everyone trains 1 day');
  expect(challengeTitle(SETS)).toBe('Together 100 leg sets');
  expect(challengeTitle({ ...SETS, muscle_group: 'shoulders' })).toBe('Together 100 shoulder sets');
  expect(challengeTitle({ ...SETS, muscle_group: 'chest' })).toBe('Together 100 chest sets');
});

test('reached, as the Feed says it', () => {
  const reached = (challenge) => challengeReachedText({ crew_name: 'Iron Crew', ...challenge });
  expect(reached({ kind: 'days', amount: 3, muscle_group: null })).toBe('Iron Crew: everyone trained 3 days');
  expect(reached({ kind: 'days', amount: 1, muscle_group: null })).toBe('Iron Crew: everyone trained 1 day');
  expect(reached({ kind: 'sets', amount: 100, muscle_group: 'legs' })).toBe('Iron Crew did 100 leg sets together');
});

test('days: how many made it and your own part, with the bar for yours', () => {
  expect(challengeLines(DAYS, THIS)).toEqual({ lines: ['2 of 4 made it', 'You: 2 of 3 days'], bar: 2 / 3 });
  expect(challengeLines({ ...DAYS, amount: 1, your_days: 0 }, THIS).lines[1]).toBe('You: 0 of 1 day');
});

test('more days than asked for fill the bar, no further', () => {
  expect(challengeLines({ ...DAYS, your_days: 5 }, THIS)).toEqual({ lines: ['2 of 4 made it', 'You made it'], bar: 1 });
});

test('while nobody has made it, it says how many are in instead of a zero', () => {
  const none = { ...DAYS, progress: { done: 0, of: 4 } };
  expect(challengeLines(none, THIS).lines[0]).toBe('4 are in');
  expect(challengeLines({ ...none, members: 1, progress: { done: 0, of: 1 } }, THIS).lines[0]).toBe("You're in");
});

test('sets: the total, capped bar', () => {
  expect(challengeLines(SETS, THIS)).toEqual({ lines: ['62 of 100'], bar: 0.62 });
  expect(challengeLines({ ...SETS, progress: { done: 130, of: 100 } }, THIS)).toEqual({ lines: ['130 of 100'], bar: 1 });
});

test('not in it: how many are in, no progress', () => {
  expect(challengeLines({ ...OUT, members: 3 }, THIS)).toEqual({ lines: ['3 are in'], bar: null });
  expect(challengeLines({ ...OUT, members: 1 }, THIS).lines).toEqual(['1 is in']);
});

test("next week's says when it starts, without progress", () => {
  expect(challengeLines(DAYS, LAST)).toEqual({ lines: ['Starts Monday', '4 are in'], bar: null });
});

test('on the card: the ones in it, and those who can still join and have not said Not now', () => {
  expect(isOnCard(DAYS)).toBe(true);
  expect(isOnCard(OUT)).toBe(true);
  expect(isOnCard({ ...OUT, hidden: true })).toBe(false);
  expect(isOnCard({ ...OUT, can_join: false })).toBe(false);
  expect(isOnCard(null)).toBe(false);
  expect(isOnCard(undefined)).toBe(false);
});

test('the stepper stays within what the server takes', () => {
  expect(nextAmount('days', 7, 1)).toBe(7);
  expect(nextAmount('days', 1, -1)).toBe(1);
  expect(nextAmount('days', 3, 1)).toBe(4);
  expect(nextAmount('sets', 10, -1)).toBe(10);
  expect(nextAmount('sets', 100, 1)).toBe(110);
  expect(nextAmount('sets', 200, 1)).toBe(250);
  expect(nextAmount('sets', 250, -1)).toBe(200);
  expect(nextAmount('sets', 200, -1)).toBe(190);
  expect(nextAmount('sets', 1000, 1)).toBe(1000);
});

test('which week it is for', () => {
  expect(weekText(THIS, THIS)).toBe('For this week. Workouts since Monday count.');
  expect(weekText('2026-12-21', THIS)).toMatch(/^For next week, from Monday, Dec 21/);
});
