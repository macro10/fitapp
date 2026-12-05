import { render, screen, fireEvent, within, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useParams } from 'react-router-dom';
import WorkoutLoggerPage from '../WorkoutLoggerPage';
import { Toaster } from '../../ui/toaster';
import { newDraft, saveDraft, getDraft, draftFromTemplate } from '../../../utils/workoutDrafts';
import { createWorkoutWithExercises, getExerciseHistory } from '../../../api';

jest.mock('../../../api', () => ({
  createWorkoutWithExercises: jest.fn(),
  getExerciseHistory: jest.fn(),
}));

const mockExercises = [
  { id: 1, name: 'Bench Press', muscle_group: 'chest' },
  { id: 2, name: 'Squat', muscle_group: 'legs' },
];
const mockExerciseMap = Object.fromEntries(mockExercises.map((e) => [e.id, e]));
const mockUpsertWorkout = jest.fn();

// Context values must be stable across renders (hooks depend on them)
const mockExerciseCtx = {
  exercises: mockExercises, exerciseMap: mockExerciseMap, loading: false, loadExercises: () => Promise.resolve(),
};
const mockWorkoutCtx = { workouts: [], upsertWorkout: mockUpsertWorkout };
const mockAuthCtx = { user: { id: 1 } };
jest.mock('../../../contexts/ExerciseContext', () => ({ useExercises: () => mockExerciseCtx }));
jest.mock('../../../contexts/WorkoutContext', () => ({ useWorkouts: () => mockWorkoutCtx }));
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => mockAuthCtx }));

const pe = (id, exercise) => ({ id, exercise, sets: 1, reps_per_set: [10], weights_per_set: [100] });

function Probe({ label }) {
  const params = useParams();
  return <div>{label}{params.draftId ? `:${params.draftId}` : ''}</div>;
}

const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<Probe label="home" />} />
        <Route path="/analytics" element={<Probe label="progress" />} />
        <Route path="/log/:draftId" element={<WorkoutLoggerPage />} />
        <Route path="/workout/exercise-selector" element={<Probe label="selector" />} />
      </Routes>
      <Toaster />
    </MemoryRouter>
  );

const seed = () => {
  saveDraft({ ...newDraft('a'), exercises: [pe('x', 1)] });
  saveDraft({
    ...newDraft('b'),
    name: 'My Legs',
    isCustomName: true,
    exercises: [pe('y', 2)],
    current: { exercise: mockExercises[1], sets: [{ id: 's1', reps: 5, weight: 225 }], step: 2 },
    restTimerStart: 1234,
  });
};

beforeEach(() => {
  localStorage.clear();
  createWorkoutWithExercises.mockReset();
  getExerciseHistory.mockResolvedValue([]);
  mockUpsertWorkout.mockReset();
});

test('resuming a draft mid-exercise reopens the exercise screen with its logged sets', async () => {
  seed();
  renderAt('/log/b');
  expect(screen.getByRole('heading', { name: 'Squat' })).toBeInTheDocument();
  expect(screen.getByText('Set 2')).toBeInTheDocument();
  expect(screen.getAllByTestId('logged-set').map((r) => r.textContent)).toEqual(['5 × 225 lb']);
  // back to the workout: name and completed exercises restored
  fireEvent.click(screen.getByRole('button', { name: /back to workout/i }));
  expect(screen.getByDisplayValue('My Legs')).toBeInTheDocument();
});

test('resuming a draft at the exercise list shows its completed exercises', async () => {
  seed();
  renderAt('/log/a');
  expect(screen.getByDisplayValue('Chest Workout')).toBeInTheDocument();
  expect(await screen.findByText('Bench Press')).toBeInTheDocument();
});

test('Home and Progress leave the logger and keep the draft', () => {
  seed();
  renderAt('/log/b');
  fireEvent.click(screen.getByRole('button', { name: /back to workout/i }));
  fireEvent.click(screen.getByRole('button', { name: /^home$/i }));
  expect(screen.getByText('home')).toBeInTheDocument();
  const d = getDraft('b');
  expect(d.name).toBe('My Legs');
  expect(d.current.sets).toHaveLength(1);
  expect(d.restTimerStart).toBe(1234);
});

