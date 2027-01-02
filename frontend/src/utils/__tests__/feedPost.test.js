import { gainWords, postTime, splitValue, isLine } from '../feedPost';

const now = new Date(2026, 11, 30, 18, 0); // a Wednesday
const at = (...time) => new Date(2026, 11, ...time).toISOString();

describe('postTime', () => {
  test.each([
    ['just now', at(30, 17, 59, 30)],
    ['1 min ago', at(30, 17, 59)],
    ['12 min ago', at(30, 17, 48)],
    ['1 h ago', at(30, 16, 59)],
    ['5 h ago', at(30, 13, 0)],
    ['just now', at(30, 18, 2)], // the phone's clock is behind
  ])('today: %s', (text, saved_at) => {
    expect(postTime({ workout_day: '2026-12-30', saved_at }, now)).toBe(text);
  });

  test('today, but saved on another day, or by an older server: the day only', () => {
    expect(postTime({ workout_day: '2026-12-30', saved_at: at(29, 23, 0) }, now)).toBe('today');
    expect(postTime({ workout_day: '2026-12-30' }, now)).toBe('today');
    expect(postTime({ workout_day: '2026-12-30', saved_at: 'x' }, now)).toBe('today');
  });

  test('without a saved_at (not fresh): the Workout Day words', () => {
    expect(postTime({ workout_day: '2026-12-30', saved_at: null }, now)).toBe('today');
    expect(postTime({ workout_day: '2026-12-29', saved_at: null }, now)).toBe('yesterday');
    expect(postTime({ workout_day: '2026-12-27', saved_at: null }, now)).toBe('Sunday');
  });

  test('saved_at rounded down to the minute: "just now", then minutes', () => {
    const saved_at = at(30, 18, 0, 0); // saved at 18:00:40
    const seen = (min, sec) => postTime({ workout_day: '2026-12-30', saved_at }, new Date(2026, 11, 30, 18, min, sec));
    expect(seen(0, 41)).toBe('just now');
    expect(seen(1, 5)).toBe('1 min ago');
  });

  test('older ones by Workout Day, whenever they were saved', () => {
    expect(postTime({ workout_day: '2026-12-29', saved_at: at(30, 17, 0) }, now)).toBe('yesterday');
    expect(postTime({ workout_day: '2026-12-27' }, now)).toBe('Sunday');
    expect(postTime({ workout_day: '2026-12-01' }, now)).toBe('Dec 1');
    expect(postTime({}, now)).toBe('');
  });
});

test.each([
  ['275 lb × 5', '275', 'lb × 5'],
  ['102.5 kg', '102.5', 'kg'],
  ['10 × BW + 25 lb', '10', '× BW + 25 lb'],
  ['BW + 25 lb', 'BW + 25', 'lb'],
  ['24:10', '24:10', ''],
  ['12 reps', '12', 'reps'],
])('splitValue %s', (text, big, rest) => expect(splitValue(text)).toEqual({ big, rest }));

test('gainWords', () => {
  expect(gainWords('+10 lb')).toBe('up 10 lb');
  expect(gainWords('20 sec/km faster')).toBe('20 sec/km faster');
  expect(gainWords('')).toBe('');
});

test('isLine: a record, a comment or a reaction makes a post', () => {
  expect(isLine({})).toBe(true);
  expect(isLine({ comment_count: 0, kudos_count: 0, headline: null })).toBe(true);
  expect(isLine({ headline: {} })).toBe(false);
  expect(isLine({ comment_count: 1 })).toBe(false);
  expect(isLine({ kudos_count: 1, my_reaction: 'fire' })).toBe(false);
});
