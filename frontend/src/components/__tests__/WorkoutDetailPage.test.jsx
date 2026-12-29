import { StrictMode } from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useParams } from 'react-router-dom';
import WorkoutDetailPage from '../WorkoutDetailPage';
import WorkoutListPage from '../WorkoutListPage';
import { ScrollKeeper } from '../../contexts/NavigationContext';
import { getWorkoutDetail, createTemplate, getExerciseRecords, getWorkoutGlance } from '../../api';
import { dropKept, dropKeptStartingWith } from '../../utils/keptPages';
import { getDraft } from '../../utils/workoutDrafts';

import { NavigationProvider, useNav } from '../../contexts/NavigationContext';
jest.mock('../../api', () => ({
  getWorkoutDetail: jest.fn(),
  createTemplate: jest.fn(),
  getExerciseRecords: jest.fn(),
  getWorkoutGlance: jest.fn(),
}));

let mockUnit = 'lb';
jest.mock('../../contexts/PreferencesContext', () => ({
  ...jest.requireActual('../../contexts/PreferencesContext'),
  useWeightUnit: () => mockUnit,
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
  getWorkoutGlance.mockReset();
  getWorkoutGlance.mockRejectedValue(new Error('no glance'));
  dropKept('glance:7');
  dropKeptStartingWith('records:');
  mockUnit = 'lb';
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
  // the day sits next to the title; no meta line, no time of day, no stat tiles, no exercise count
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  expect(within(screen.getByRole('banner')).getByTestId('workout-day')).toHaveTextContent(/^Thu, Dec 3(, 2026)?$/);
  expect(screen.queryByTestId('workout-meta')).toBeNull();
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

const exerciseItems = () => within(screen.getByRole('list', { name: 'Exercises' })).getAllByRole('listitem');

describe('lift rows (session-glance 03)', () => {
  const liftRow = (id, change, values = [100, 105, 110]) => ({
    performed_exercise_id: id, exercise_id: id,
    change: { by: null, amount: null, unit: null, ...change },
    series: values.map((value, i) => ({ workout_id: i + 1, value })),
  });
  const glanceOf = (lifts) => ({
    areas: [{ muscle_group: 'chest', recent_sets: 6, usual_sets: 3, state: 'above', level: 'normal', goal: 10 }],
    volume: { total: 4980, previous_total: 4570, change_pct: 9, series: [
      { workout_id: 3, workout_day: '2026-11-26', total_volume: 4570 },
      { workout_id: 7, workout_day: '2026-12-03', total_volume: 4980 },
    ] },
    lifts,
  });
  const up5 = { kind: 'up', by: 'weight', amount: 5, unit: 'lb' };
  const chips = () => screen.findAllByTestId('lift-chip');

  test('one card; a strength row has its trend line and one chip, and says the change in its name', async () => {
    getWorkoutGlance.mockResolvedValue(glanceOf([liftRow(30, up5), liftRow(31, { kind: 'same' })]));
    renderAt(['/workouts/7']);
    expect((await chips()).map((chip) => chip.textContent)).toEqual(['+5 lb', 'Same']);
    expect(screen.getAllByTestId('lift-list')).toHaveLength(1);
    expect(screen.getByTestId('lift-list')).toBe(screen.getByRole('list', { name: 'Exercises' }));
    const [benchItem, rowItem] = exerciseItems();
    expect(exerciseItems()).toHaveLength(2);
    for (const item of [benchItem, rowItem]) {
      expect(within(item).getAllByTestId('lift-chip')).toHaveLength(1);
      const trend = within(item).getByTestId('lift-trend');
      expect(trend.querySelectorAll('polyline')).toHaveLength(1);
      expect(trend.querySelectorAll('circle')).toHaveLength(1);
      expect(trend.closest('[aria-hidden="true"]')).toBe(within(item).getByTestId('lift-viz')); // the name says it
    }
    // green only for a gain
    const [upChip, sameChip] = screen.getAllByTestId('lift-chip');
    expect(upChip.className).toMatch(/text-primary/);
    expect(within(benchItem).getByTestId('lift-trend').getAttribute('class')).toMatch(/text-primary/);
    expect(sameChip.className).not.toMatch(/primary/);
    expect(within(rowItem).getByTestId('lift-trend').getAttribute('class')).not.toMatch(/primary/);
    expect(screen.getByTestId('lift-list').innerHTML).not.toMatch(/red-|destructive|amber-|yellow-|orange-/);
    expect(screen.getByRole('link', { name: 'Bench Press, up 5 lb vs last time' })).toHaveAttribute('href', '/exercises/1');
    expect(screen.getByRole('link', { name: 'Renegade Row, same as last time' })).toHaveAttribute('href', '/exercises/5');
    expect(screen.getAllByText('Bench Press')).toHaveLength(1); // the lift is named once
    // the trophy line and everything else about records is gone from this page
    expect(screen.queryByTestId('records-line')).toBeNull();
    expect(screen.queryByText(/\bPRs?\b/)).toBeNull();
    expect(getExerciseRecords).not.toHaveBeenCalled();
  });

  test('the chip follows the Weight Unit', async () => {
    mockUnit = 'kg';
    try {
      getWorkoutGlance.mockResolvedValue(glanceOf([liftRow(30, up5)]));
      renderAt(['/workouts/7']);
      expect((await chips()).map((chip) => chip.textContent)).toEqual(['+2.3 kg']);
      expect(screen.getByRole('link', { name: 'Bench Press, up 2.3 kg vs last time' })).toBeInTheDocument();
    } finally {
      mockUnit = 'lb';
    }
  });

  test('superset members take their own chip and say the change in their name', async () => {
    setWorkouts([{ ...workout, performed_exercises: [
      { id: 50, exercise: { id: 2, name: 'Squat', muscle_group: 'legs' }, sets: 1, reps_per_set: [5], weights_per_set: [225] },
      { id: 51, exercise: bench, sets: 2, reps_per_set: [8, 8], weights_per_set: [145, 145], superset_group: 1 },
      { id: 52, exercise: 5, sets: 2, reps_per_set: [10, 10], weights_per_set: [50, 50], superset_group: 1 },
    ] }]);
    getWorkoutGlance.mockResolvedValue(glanceOf([liftRow(50, { kind: 'same' }), liftRow(51, up5), liftRow(52, { kind: 'same' })]));
    renderAt(['/workouts/7']);
    await chips();
    const members = screen.getAllByTestId('superset-member');
    expect(members.map((m) => within(m).getAllByTestId('lift-chip').map((c) => c.textContent))).toEqual([['+5 lb'], ['Same']]);
    expect(within(members[0]).getByRole('link', { name: 'Bench Press, up 5 lb vs last time' })).toHaveAttribute('href', '/exercises/1');
    expect(within(members[1]).getByRole('link', { name: 'Renegade Row, same as last time' })).toHaveAttribute('href', '/exercises/5');
    expect(screen.getAllByTestId('lift-chip')).toHaveLength(3);
  });

  test('two rows of the same exercise each take their own chip, by performed exercise', async () => {
    setWorkouts([{ ...workout, performed_exercises: [
      { id: 30, exercise: bench, sets: 1, reps_per_set: [8], weights_per_set: [145] },
      { id: 33, exercise: bench, sets: 1, reps_per_set: [6], weights_per_set: [135] },
    ] }]);
    getWorkoutGlance.mockResolvedValue(glanceOf([
      { ...liftRow(30, up5), exercise_id: 1 }, { ...liftRow(33, { kind: 'same' }), exercise_id: 1 },
    ]));
    renderAt(['/workouts/7']);
    expect((await chips()).map((chip) => chip.textContent)).toEqual(['+5 lb', 'Same']);
    const links = screen.getAllByRole('link', { name: /^Bench Press, / });
    expect(links.map((a) => a.getAttribute('aria-label'))).toEqual(['Bench Press, up 5 lb vs last time', 'Bench Press, same as last time']);
    for (const a of links) expect(a).toHaveAttribute('href', '/exercises/1');
  });

  test('a best is green and says "Best"; lower is a plain grey chip', async () => {
    getWorkoutGlance.mockResolvedValue(glanceOf([
      liftRow(30, { kind: 'best', by: 'weight', amount: 5, unit: 'lb' }),
      liftRow(31, { kind: 'lower', by: 'reps', amount: -2 }),
    ]));
    renderAt(['/workouts/7']);
    const [best, lower] = await chips();
    expect(best).toHaveTextContent(/^Best$/);
    expect(best.className).toMatch(/text-primary/);
    expect(lower).toHaveTextContent(/^-2 reps$/);
    expect(lower.className).not.toMatch(/primary/);
    expect(screen.getByRole('link', { name: 'Bench Press, a new best, up 5 lb vs last time' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Renegade Row, down 2 reps vs last time' })).toBeInTheDocument();
  });

  test('a first time: "New", and one point is a dot without a line', async () => {
    getWorkoutGlance.mockResolvedValue(glanceOf([liftRow(30, { kind: 'new' }, [100])]));
    renderAt(['/workouts/7']);
    expect((await chips()).map((chip) => chip.textContent)).toEqual(['New']);
    const trend = screen.getByTestId('lift-trend');
    expect(trend.querySelectorAll('polyline')).toHaveLength(0);
    expect(trend.querySelectorAll('circle')).toHaveLength(1);
    // the row the glance has no lift for keeps its room, empty
    const [, rowItem] = exerciseItems();
    expect(within(rowItem).getByTestId('lift-viz')).toBeInTheDocument();
    expect(within(rowItem).queryByTestId('lift-chip')).toBeNull();
    expect(screen.getByRole('link', { name: 'Renegade Row' })).toBeInTheDocument();
  });

  test('while the glance loads every strength row already keeps the room, with nothing in it', async () => {
    getWorkoutGlance.mockReturnValue(new Promise(() => {})); // never answers
    renderAt(['/workouts/7']);
    await screen.findByRole('link', { name: 'Bench Press' });
    expect(screen.getAllByTestId('lift-viz')).toHaveLength(2);
    expect(screen.queryByTestId('lift-trend')).toBeNull();
    expect(screen.queryByTestId('lift-chip')).toBeNull();
    expect(exerciseItems()[0].textContent).not.toMatch(/12\.5/);
  });

  test('a failed glance leaves the rows as they are, quietly', async () => {
    renderAt(['/workouts/7']); // the default glance mock rejects
    await screen.findByRole('link', { name: 'Bench Press' });
    await waitFor(() => expect(getWorkoutGlance).toHaveBeenCalled());
    expect(screen.getAllByTestId('lift-viz')).toHaveLength(2);
    expect(screen.queryByTestId('lift-chip')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('a cardio row has no trend line or chip', async () => {
    const run = { id: 9, name: 'Running', muscle_group: 'cardio', category: 'cardio' };
    setWorkouts([{ ...workout, performed_exercises: [
      ...workout.performed_exercises,
      { id: 32, exercise: run, sets: 0, reps_per_set: [], weights_per_set: [], duration_sec: 1200 },
    ] }]);
    getWorkoutGlance.mockResolvedValue(glanceOf([liftRow(30, up5), liftRow(31, { kind: 'same' })]));
    renderAt(['/workouts/7']);
    await chips();
    const cardioItem = screen.getByTestId('cardio-line').closest('li');
    expect(within(cardioItem).queryByTestId('lift-viz')).toBeNull();
    expect(screen.getAllByTestId('lift-viz')).toHaveLength(2);
  });

  test('coming back: the chips are there at once, before the glance answers again (full height for the scroll)', async () => {
    getWorkoutGlance.mockResolvedValue(glanceOf([liftRow(30, up5)]));
    const first = renderAt(['/workouts/7']);
    await chips();
    first.unmount();
    getWorkoutGlance.mockReset();
    getWorkoutGlance.mockReturnValue(new Promise(() => {})); // never answers
    renderAt(['/workouts/7']);
    expect(screen.getByTestId('lift-chip')).toHaveTextContent('+5 lb');
  });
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
  expect(screen.getByTestId('workout-day')).toHaveTextContent(/^Thu, Dec 3(, 2026)?$/);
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

describe('session glance (summary card)', () => {
  const lift = (id, kind) => ({ performed_exercise_id: id, exercise_id: id, change: { kind, by: null, amount: null, unit: null }, series: [] });
  const glance = {
    areas: [
      { muscle_group: 'chest', recent_sets: 6, usual_sets: 3, state: 'above', level: 'normal', goal: 10 },
      { muscle_group: 'back', recent_sets: 4, usual_sets: 8, state: 'less', level: 'off', goal: null },
    ],
    volume: { total: 4980, previous_total: 4570, change_pct: 9, series: [
      { workout_id: 3, workout_day: '2026-11-26', total_volume: 4570 },
      { workout_id: 7, workout_day: '2026-12-03', total_volume: 4980 },
    ] },
    lifts: [lift(30, 'up'), lift(31, 'same')],
  };
  const card = () => screen.findByTestId('session-glance');

  test('volume against the last session of the kind, a mark per lift, a ring link per area', async () => {
    getWorkoutGlance.mockResolvedValue(glance);
    renderAt(['/workouts/7']);
    const summary = within(await card());
    expect(getWorkoutGlance).toHaveBeenCalledWith(7, expect.stringMatching(/^\d{4}-\d\d-\d\d$/));
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(summary.getByTestId('glance-headline')).toHaveTextContent(/^\+9%$/);
    expect(summary.getByTestId('glance-headline').className).toMatch(/text-primary/);
    expect(summary.getByTestId('glance-volume')).toHaveTextContent(/^4,980 lb$/);
    expect(summary.getByText('vs last Chest + Back day')).toBeInTheDocument();
    expect(summary.getByRole('img', { name: /last 2 Chest and Back sessions.*9% more/ })).toBeInTheDocument();
    expect(summary.getByRole('img', { name: '1 lift up, 1 the same' }).querySelectorAll('[data-mark]')).toHaveLength(2);
    expect(summary.getByText('1 of 2 lifts up')).toBeInTheDocument();
    const rings = summary.getAllByRole('link');
    expect(rings.map((ring) => ring.getAttribute('href'))).toEqual(['/areas/chest', '/areas/back']);
    expect(rings.map((ring) => ring.getAttribute('aria-label'))).toEqual([
      'Chest: 6 sets in the last 7 days, goal 10',
      'Back: 4 sets in the last 7 days, no goal',
    ]);
    // the link's name carries the facts; the ring number and the Set Goal are drawn next to it
    expect(rings[0]).toHaveAccessibleName('Chest: 6 sets in the last 7 days, goal 10');
    expect(rings[1]).toHaveAccessibleName('Back: 4 sets in the last 7 days, no goal');
    expect(summary.getByText('goal 10')).toBeInTheDocument();
    expect(summary.getByText('no goal')).toBeInTheDocument();
    // calm: green is the only accent; the old meta line and area chips are gone from this page
    expect((await card()).innerHTML).not.toMatch(/red-|destructive|amber-|yellow-|orange-/);
    expect(screen.queryByTestId('workout-meta')).toBeNull();
    expect(screen.queryByRole('list', { name: 'Areas trained' })).toBeNull();
  });

  test('the volume follows the Weight Unit', async () => {
    mockUnit = 'kg';
    getWorkoutGlance.mockResolvedValue(glance);
    renderAt(['/workouts/7']);
    expect(within(await card()).getByTestId('glance-volume')).toHaveTextContent(/^[\d,.]+ kg$/);
  });

  test('first of its kind: the volume is the big number', async () => {
    getWorkoutGlance.mockResolvedValue({ ...glance,
      volume: { total: 4980, previous_total: null, change_pct: null, series: glance.volume.series.slice(1) } });
    renderAt(['/workouts/7']);
    const summary = within(await card());
    expect(summary.getByTestId('glance-headline')).toHaveTextContent(/^4,980 lb$/);
    expect(summary.queryByTestId('glance-volume')).toBeNull();
    expect(summary.getByText('First Chest + Back day')).toBeInTheDocument();
  });

  test('less than last time is a plain number, not green', async () => {
    getWorkoutGlance.mockResolvedValue({ ...glance, volume: { ...glance.volume, change_pct: -4 } });
    renderAt(['/workouts/7']);
    const headline = within(await card()).getByTestId('glance-headline');
    expect(headline).toHaveTextContent(/^-4%$/);
    expect(headline.className).not.toMatch(/text-primary/);
  });

  test('nine lifts: seven marks and "+2"', async () => {
    getWorkoutGlance.mockResolvedValue({ ...glance, lifts: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => lift(n, n % 2 ? 'up' : 'new')) });
    renderAt(['/workouts/7']);
    const marks = within(await card()).getByTestId('glance-marks');
    expect(marks.querySelectorAll('[data-mark]')).toHaveLength(7);
    expect(marks).toHaveTextContent(/^\+2$/);
  });

  test('an Off area has an empty ring; a number with a decimal is set smaller', async () => {
    const [chest, back] = glance.areas;
    getWorkoutGlance.mockResolvedValue({ ...glance, areas: [{ ...chest, recent_sets: 10.5 }, back] });
    renderAt(['/workouts/7']);
    const summary = within(await card());
    expect(summary.getByText('10.5')).toHaveClass('text-[0.6875rem]');
    expect(summary.getByText('4')).not.toHaveClass('text-[0.6875rem]');
    const arcs = (name) => summary.getByRole('link', { name }).closest('li').querySelectorAll('circle');
    expect(arcs(/^Chest/)).toHaveLength(2);
    expect(arcs(/^Back/)).toHaveLength(1);
  });

  test('one area: one ring that says what its number is', async () => {
    getWorkoutGlance.mockResolvedValue({ ...glance, areas: glance.areas.slice(0, 1) });
    renderAt(['/workouts/7']);
    const ring = within(await card()).getByRole('link');
    expect(ring).toHaveAttribute('href', '/areas/chest');
    expect(ring).toHaveAccessibleName('Chest: 6 sets in the last 7 days, goal 10');
    expect(ring).toHaveTextContent('sets, last 7 days');
    expect(within(await card()).getByText('goal 10')).toBeInTheDocument();
  });

  test('a skeleton holds the place while it loads; the lifts are already there', async () => {
    let answer;
    getWorkoutGlance.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    renderAt(['/workouts/7']);
    expect(screen.getByTestId('glance-skeleton')).toBeInTheDocument();
    expect(screen.queryAllByText('Bench Press').length).toBeGreaterThan(0);
    expect(screen.queryByTestId('workout-meta')).toBeNull();
    answer(glance);
    await card();
    expect(screen.queryByTestId('glance-skeleton')).toBeNull();
    expect(screen.queryByTestId('workout-meta')).toBeNull();
  });

  test('a failed glance leaves the page without the card, quietly', async () => {
    renderAt(['/workouts/7']);
    await waitFor(() => expect(screen.queryByTestId('glance-skeleton')).toBeNull());
    expect(getWorkoutGlance).toHaveBeenCalled();
    expect(screen.queryByTestId('session-glance')).toBeNull();
    expect(screen.queryAllByText('Bench Press').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /retry/i })).toBeNull();
  });

  test('without the card the volume and set count stay as one muted line, without the day', async () => {
    renderAt(['/workouts/7']);
    const meta = await screen.findByTestId('workout-meta');
    expect(meta).toHaveTextContent(/^[\d,.]+ lb · \d+ sets?$/);
    expect(meta).not.toHaveTextContent(/Dec/);
  });

  test('a cardio-only workout has no card and never asks for one', async () => {
    const running = { id: 4, name: 'Running', muscle_group: 'legs', category: 'cardio' };
    setWorkouts([{ ...workout, name: 'Cardio Workout', total_volume: 0,
      performed_exercises: [{ id: 40, exercise: running, sets: 0, reps_per_set: [], weights_per_set: [], duration_sec: 1200 }] }]);
    renderAt(['/workouts/7']);
    expect(screen.getByTestId('workout-day')).toBeInTheDocument();
    expect(screen.queryByTestId('glance-skeleton')).toBeNull();
    expect(screen.queryByTestId('session-glance')).toBeNull();
    expect(getWorkoutGlance).not.toHaveBeenCalled();
    expect(screen.queryByTestId('workout-meta')).toBeNull();
  });
});
