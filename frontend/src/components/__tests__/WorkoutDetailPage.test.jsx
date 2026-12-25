import { StrictMode } from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useParams } from 'react-router-dom';
import WorkoutDetailPage from '../WorkoutDetailPage';
import WorkoutListPage from '../WorkoutListPage';
import { ScrollKeeper } from '../../contexts/NavigationContext';
import { getWorkoutDetail, createTemplate, getExerciseRecords } from '../../api';
import { getDraft } from '../../utils/workoutDrafts';

import { NavigationProvider, useNav } from '../../contexts/NavigationContext';
jest.mock('../../api', () => ({
  getWorkoutDetail: jest.fn(),
  createTemplate: jest.fn(),
  getExerciseRecords: jest.fn(),
}));

const mockToast = jest.fn();
jest.mock('../../hooks/use-toast', () => ({ useToast: () => ({ toast: mockToast }) }));

const bench = { id: 1, name: 'Bench Press', muscle_group: 'chest' };
const row = { id: 5, name: 'Renegade Row', muscle_group: 'back' };

const workout = {
  id: 7,
  name: 'Chest and Back Workout',
  date: '2026-12-03T23:30:00Z', workout_day: '2026-12-03',
  total_volume: 4980,
  performed_exercises: [
    // logged second (higher id), exercise given by id only
    { id: 31, exercise: 5, sets: 2, reps_per_set: [10, 10], weights_per_set: [50, 50] },
    { id: 30, exercise: bench, sets: 3, reps_per_set: [8, 8, 6], weights_per_set: [145, 145, 155] },
  ],
};

// Context values are module-level so tests can swap them; stable across renders.
let mockWorkoutCtx;
const mockDeleteWorkout = jest.fn();
const mockExerciseCtx = { exerciseMap: { 1: bench, 5: row } };
jest.mock('../../contexts/WorkoutContext', () => ({ useWorkouts: () => mockWorkoutCtx }));
jest.mock('../../contexts/ExerciseContext', () => ({ useExercises: () => mockExerciseCtx }));
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 1 }, logout: jest.fn() }) }));

const setWorkouts = (workouts) => {
  mockWorkoutCtx = { wasDeleted: () => false,
    workouts,
    loading: false,
    error: null,
    loadWorkouts: () => Promise.resolve(),
    deleteWorkout: mockDeleteWorkout,
  };
};

function Probe({ label }) {
  const { draftId } = useParams();
  return <div>{label}{draftId ? `:${draftId}` : ''}</div>;
}

const renderAt = (entries, index = entries.length - 1, home = <Probe label="home" />) =>
  render(
    // StrictMode like the app: mount effects run twice in dev
    <StrictMode>
    <MemoryRouter initialEntries={entries} initialIndex={index}><NavigationProvider seed={false}>
      <Routes>
        <Route path="/" element={home} />
        <Route path="/workouts/:id" element={<WorkoutDetailPage />} />
        <Route path="/log/:draftId" element={<Probe label="logger" />} />
      </Routes>
      <ScrollKeeper />
    </NavigationProvider></MemoryRouter>
    </StrictMode>
  );

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  getWorkoutDetail.mockReset();
  createTemplate.mockReset();
  getExerciseRecords.mockReset();
  getExerciseRecords.mockResolvedValue({ best_e1rm: null, prs: [], series: [] });
  mockDeleteWorkout.mockReset();
  mockToast.mockReset();
  setWorkouts([workout]);
});

test('renders the workout from context: header, stats and grouped sets in logged order', () => {
  renderAt(['/workouts/7']);
  expect(screen.getByRole('heading', { name: 'Chest and Back Workout' })).toBeInTheDocument();
  // short workout title in the top bar; the heading's name keeps the full one (calmer-screens 02)
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Chest \+ Back$/);
  // the whole title stays readable at 320 px with 200% text: it wraps, never cut
  expect(screen.getByRole('heading', { level: 1 }).className).not.toMatch(/line-clamp|truncate/);
  expect(screen.getByRole('banner').firstElementChild.className).not.toMatch(/(^| )h-14/);
  expect(screen.queryByText('Chest and Back Workout')).toBeNull();
  // one meta line: day, volume, sets; no time of day, no stat tiles, no exercise count
  expect(screen.getByTestId('workout-meta')).toHaveTextContent(/^Thu, Dec 3(, 2026)? · 4,980 lb · 5 sets$/);
  expect(screen.queryByText(/\d:\d\d/)).toBeNull();
  expect(screen.queryByRole('list', { name: 'Workout stats' })).toBeNull();
  expect(screen.queryByText('Volume')).toBeNull();
  expect(screen.queryByText('Exercises')).toBeNull();

  const items = within(screen.getByRole('list', { name: 'Exercises' })).getAllByRole('listitem')
    .filter((li) => li.parentElement.getAttribute('aria-label') === 'Exercises');
  expect(items[0]).toHaveTextContent('Bench Press');
  expect(items[1]).toHaveTextContent('Renegade Row');

  // one sets line per lift, the unit once: different weights list each set, equal sets fold
  expect(within(items[0]).getByTestId('sets-line')).toHaveTextContent(/^8 × 145 · 8 × 145 · 6 × 155 lb$/);
  expect(within(items[1]).getByTestId('sets-line')).toHaveTextContent(/^2 × 10 @ 50 lb$/);
  expect(items[0]).not.toHaveTextContent(/sets ·|3 sets/); // no per-lift set count or volume
  expect(getWorkoutDetail).not.toHaveBeenCalled();
});