test('Progress button navigates to analytics and keeps the draft', () => {
  seed();
  renderAt('/log/a');
  fireEvent.click(screen.getByRole('button', { name: /^progress$/i }));
  expect(screen.getByText('progress')).toBeInTheDocument();
  expect(getDraft('a')).not.toBeNull();
});

test('edits in one draft do not leak into another', () => {
  seed();
  renderAt('/log/a');
  fireEvent.change(screen.getByDisplayValue('Chest Workout'), { target: { value: 'Push Day' } });
  expect(getDraft('a').name).toBe('Push Day');
  expect(getDraft('b').name).toBe('My Legs');
});

test('Discard deletes only this draft and does not rewrite it afterwards', async () => {
  seed();
  renderAt('/log/b');
  fireEvent.click(screen.getByRole('button', { name: /back to workout/i }));
  fireEvent.click(screen.getByTitle('Discard workout'));
  const sheet = screen.getByRole('alertdialog');
  // safe action is bottom-most, destructive above it
  const buttons = within(sheet).getAllByRole('button');
  expect(buttons.map((b) => b.textContent)).toEqual(['Discard workout', 'Keep logging']);
  fireEvent.click(within(sheet).getByRole('button', { name: /discard workout/i }));
  await screen.findByText('home');
  expect(getDraft('b')).toBeNull();
  expect(getDraft('a')).not.toBeNull();
  expect(localStorage.getItem('inProgressWorkout')).toBeNull();
});

test('Keep logging closes the discard sheet and keeps the draft', async () => {
  seed();
  renderAt('/log/b');
  fireEvent.click(screen.getByRole('button', { name: /back to workout/i }));
  fireEvent.click(screen.getByTitle('Discard workout'));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: /keep logging/i }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  expect(getDraft('b')).not.toBeNull();
});

test('Finish saves the workout and removes only its draft', async () => {
  seed();
  createWorkoutWithExercises.mockResolvedValue({ id: 99 });
  renderAt('/log/a');
  const finish = screen.getByRole('button', { name: /finish workout/i });
  await waitFor(() => expect(finish).toBeEnabled()); // brief mount spinner
  fireEvent.click(finish);
  await screen.findByText('home');
  expect(createWorkoutWithExercises).toHaveBeenCalledWith(
    expect.any(String), [pe('x', 1)], 'Chest Workout', 1000
  );
  expect(mockUpsertWorkout).toHaveBeenCalledWith({ id: 99 });
  expect(getDraft('a')).toBeNull();
  expect(getDraft('b')).not.toBeNull();
});

test('add exercise carries the draft id to the selector', () => {
  seed();
  renderAt('/log/a');
  fireEvent.click(screen.getByRole('button', { name: /add exercise/i }));
  expect(screen.getByText('selector')).toBeInTheDocument();
});

test('opening a fresh draft id stores nothing until there is content', async () => {
  renderAt('/log/fresh');
  await waitFor(() => expect(screen.getByDisplayValue('Untitled Workout')).toBeInTheDocument());
  expect(getDraft('fresh')).toBeNull();
});

