import { activityWords } from '../activity';

const person = (username, id = 1) => ({ user: { id, username }, kind: 'fire' });
const reaction = (names, count = names.length, name = 'Back Workout') => (
  { kind: 'reaction', workout: { id: 9, name }, people: names.map((n, i) => person(n, i)), count }
);
const line = (item) => { const { who, what } = activityWords(item); return `${[who].flat().map((part) => part.name ?? part).join('')} ${what}`; };

test('who reacted, and to what', () => {
  expect(line(reaction(['Maya']))).toBe('Maya reacted to your back day');
  expect(line(reaction(['Maya', 'Kim']))).toBe('Maya and Kim reacted to your back day');
  expect(line(reaction(['Maya', 'Kim', 'Noah'], 4))).toBe('Maya, Kim and 2 others reacted to your back day');
  expect(line(reaction(['Maya', 'Kim', 'Noah']))).toBe('Maya, Kim and 1 other reacted to your back day');
});

test.each([
  ['Legs Workout', 'your leg day'],
  ['Arms Workout', 'your arm day'],
  ['Back Workout', 'your back day'],
  ['Chest Workout', 'your chest day'],
  ['Shoulders Workout', 'your shoulder day'],
  ['Core Workout', 'your core day'],
  ['Back and Shoulders Workout', 'your back and shoulders day'],
  ['Back and Shoulder Workout', 'your back and shoulders day'],
  ['Chest and Back Workout', 'your chest and back day'],
  ['Chest and Back and Legs Workout', 'your workout'],
  ['Cardio Workout', 'your cardio session'],
  ['Leg day', 'your workout'],
])('%s is "%s"', (name, words) => {
  expect(line(reaction(['Maya'], 1, name))).toBe(`Maya reacted to ${words}`);
});

test('a name of their own, or none, is just "your workout"', () => {
  for (const name of ['Morning push', 'Untitled Workout', '', null]) {
    expect(line(reaction(['Maya'], 1, name))).toBe('Maya reacted to your workout');
  }
  expect(line({ ...reaction(['Maya']), workout: null })).toBe('Maya reacted to your workout');
});

test('comments and replies; a text the server cut says so', () => {
  const user = { id: 3, username: 'Noah' };
  expect(line({ kind: 'comment', user, text: 'Nice' })).toBe('Noah commented: "Nice"');
  expect(line({ kind: 'reply', user, text: 'Thanks' })).toBe('Noah replied to you: "Thanks"');
  expect(line({ kind: 'comment', user, text: 'a'.repeat(100) })).toBe(`Noah commented: "${'a'.repeat(100)}…"`);
});