test('direct load falls back to fetching the workout', async () => {
  setWorkouts([]);
  getWorkoutDetail.mockResolvedValue(workout);
  renderAt(['/workouts/7']);
  expect(screen.getByRole('status', { name: /loading workout/i })).toBeInTheDocument();
  expect(await screen.findByRole('heading', { name: 'Chest and Back Workout' })).toBeInTheDocument();
  expect(getWorkoutDetail).toHaveBeenCalledWith(7);
});

test('fetches details when the context only has the summary', async () => {
  setWorkouts([{ id: 7, name: 'Chest and Back Workout', date: workout.date, workout_day: workout.workout_day, total_volume: 4980 }]);
  getWorkoutDetail.mockResolvedValue(workout);
  renderAt(['/workouts/7']);
  expect(await screen.findByText('8 × 145 · 8 × 145 · 6 × 155 lb')).toBeInTheDocument();
});

test('unknown id shows a not-found state', async () => {
  setWorkouts([]);
  getWorkoutDetail.mockRejectedValue({ response: { status: 404 } });
  renderAt(['/workouts/999']);
  expect(await screen.findByText('Workout not found')).toBeInTheDocument();
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: /back to home/i }));
  expect(screen.getByText('home')).toBeInTheDocument();
});

test('non-numeric id is not found without a request', () => {
  renderAt(['/workouts/abc']);
  expect(screen.getByText('Workout not found')).toBeInTheDocument();
  expect(getWorkoutDetail).not.toHaveBeenCalled();
});

test('network error shows Retry, which refetches', async () => {
  setWorkouts([]);
  getWorkoutDetail.mockRejectedValue(new Error('offline'));
  renderAt(['/workouts/7']);
  const retry = await screen.findByRole('button', { name: /retry/i });
  const callsBefore = getWorkoutDetail.mock.calls.length;
  getWorkoutDetail.mockResolvedValue(workout);
  fireEvent.click(retry);
  expect(await screen.findByRole('heading', { name: 'Chest and Back Workout' })).toBeInTheDocument();
  expect(getWorkoutDetail.mock.calls.length).toBeGreaterThan(callsBefore);
});

test('Save as template opens the sheet and saves the exercises in order', async () => {
  createTemplate.mockResolvedValue({ id: 3 });
  renderAt(['/workouts/7']);
  fireEvent.click(screen.getByRole('button', { name: /save as template/i }));
  fireEvent.click(await screen.findByRole('button', { name: /save template/i }));
  await waitFor(() => expect(createTemplate).toHaveBeenCalledWith({
    name: 'Chest and Back Workout',
    exercises: [{ exercise_id: 1, target_sets: 3 }, { exercise_id: 5, target_sets: 2 }],
  }));
});

test('Repeat workout starts a new draft with the exercises queued and opens it', () => {
  renderAt(['/workouts/7']);
  fireEvent.click(screen.getByRole('button', { name: /repeat workout/i }));
  const text = screen.getByText(/^logger:/).textContent;
  const draft = getDraft(text.replace('logger:', ''));
  expect(draft.templateName).toBe('Chest and Back Workout');
  expect(draft.exercises).toEqual([]);
  expect(draft.queue.map((q) => [q.exercise.name, q.target_sets])).toEqual([
    ['Bench Press', 3],
    ['Renegade Row', 2],
  ]);
});

