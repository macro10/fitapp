import { nextStepWords } from '../nextStep';

beforeEach(() => { jest.useFakeTimers().setSystemTime(new Date(2026, 11, 16, 12)); });
afterEach(() => { jest.useRealTimers(); });

const words = (step, unit) => {
  const { title, line, link } = nextStepWords(step, unit);
  return [title, line, link.label];
};
const habit = (days_left) => ({ kind: 'habit', topic: 'habit', days_left });
const BENCH = { id: 7, name: 'Bench', category: 'strength', body_weight_share: null };
const BEST = { value: 239, set: { weight: 205, reps: 5, weight_unit: 'lb' } };
const lift = (extra) => ({ kind: 'lift', topic: 'lift:7', reason: 'stalled', exercise: BENCH, best: BEST, last_trained: '2026-12-01', days_since: 15, ...extra });
const legs = (extra) => ({ kind: 'muscle', topic: 'muscle:legs', muscle_group: 'legs', last_trained: '2026-12-04', days_since: 12, recent_sets: 0, usual_sets: 8, ...extra });

test('habit: the days left and what they take', () => {
  expect(words(habit(1))).toEqual(['One day left for your week', "Train today and you've hit it.", 'Start workout']);
  expect(words(habit(2))).toEqual(['Two days left for your week', "Train both and you've hit it.", 'Start workout']);
  expect(nextStepWords(habit(1)).link.to).toBe('/workout/exercise-selector');
});

test('lift: steady, or not trained lately', () => {
  expect(words(lift())).toEqual(['Bench is holding steady at 205 lb × 5', 'An extra set a little lighter can help get it moving again.', 'See this lift']);
  expect(words(lift({ best: null }))[0]).toBe('Bench is holding steady');
  expect(words(lift({ exercise: { ...BENCH, body_weight_share: 100 } }))[1]).toBe('An extra set can help get it moving again.');
  expect(words(lift({ reason: 'untrained' })).slice(0, 2)).toEqual(['Bench could use a visit', 'Last trained Dec 1. Your best is 205 lb × 5.']);
  expect(words(lift({ reason: 'untrained', best: null }))[1]).toBe('Last trained Dec 1.');
  expect(nextStepWords(lift()).link.to).toBe('/exercises/7');
  expect(words(lift(), 'kg')[0]).toMatch(/kg × 5$/);
});

test('muscle: the last time, or the sets when it was this week', () => {
  expect(words(legs())).toEqual(['Legs could use a visit', 'Last trained Dec 4.', 'Start workout']);
  expect(words(legs({ days_since: 1, recent_sets: 1 }))).toEqual(['Legs had a lighter week', '1 set in the last 7 days, usually 8.', 'Start workout']);
});

test('no wording shouts', () => {
  [habit(1), habit(2), lift(), lift({ reason: 'untrained' }), legs(), legs({ days_since: 2, recent_sets: 2 })]
    .forEach((step) => expect(words(step).join(' ')).not.toMatch(/!|miss|behind|neglect|only/i));
});
