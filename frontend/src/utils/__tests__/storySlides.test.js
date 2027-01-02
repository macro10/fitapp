import { dayTitle, storySlides } from '../storySlides';

const item = (more) => ({
  workout_id: 1, name: 'Chest Workout', total_sets: 14, cardio_duration_sec: 0, headline: null,
  muscles: { main: ['chest'], secondary: ['arms'] }, ...more,
});
const bench = {
  exercise_name: 'Barbell Bench Press - Medium Grip', kind: 'heaviest', value: 225, unit: 'lb', gain: 10,
  set: { weight: 225, reps: 5, weight_unit: 'lb' }, more_lifts: 0,
};

test('a record comes before what the workout trained, workout by workout', () => {
  const slides = storySlides([item({ headline: bench }), item({ workout_id: 2, name: 'Legs Workout' })], 'lb');
  expect(slides.map((s) => s.key)).toEqual(['1-record', '1-trained', '2-trained']);
  expect(slides[0]).toMatchObject({ big: '225', rest: 'lb × 5', lift: 'Bench Press', note: 'up 10 lb' });
  expect(slides[1]).toMatchObject({ big: '', title: 'Chest day', sets: '14 sets', spoken: 'Chest day, 14 sets, Trained chest, also arms' });
});

test('a hidden record has the lift and no number', () => {
  const [slide] = storySlides([item({ headline: { ...bench, exercise_name: 'Pullups', kind: 'e1rm', value: null, gain: null, set: null } })], 'lb');
  expect(slide).toMatchObject({ big: '', rest: '', lift: 'Pullups', note: 'strongest yet', spoken: 'Pullups, strongest yet' });
});

test('cardio: the time is the large value', () => {
  const [slide] = storySlides([item({ name: 'Cardio Workout', total_sets: 0, cardio_duration_sec: 1920, muscles: { main: [], secondary: [] } })], 'lb');
  expect(slide).toMatchObject({ big: '32', rest: 'min', title: 'Cardio', sets: '', trained: '' });
});

test.each([
  ['Chest Workout', 'Chest day'], ['Back and Legs Workout', 'Back and Leg day'], ['Chest, Back and Arms Workout', 'Chest, Back and Arm day'],
  ['Cardio Workout', 'Cardio'], ['Untitled Workout', 'Workout'], ['', 'Workout'], ['Morning lift', 'Morning lift'],
])('%s → %s', (name, title) => expect(dayTitle(name)).toBe(title));