test('Delete in the ⋯ menu confirms, deletes, toasts and returns Home', async () => {
  mockDeleteWorkout.mockResolvedValue();
  renderAt(['/workouts/7']);
  fireEvent.click(screen.getByRole('button', { name: /more actions/i }));
  fireEvent.click(await screen.findByRole('menuitem', { name: /delete workout/i }));
  const sheet = await screen.findByRole('alertdialog');
  expect(sheet).toHaveTextContent('Delete “Chest and Back Workout”?');
  fireEvent.click(within(sheet).getByRole('button', { name: 'Delete' }));
  expect(await screen.findByText('home')).toBeInTheDocument();
  expect(mockDeleteWorkout).toHaveBeenCalledWith(7);
  expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Workout deleted' }));
});

test('Delete can be cancelled; a failed delete stays on the page with an error toast', async () => {
  mockDeleteWorkout.mockRejectedValue(new Error('boom'));
  jest.spyOn(console, 'error').mockImplementation(() => {});
  renderAt(['/workouts/7']);
  fireEvent.click(screen.getByRole('button', { name: /more actions/i }));
  fireEvent.click(await screen.findByRole('menuitem', { name: /delete workout/i }));
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
  expect(mockDeleteWorkout).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: /more actions/i }));
  fireEvent.click(await screen.findByRole('menuitem', { name: /delete workout/i }));
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'destructive' })));
  expect(screen.getByRole('heading', { name: 'Chest and Back Workout' })).toBeInTheDocument();
  console.error.mockRestore();
});

test('Back on a direct load goes Home', () => {
  renderAt(['/workouts/7']);
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('home')).toBeInTheDocument();
});

test('opening a workout from Home and going back restores the Home scroll position', async () => {
  const scrollTo = jest.spyOn(window, 'scrollTo').mockImplementation(() => {});
  renderAt(['/'], 0, <WorkoutListPage />);
  window.scrollY = 640;
  fireEvent.click(screen.getByText('Chest and Back Workout'));
  expect(await screen.findByRole('heading', { name: 'Chest and Back Workout' })).toBeInTheDocument();

  window.scrollY = 0;
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(await screen.findByText('FitApp')).toBeInTheDocument();
  expect(scrollTo).toHaveBeenCalledWith(0, 640);
  scrollTo.mockRestore();
});

describe('superset grouping', () => {
  const squat = { id: 2, name: 'Squat', muscle_group: 'legs' };
  const fly = { id: 3, name: 'Cable Fly', muscle_group: 'chest' };
  const withSupersets = {
    ...workout,
    performed_exercises: [
      { id: 50, exercise: squat, sets: 1, reps_per_set: [5], weights_per_set: [225] },
      { id: 51, exercise: bench, sets: 2, reps_per_set: [8, 8], weights_per_set: [145, 145], superset_group: 1 },
      { id: 52, exercise: 5, sets: 2, reps_per_set: [10, 10], weights_per_set: [50, 50], superset_group: 1 },
      { id: 53, exercise: fly, sets: 1, reps_per_set: [12], weights_per_set: [30], superset_group: 1 },
    ],
  };
  const topItems = () => within(screen.getByRole('list', { name: 'Exercises' })).getAllByRole('listitem')
    .filter((li) => li.parentElement.getAttribute('aria-label') === 'Exercises');

  test('superset members are one Superset item in member order; stats count every exercise', () => {
    setWorkouts([withSupersets]);
    renderAt(['/workouts/7']);
    const items = topItems();
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent(/^Squat1 × 5 @ 225 lb$/);
    expect(items[1]).toHaveAttribute('data-testid', 'superset-group');
    expect(within(items[1]).getByText('Superset')).toBeInTheDocument();
    expect(within(items[1]).getAllByTestId('superset-member').map((m) => m.textContent)).toEqual([
      'Bench Press2 × 8 @ 145 lb',
      'Renegade Row2 × 10 @ 50 lb',
      'Cable Fly1 × 12 @ 30 lb',
    ]);
    expect(screen.getByTestId('workout-meta')).toHaveTextContent(/· 6 sets$/);
  });

  test('a workout without supersets has no Superset label', () => {
    renderAt(['/workouts/7']);
    expect(topItems()).toHaveLength(2);
    expect(screen.queryByTestId('superset-group')).toBeNull();
    expect(screen.queryByText('Superset')).toBeNull();
  });
});

