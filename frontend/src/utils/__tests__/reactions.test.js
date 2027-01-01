import { everyoneWhoReacted, facesFrom, reactionWords, whoseWorkout } from '../reactions';

const row = (id, kind = 'fire', is_friend = true) => ({ user: { id, username: `u${id}` }, kind, is_friend });
const others = (...names) => names.map((username, i) => ({ user: { id: i + 10, username }, kind: 'fire' }));

test.each([
  ['', [], 0, null],
  ['Noah', ['Noah'], 1, null],
  ['Noah and Kim', ['Noah', 'Kim'], 2, null],
  ['Noah, Kim and Ana', ['Noah', 'Kim', 'Ana'], 3, null],
  ['Noah, Kim and 2 others', ['Noah', 'Kim', 'Ana'], 4, null],
  ['You', [], 1, 'fire'],
  ['You and Noah', ['Noah'], 2, 'fire'],
  ['You, Noah and Kim', ['Noah', 'Kim'], 3, 'strong'],
  ['You, Noah and 2 others', ['Noah', 'Kim', 'Ana'], 4, 'kudos'],
  ['You, Noah and 3 others', ['Noah', 'Kim', 'Ana'], 5, 'kudos'],
  ['You and 1 other', [], 2, 'fire'], // an older server names nobody
  ['1 person', [], 1, null],
  ['3 people', [], 3, null],
])('who reacted: "%s"', (words, names, total, mine) => {
  expect(reactionWords({ others: others(...names), total, mine }).map((part) => part.name ?? part).join('')).toBe(words);
});

test('faces from an answer: without the viewer, friends first, then the newest, three at most', () => {
  const reacted_by = [row(1, 'fire', false), row(2), row(3, 'fire', false), row(4), row(5), row(9, 'fire', false)];
  const ids = (answer, me) => facesFrom(answer, me).map((r) => r.user.id);
  expect(ids({ reacted_by, my_reaction: 'fire' }, 'u9')).toEqual([5, 4, 2]);
  expect(ids({ reacted_by: [row(9, 'fire', false), row(3, 'fire', false), row(2)], my_reaction: 'fire' }, 'u9')).toEqual([2, 3]);
});

test('faces when the viewer\'s name is not known: nobody is left out', () => {
  const reacted_by = [row(2), row(3, 'kudos', false), row(9, 'fire', false)];
  expect(facesFrom({ reacted_by, my_reaction: 'fire' }, null)).toHaveLength(3);
  expect(facesFrom({ reacted_by, my_reaction: null }, null)).toHaveLength(3);
});

test('everyone who reacted; an older server only lists who gave Kudos', () => {
  expect(everyoneWhoReacted({ reacted_by: [row(1)] })).toEqual([row(1)]);
  expect(everyoneWhoReacted({ kudos: [{ id: 2, username: 'kim' }] })).toEqual([{ user: { id: 2, username: 'kim' }, kind: 'kudos' }]);
  expect(everyoneWhoReacted({})).toEqual([]);
});

test('whose workout', () => {
  expect(whoseWorkout({ user: { username: 'noah' }, name: 'Legs Workout' })).toBe("noah's Legs Workout");
  expect(whoseWorkout({ is_own: true, name: ' ' })).toBe('your Untitled Workout');
});
