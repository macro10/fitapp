import { clearKept, dropKept, forgetPlace, getKept, keepPlace, placeOf, setKept, startAnswer } from '../keptPages';

test('an older answer never replaces a newer one', () => {
  const first = startAnswer('feed');
  const second = startAnswer('feed');
  second('new');
  first('old');
  expect(getKept('feed')).toBe('new');
});

test('an answer asked for before a local change or a drop is ignored', () => {
  setKept('entries', [1, 2]);
  const answer = startAnswer('entries');
  setKept('entries', (kept) => kept.filter((n) => n !== 1));
  answer([1, 2]);
  expect(getKept('entries')).toEqual([2]);

  const late = startAnswer('entries');
  dropKept('entries');
  late([2]);
  expect(getKept('entries')).toBeUndefined();
});

test('clearing removes everything, also what is still on its way', () => {
  setKept('feed', 'mine');
  keepPlace('/friends', 300);
  const late = startAnswer('feed');
  clearKept();
  late('mine');
  expect(getKept('feed')).toBeUndefined();
  expect(placeOf('/friends')).toBe(0);
});

test('a place is good for 30 minutes', () => {
  const left = 1_000_000;
  keepPlace('/', 640, left);
  expect(placeOf('/', left + 30 * 60 * 1000)).toBe(640);
  expect(placeOf('/', left + 30 * 60 * 1000 + 1)).toBe(0);
  forgetPlace('/');
  expect(placeOf('/', left)).toBe(0);
});