test('Rename in the menu opens the sheet and gives the focus back to the menu button', async () => {
  const renameWorkout = jest.fn().mockResolvedValue();
  mockWorkoutCtx = { wasDeleted: () => false, ...mockWorkoutCtx, renameWorkout };
  renderAt(['/workouts/7']);
  fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Rename' }));
  const input = await screen.findByLabelText('Workout name');
  expect(input).toHaveValue('Chest and Back Workout');
  fireEvent.change(input, { target: { value: 'Push day' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(screen.queryByLabelText('Workout name')).not.toBeInTheDocument());
  expect(renameWorkout).toHaveBeenCalledWith(7, 'Push day');
  await waitFor(() => expect(screen.getByRole('button', { name: 'More actions' })).toHaveFocus());
});

const benchPr = {
  workout_id: 7, date: '2026-12-03', kind: 'heaviest', value: 155, previous_best: 150, unit: 'lb',
  performed_exercise_id: 30, set_index: 2,
};

const prsOf = (byExercise) => getExerciseRecords.mockImplementation((id) =>
  Promise.resolve({ best_e1rm: null, series: [], prs: byExercise[String(id)] || [] }));
const exerciseItems = () => within(screen.getByRole('list', { name: 'Exercises' })).getAllByRole('listitem');

test('a lift\'s records of this workout are one trophy line inside its card', async () => {
  prsOf({ 1: [
    { ...benchPr, kind: 'e1rm', value: 183.7, previous_best: 180 },
    benchPr,
    { ...benchPr, workout_id: 3, value: 150 }, // another workout's record
  ] });
  renderAt(['/workouts/7']);
  const line = await screen.findByTestId('records-line');
  expect(line).toHaveTextContent(/Heaviest 155 lb · Est\. 1RM 183\.7 lb$/);
  expect(screen.getAllByTestId('records-line')).toHaveLength(1);
  const [benchCard, rowCard] = exerciseItems();
  expect(benchCard).toContainElement(line);
  expect(within(rowCard).queryByTestId('records-line')).toBeNull();
  // nothing else about records: no section, no header count, no previous values, no per-set marks
  expect(screen.queryByRole('region', { name: 'Personal records' })).toBeNull();
  expect(screen.queryByTestId('pr-row')).toBeNull();
  expect(screen.queryByText(/\bPRs?\b/)).toBeNull();
  expect(screen.queryByText(/prev/)).toBeNull();
  expect(screen.queryByText(', PR set')).toBeNull();
  expect(screen.getAllByText('Bench Press')).toHaveLength(1); // the lift is named once
});

test('an own workout without PRs has no trophy line', async () => {
  renderAt(['/workouts/7']);
  await waitFor(() => expect(getExerciseRecords).toHaveBeenCalled());
  expect(screen.queryByTestId('records-line')).toBeNull();
  expect(screen.queryByRole('region', { name: 'Personal records' })).not.toBeInTheDocument();
});

test('a lift logged twice: each record sits on the row that set it, else on the first row', async () => {
  setWorkouts([{ ...workout, performed_exercises: [
    { id: 30, exercise: bench, sets: 1, reps_per_set: [8], weights_per_set: [145] },
    { id: 31, exercise: bench, sets: 1, reps_per_set: [6], weights_per_set: [155] },
  ] }]);
  prsOf({ 1: [
    { ...benchPr, performed_exercise_id: 31, set_index: 0 },
    { ...benchPr, kind: 'e1rm', value: 183.7, performed_exercise_id: undefined, set_index: undefined },
  ] });
  renderAt(['/workouts/7']);
  await screen.findAllByTestId('records-line');
  const [first, second] = exerciseItems();
  expect(within(first).getByTestId('records-line')).toHaveTextContent(/Est\. 1RM 183\.7 lb$/);
  expect(within(second).getByTestId('records-line')).toHaveTextContent(/Heaviest 155 lb$/);
});

test('cards show the short lift name; the link keeps the full one; clashing lifts keep their equipment', () => {
  const barbell = { id: 11, name: 'Barbell Bench Press - Medium Grip', muscle_group: 'chest' };
  const row2 = { id: 12, name: 'Bent Over Barbell Row', muscle_group: 'back' };
  setWorkouts([{ ...workout, performed_exercises: [
    { id: 30, exercise: barbell, sets: 3, reps_per_set: [8, 8, 8], weights_per_set: [185, 185, 185] },
    { id: 31, exercise: row2, sets: 1, reps_per_set: [8], weights_per_set: [135] },
  ] }]);
  const { unmount } = renderAt(['/workouts/7']);
  const link = screen.getByRole('link', { name: 'Barbell Bench Press - Medium Grip' });
  expect(link).toHaveTextContent(/^Bench Press$/);
  expect(link).toHaveAttribute('href', '/exercises/11');
  expect(screen.getByText('3 × 8 @ 185 lb')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Bent Over Barbell Row' })).toBeInTheDocument();
  unmount();

  const dumbbell = { id: 13, name: 'Dumbbell Bench Press', muscle_group: 'chest' };
  setWorkouts([{ ...workout, performed_exercises: [
    { id: 30, exercise: barbell, sets: 1, reps_per_set: [8], weights_per_set: [185] },
    { id: 31, exercise: dumbbell, sets: 1, reps_per_set: [8], weights_per_set: [60] },
  ] }]);
  renderAt(['/workouts/7']);
  expect(screen.getByRole('link', { name: 'Barbell Bench Press - Medium Grip' })).toHaveTextContent(/^Barbell Bench Press$/);
  expect(screen.getByRole('link', { name: 'Dumbbell Bench Press' })).toHaveTextContent(/^Dumbbell Bench Press$/);
});

test('a renamed workout shows as typed; a cardio-only one has no volume or set count', () => {
  setWorkouts([{ ...workout, name: 'Push day', total_volume: 0, performed_exercises: [
    { id: 30, exercise: { id: 9, name: 'Running', category: 'cardio' }, sets: 0, reps_per_set: [], weights_per_set: [], duration_sec: 1800, distance: '3.10', distance_unit: 'mi' },
  ] }]);
  renderAt(['/workouts/7']);
  expect(screen.getByRole('heading', { level: 1, name: 'Push day' })).toHaveTextContent(/^Push day$/);
  expect(screen.getByTestId('workout-meta')).toHaveTextContent(/^Thu, Dec 3(, 2026)?$/);
  expect(screen.getByTestId('cardio-line')).toHaveTextContent(/30/);
});

test('a bodyweight row reads BW plus added weight; a row in the other unit shows both', () => {
  const pullup = { id: 21, name: 'Pullups', muscle_group: 'back', body_weight_share: 100 };
  setWorkouts([{ ...workout, performed_exercises: [
    { id: 30, exercise: pullup, sets: 2, reps_per_set: [10, 10], weights_per_set: [25, 25], weight_unit: 'lb', body_weight_used: '180.0', body_weight_used_unit: 'lb' },
    { id: 31, exercise: bench, sets: 2, reps_per_set: [5, 5], weights_per_set: [60, 60], weight_unit: 'kg' },
  ] }]);
  renderAt(['/workouts/7']);
  const [pull, press] = exerciseItems();
  expect(within(pull).getByTestId('sets-line')).toHaveTextContent(/^10 × BW \+ 25 lb ×2$/);
  expect(within(press).getByTestId('sets-line')).toHaveTextContent(/^2 × 5 @ 60 kg \(132\.3 lb\)$/);
});

function HomeWithBack() {
  const nav = useNav();
  return <button type="button" onClick={() => nav.back()}>home</button>;
}

test('after delete there is no back step to the deleted workout', async () => {
  mockDeleteWorkout.mockResolvedValue();
  renderAt(['/', '/workouts/7'], 1, <HomeWithBack />);
  fireEvent.click(screen.getByRole('button', { name: /more actions/i }));
  fireEvent.click(await screen.findByRole('menuitem', { name: /delete workout/i }));
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }));
  fireEvent.click(await screen.findByRole('button', { name: 'home' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'home' })).toBeInTheDocument());
  expect(screen.queryByRole('button', { name: /more actions/i })).not.toBeInTheDocument();
});