describe('started from a template', () => {
  const template = {
    id: 7,
    name: 'Push Pull',
    exercises: [
      { id: 21, exercise: mockExercises[1], order: 1, target_sets: 4 },
      { id: 20, exercise: mockExercises[0], order: 0, target_sets: 3 },
    ],
  };
  const seedTemplate = (extra = {}) => saveDraft({ ...draftFromTemplate(template, 't'), ...extra });

  test('preloads the queue in template order with target sets', () => {
    seedTemplate();
    renderAt('/log/t');
    const rows = screen.getAllByTestId('queued-exercise');
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringMatching(/Bench Press.*3 target sets/),
      expect.stringMatching(/Squat.*4 target sets/),
    ]);
    // nothing logged yet: no finish, auto-name untouched
    expect(screen.queryByRole('button', { name: /finish workout/i })).toBeNull();
    expect(screen.getByDisplayValue('Untitled Workout')).toBeInTheDocument();
  });

  test('skipping removes a queued exercise from the draft', () => {
    seedTemplate();
    renderAt('/log/t');
    fireEvent.click(screen.getByRole('button', { name: 'Skip Squat' }));
    expect(screen.getAllByTestId('queued-exercise')).toHaveLength(1);
    expect(getDraft('t').queue.map((q) => q.exercise.id)).toEqual([1]);
  });

  test('tapping a queued exercise starts logging it; extra exercises can still be added', () => {
    seedTemplate();
    renderAt('/log/t');
    expect(screen.getByRole('button', { name: /add exercise/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Log Bench Press' }));
    expect(screen.getByRole('heading', { name: 'Bench Press' })).toBeInTheDocument();
    expect(screen.getByText('Set 1 of 3')).toBeInTheDocument();
    expect(getDraft('t').current.exercise.id).toBe(1);
  });

  test('finishing with a partial queue saves only logged exercises, auto-named', async () => {
    seedTemplate({
      current: { exercise: mockExercises[0], sets: [{ id: 's1', reps: 8, weight: 100 }], step: 2 },
    });
    createWorkoutWithExercises.mockResolvedValue({ id: 5 });
    renderAt('/log/t');
    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    // logged exercise leaves the queue; Squat still queued
    expect(getDraft('t').queue.map((q) => q.exercise.id)).toEqual([2]);
    const finish = screen.getByRole('button', { name: /finish workout/i });
    await waitFor(() => expect(finish).toBeEnabled());
    fireEvent.click(finish);
    await screen.findByText('home');
    const [, saved, name] = createWorkoutWithExercises.mock.calls[0];
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ exercise: 1, sets: 1, reps_per_set: [8], weights_per_set: [100] });
    expect(name).toBe('Chest Workout');
    expect(getDraft('t')).toBeNull();
  });
});

describe('exercise screen', () => {
  const NOW = new Date('2026-12-05T12:00:00Z').getTime();
  const sets3 = [
    { id: 's1', reps: 10, weight: 100 },
    { id: 's2', reps: 8, weight: 105 },
    { id: 's3', reps: 6, weight: 110 },
  ];
  const seedCurrent = (current, extra = {}) =>
    saveDraft({ ...newDraft('e'), current: { step: 1, ...current }, ...extra });
  const loggedSets = () => screen.queryAllByTestId('logged-set').map((r) => r.textContent);
  const backToWorkout = () => fireEvent.click(screen.getByRole('button', { name: /back to workout/i }));

  afterEach(() => jest.useRealTimers());

  test('header shows exercise name and set number; no step indicator', () => {
    seedCurrent({ exercise: mockExercises[0], sets: [] });
    renderAt('/log/e');
    expect(screen.getByRole('heading', { name: 'Bench Press' })).toBeInTheDocument();
    expect(screen.getByText('Set 1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Log set 1' })).toBeInTheDocument();
    expect(screen.queryByText(/review your sets/i)).toBeNull();
  });

  test('"of M" comes from the template target, and drops once past it', () => {
    seedCurrent({ exercise: mockExercises[0], sets: [], targetSets: 2 });
    renderAt('/log/e');
    expect(screen.getByText('Set 1 of 2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Log set 1' }));
    expect(screen.getByText('Set 2 of 2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Log set 2' }));
    expect(screen.getByText('Set 3')).toBeInTheDocument();
  });

  test('logging adds a row immediately with the wheel values and persists it', () => {
    seedCurrent({ exercise: mockExercises[0], sets: [{ id: 's1', reps: 8, weight: 135 }] });
    renderAt('/log/e');
    fireEvent.click(screen.getByRole('button', { name: 'Log set 2' }));
    // wheels prefill from the last set
    expect(loggedSets()).toEqual(['8 × 135 lb', '8 × 135 lb']);
    expect(screen.queryByText(/adding/i)).toBeNull();
    expect(screen.getByRole('button', { name: 'Log set 3' })).toBeInTheDocument();
    expect(getDraft('e').current.sets).toHaveLength(2);
  });

  test('delete via the row control, Undo restores it at its original position', async () => {
    seedCurrent({ exercise: mockExercises[0], sets: sets3 });
    renderAt('/log/e');
    fireEvent.click(screen.getByRole('button', { name: 'Delete set 2' }));
    expect(loggedSets()).toEqual(['10 × 100 lb', '6 × 110 lb']);
    expect(getDraft('e').current.sets.map((s) => s.id)).toEqual(['s1', 's3']);
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(loggedSets()).toEqual(['10 × 100 lb', '8 × 105 lb', '6 × 110 lb']);
    expect(getDraft('e').current.sets.map((s) => s.id)).toEqual(['s1', 's2', 's3']);
  });

  test('timer is neutral before the first set, then counts up from each logged set', () => {
    jest.useFakeTimers();
    jest.setSystemTime(NOW);
    seedCurrent({ exercise: mockExercises[0], sets: [] });
    renderAt('/log/e');
    const timer = () => screen.getByTestId('rest-timer').textContent;
    expect(timer()).toMatch(/starts after set 1/i);
    act(() => { jest.advanceTimersByTime(5000); });
    expect(timer()).toMatch(/starts after set 1/i);

    fireEvent.click(screen.getByRole('button', { name: 'Log set 1' }));
    expect(getDraft('e').restTimerStart).toBe(NOW + 5000);
    act(() => { jest.advanceTimersByTime(72000); });
    expect(timer()).toMatch(/01:12 since last set/);

    fireEvent.click(screen.getByRole('button', { name: 'Log set 2' }));
    expect(timer()).toMatch(/00:00 since last set/);
  });

  test('timer survives leaving and resuming the draft', () => {
    jest.useFakeTimers();
    jest.setSystemTime(NOW);
    seedCurrent({ exercise: mockExercises[0], sets: [sets3[0]] }, { restTimerStart: NOW - 90000 });
    renderAt('/log/e');
    expect(screen.getByTestId('rest-timer').textContent).toMatch(/01:30 since last set/);
  });

  test('Done with sets adds the exercise to the workout', async () => {
    seedCurrent({ exercise: mockExercises[0], sets: [] });
    renderAt('/log/e');
    fireEvent.click(screen.getByRole('button', { name: 'Log set 1' }));
    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    expect(screen.getByRole('button', { name: /finish workout/i })).toBeInTheDocument();
    expect(await screen.findByText('Bench Press')).toBeInTheDocument();
    const d = getDraft('e');
    expect(d.exercises).toHaveLength(1);
    expect(d.exercises[0]).toMatchObject({ exercise: 1, sets: 1 });
    expect(d.current.exercise).toBeNull();
  });

  test('Done with zero sets returns to the workout without adding anything', () => {
    seedCurrent({ exercise: mockExercises[0], sets: [] }, { exercises: [pe('x', 2)] });
    renderAt('/log/e');
    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    expect(screen.getByRole('button', { name: /add exercise/i })).toBeInTheDocument();
    expect(screen.queryByText('Bench Press')).toBeNull();
    expect(getDraft('e').exercises).toHaveLength(1);
  });

  test('← keeps in-progress sets; the exercise can be resumed from the workout', () => {
    seedCurrent({ exercise: mockExercises[0], sets: sets3.slice(0, 2) });
    renderAt('/log/e');
    backToWorkout();
    expect(getDraft('e').current.sets).toHaveLength(2);
    expect(getDraft('e').exercises).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Continue Bench Press' }));
    expect(loggedSets()).toEqual(['10 × 100 lb', '8 × 105 lb']);
    expect(screen.getByText('Set 3')).toBeInTheDocument();
  });

  test('finishing with an in-progress exercise saves its sets too', async () => {
    seedCurrent({ exercise: mockExercises[0], sets: [sets3[0]] }, { exercises: [pe('x', 2)] });
    createWorkoutWithExercises.mockResolvedValue({ id: 3 });
    renderAt('/log/e');
    backToWorkout();
    const finish = screen.getByRole('button', { name: /finish workout/i });
    await waitFor(() => expect(finish).toBeEnabled());
    fireEvent.click(finish);
    await screen.findByText('home');
    const [, saved, name, volume] = createWorkoutWithExercises.mock.calls[0];
    expect(saved.map((e) => e.exercise)).toEqual([2, 1]);
    expect(name).toBe('Leg and Chest Workout');
    expect(volume).toBe(2000);
  });

  test('starting another exercise resets the timer to neutral', () => {
    saveDraft({ ...newDraft('e'), exercises: [pe('x', 1)], restTimerStart: Date.now() - 60000 });
    // the selector hands the picked exercise back via route state
    renderAt({ pathname: '/log/e', state: { selectedExercise: mockExercises[1] } });
    expect(screen.getByRole('heading', { name: 'Squat' })).toBeInTheDocument();
    expect(screen.getByTestId('rest-timer').textContent).toMatch(/starts after set 1/i);
    expect(getDraft('e').restTimerStart).toBeNull();
  });

  test('Undo is dropped once the exercise screen is left', async () => {
    seedCurrent({ exercise: mockExercises[0], sets: sets3 });
    renderAt('/log/e');
    fireEvent.click(screen.getByRole('button', { name: 'Delete set 1' }));
    await screen.findByRole('button', { name: 'Undo' });
    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull());
    expect(getDraft('e').current.sets).toEqual([]);
    expect(getDraft('e').exercises[0].sets).toBe(2);
  });

  test('wheels snap off-grid weights so the logged value matches the display', () => {
    seedCurrent({ exercise: mockExercises[0], sets: [{ id: 's1', reps: 5, weight: 101 }] });
    renderAt('/log/e');
    fireEvent.click(screen.getByRole('button', { name: 'Log set 2' }));
    expect(loggedSets()[1]).toBe('5 × 100 lb');
  });

  test('a queued exercise in progress is not listed again in the queue', () => {
    saveDraft({
      ...draftFromTemplate({ name: 'T', exercises: [
        { exercise: mockExercises[0], order: 0, target_sets: 3 },
        { exercise: mockExercises[1], order: 1, target_sets: 2 },
      ] }, 'q'),
      current: { exercise: mockExercises[0], sets: [sets3[0]], step: 0, targetSets: 3 },
    });
    renderAt('/log/q');
    expect(screen.getByRole('button', { name: 'Continue Bench Press' })).toBeInTheDocument();
    expect(screen.getAllByTestId('queued-exercise').map((r) => r.textContent)).toEqual([
      expect.stringMatching(/Squat/),
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Skip Squat' }));
    expect(getDraft('q').queue.map((q) => q.exercise.id)).toEqual([1]);
  });

  test('History opens the history view for the exercise', async () => {
    seedCurrent({ exercise: mockExercises[0], sets: [] });
    renderAt('/log/e');
    fireEvent.click(screen.getByRole('button', { name: /history/i }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Bench Press history')).toBeInTheDocument();
    expect(await within(dialog).findByTestId('history-empty')).toBeInTheDocument();
  });

  describe('editing a logged set', () => {
    const weightValue = () => screen.getByTestId('weight-value').textContent;

    test('tap a set loads it into the wheels; Update changes only that set', () => {
      seedCurrent({ exercise: mockExercises[0], sets: sets3 });
      renderAt('/log/e');
      fireEvent.click(screen.getByRole('button', { name: 'Edit set 2' }));
      expect(screen.getByText('Editing set 2')).toBeInTheDocument();
      expect(weightValue()).toBe('105');
      expect(screen.queryByRole('button', { name: /^log set/i })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Increase weight by 5' }));
      fireEvent.click(screen.getByRole('button', { name: 'Update set 2' }));
      expect(loggedSets()).toEqual(['10 × 100 lb', '8 × 110 lb', '6 × 110 lb']);
      expect(getDraft('e').current.sets.map((s) => s.id)).toEqual(['s1', 's2', 's3']);
      expect(getDraft('e').current.sets[1]).toMatchObject({ reps: 8, weight: 110 });
      // back to logging the next set
      expect(screen.getByRole('button', { name: 'Log set 4' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^done$/i })).toBeInTheDocument();
    });

    test('Update does not restart the rest timer', () => {
      seedCurrent({ exercise: mockExercises[0], sets: sets3 }, { restTimerStart: 1234 });
      renderAt('/log/e');
      fireEvent.click(screen.getByRole('button', { name: 'Edit set 1' }));
      fireEvent.click(screen.getByRole('button', { name: 'Update set 1' }));
      expect(getDraft('e').restTimerStart).toBe(1234);
    });

    test('cancel edit returns to logging the next set without changes', () => {
      seedCurrent({ exercise: mockExercises[0], sets: sets3 });
      renderAt('/log/e');
      fireEvent.click(screen.getByRole('button', { name: 'Edit set 1' }));
      fireEvent.click(screen.getByRole('button', { name: 'Increase weight by 5' }));
      fireEvent.click(screen.getByRole('button', { name: 'Cancel edit' }));
      expect(loggedSets()).toEqual(['10 × 100 lb', '8 × 105 lb', '6 × 110 lb']);
      expect(screen.getByText('Set 4')).toBeInTheDocument();
      expect(weightValue()).toBe('110'); // prefill for the next set again
      fireEvent.click(screen.getByRole('button', { name: 'Log set 4' }));
      expect(loggedSets()).toHaveLength(4);
    });

    test('deleting the set being edited leaves edit mode', () => {
      seedCurrent({ exercise: mockExercises[0], sets: sets3 });
      renderAt('/log/e');
      fireEvent.click(screen.getByRole('button', { name: 'Edit set 3' }));
      fireEvent.click(screen.getByRole('button', { name: 'Delete set 3' }));
      expect(screen.getByRole('button', { name: 'Log set 3' })).toBeInTheDocument();
    });
  });

  describe('prefill and last-session values', () => {
    const lastSession = { id: 9, date: '2026-12-01', reps_per_set: [10, 8], weights_per_set: [145, 150] };

    test("wheels prefill from last session's same set, then its last set", async () => {
      getExerciseHistory.mockResolvedValue([lastSession]);
      seedCurrent({ exercise: mockExercises[0], sets: [] });
      renderAt('/log/e');
      await waitFor(() => expect(screen.getByTestId('weight-value').textContent).toBe('145'));
      fireEvent.click(screen.getByRole('button', { name: 'Log set 1' }));
      expect(screen.getByTestId('weight-value').textContent).toBe('150');
      fireEvent.click(screen.getByRole('button', { name: 'Log set 2' }));
      fireEvent.click(screen.getByRole('button', { name: 'Log set 3' }));
      expect(loggedSets()).toEqual(['10 × 145 lb', '8 × 150 lb', '8 × 150 lb']);
      // ghost values per row; none past last session's sets
      expect(screen.getAllByTestId('last-set').map((e) => e.textContent)).toEqual(['(last 10×145)', '(last 8×150)']);
    });

    test('history arriving late does not overwrite wheels the user already changed', async () => {
      let resolve;
      getExerciseHistory.mockReturnValue(new Promise((r) => { resolve = r; }));
      seedCurrent({ exercise: mockExercises[0], sets: [] });
      renderAt('/log/e');
      fireEvent.click(screen.getByRole('button', { name: 'Increase weight by 5' }));
      await act(async () => { resolve([lastSession]); });
      expect(screen.getByTestId('weight-value').textContent).toBe('50');
    });

    test('no ghost values without history', async () => {
      seedCurrent({ exercise: mockExercises[0], sets: sets3 });
      renderAt('/log/e');
      await waitFor(() => expect(getExerciseHistory).toHaveBeenCalled());
      expect(screen.queryAllByTestId('last-set')).toHaveLength(0);
    });
  });

  describe('weight entry', () => {
    const weightValue = () => screen.getByTestId('weight-value').textContent;
    const stepRadio = (name) => within(screen.getByRole('radiogroup', { name: 'Weight step' })).getByRole('radio', { name });
    const wheelHas = (label) => within(screen.getByTestId('weight-wheel')).queryAllByText(label, { exact: true }).length > 0;
    const typeWeight = (v) => {
      fireEvent.click(screen.getByRole('button', { name: 'Type weight' }));
      const input = screen.getByRole('spinbutton', { name: 'Weight (lb)' });
      fireEvent.change(input, { target: { value: v } });
      fireEvent.keyDown(input, { key: 'Enter' });
    };

    test('step control, −/+ and the wheel agree (5 and 2.5)', () => {
      seedCurrent({ exercise: mockExercises[0], sets: [{ id: 's1', reps: 5, weight: 100 }] });
      renderAt('/log/e');
      expect(stepRadio('5')).toHaveAttribute('aria-checked', 'true');
      expect(wheelHas('105')).toBe(true);
      expect(wheelHas('102.5')).toBe(false);
      fireEvent.click(screen.getByRole('button', { name: 'Increase weight by 5' }));
      expect(weightValue()).toBe('105');

      fireEvent.click(stepRadio('2.5'));
      expect(stepRadio('2.5')).toHaveAttribute('aria-checked', 'true');
      expect(wheelHas('102.5')).toBe(true);
      fireEvent.click(screen.getByRole('button', { name: 'Increase weight by 2.5' }));
      expect(weightValue()).toBe('107.5');
      fireEvent.click(screen.getByRole('button', { name: 'Decrease weight by 2.5' }));
      fireEvent.click(screen.getByRole('button', { name: 'Decrease weight by 2.5' }));
      expect(weightValue()).toBe('102.5');
      fireEvent.click(screen.getByRole('button', { name: 'Log set 2' }));
      expect(loggedSets()[1]).toBe('5 × 102.5 lb');
    });

    test('typed weight is used, snapped to 2.5, and switches the step to fit', () => {
      seedCurrent({ exercise: mockExercises[0], sets: [{ id: 's1', reps: 5, weight: 100 }] });
      renderAt('/log/e');
      typeWeight('225');
      expect(weightValue()).toBe('225');
      expect(stepRadio('5')).toHaveAttribute('aria-checked', 'true');
      typeWeight('141.3');
      expect(weightValue()).toBe('142.5');
      expect(stepRadio('2.5')).toHaveAttribute('aria-checked', 'true');
      fireEvent.click(screen.getByRole('button', { name: 'Log set 2' }));
      expect(loggedSets()[1]).toBe('5 × 142.5 lb');
    });

    test('Escape abandons a typed weight', () => {
      seedCurrent({ exercise: mockExercises[0], sets: [{ id: 's1', reps: 5, weight: 100 }] });
      renderAt('/log/e');
      fireEvent.click(screen.getByRole('button', { name: 'Type weight' }));
      const input = screen.getByRole('spinbutton', { name: 'Weight (lb)' });
      fireEvent.change(input, { target: { value: '300' } });
      fireEvent.keyDown(input, { key: 'Escape' });
      fireEvent.blur(input);
      expect(weightValue()).toBe('100');
    });

    test('deleting a set keeps a weight the user dialed in for the next set', () => {
      seedCurrent({ exercise: mockExercises[0], sets: sets3 });
      renderAt('/log/e');
      typeWeight('202.5');
      fireEvent.click(screen.getByRole('button', { name: 'Delete set 1' }));
      expect(weightValue()).toBe('202.5');
    });

    test('a set can be logged again after deleting the one just logged', () => {
      seedCurrent({ exercise: mockExercises[0], sets: [sets3[0]] });
      renderAt('/log/e');
      fireEvent.click(screen.getByRole('button', { name: 'Log set 2' }));
      fireEvent.click(screen.getByRole('button', { name: 'Delete set 2' }));
      fireEvent.click(screen.getByRole('button', { name: 'Log set 2' }));
      expect(loggedSets()).toHaveLength(2);
    });

    test('invalid typed weight keeps the previous value', () => {
      seedCurrent({ exercise: mockExercises[0], sets: [{ id: 's1', reps: 5, weight: 100 }] });
      renderAt('/log/e');
      typeWeight('');
      expect(weightValue()).toBe('100');
    });

    test('switching to 5 snaps an off-grid weight onto the 5 lb wheel', () => {
      seedCurrent({ exercise: mockExercises[0], sets: [{ id: 's1', reps: 5, weight: 102.5 }] });
      renderAt('/log/e');
      expect(stepRadio('2.5')).toHaveAttribute('aria-checked', 'true');
      fireEvent.click(stepRadio('5'));
      expect(weightValue()).toBe('105');
      expect(screen.getByRole('button', { name: 'Increase weight by 5' })).toBeInTheDocument();
    });
  });
});