describe('area chips', () => {
  beforeEach(() => getExerciseRecords.mockResolvedValue({ best_e1rm: null, prs: [], series: [], series_unit: 'lb' }));

  test('under the meta line: links to the areas trained, in area order', async () => {
    setWorkouts([workout]);
    getWorkoutDetail.mockResolvedValue(workout);
    renderAt(['/workouts/7']);
    const chips = await screen.findAllByRole('link', { name: / area$/ });
    expect(chips.map((chip) => chip.textContent)).toEqual(['Chest', 'Back']);
    expect(chips.map((chip) => chip.getAttribute('href'))).toEqual(['/areas/chest', '/areas/back']);
  });

  test('none for a cardio-only workout', async () => {
    const running = { id: 4, name: 'Running', muscle_group: 'legs', category: 'cardio' };
    const run = { ...workout, name: 'Cardio Workout', total_volume: 0,
      performed_exercises: [{ id: 40, exercise: running, sets: 0, reps_per_set: [], weights_per_set: [], duration_sec: 1200 }] };
    setWorkouts([run]);
    getWorkoutDetail.mockResolvedValue(run);
    renderAt(['/workouts/7']);
    await screen.findByTestId('workout-meta');
    expect(screen.queryByRole('link', { name: / area$/ })).toBeNull();
  });
});
