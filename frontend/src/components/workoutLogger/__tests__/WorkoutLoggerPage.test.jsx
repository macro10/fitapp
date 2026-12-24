import { render, screen, fireEvent, createEvent, within, waitFor, act, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useParams, useLocation } from 'react-router-dom';
import WorkoutLoggerPage from '../WorkoutLoggerPage';
import { Toaster } from '../../ui/toaster';
import { toast } from '../../../hooks/use-toast';
import { newDraft, saveDraft, getDraft, draftFromTemplate, savePick } from '../../../utils/workoutDrafts';
import { createWorkoutWithExercises, getExerciseHistory } from '../../../api';
import { swipeOpen, touchPhone } from '../../../test/swipe';

import { NavigationProvider, useNav } from '../../../contexts/NavigationContext';
import { renderLogger } from '../../../testUtils/loggerRoutes';
import { FIRST_SET_LOGGED, rememberSeen, wasSeen } from '../../../utils/seenOnce';
jest.mock('../../../api', () => ({
  createWorkoutWithExercises: jest.fn(),
  getExerciseHistory: jest.fn(),
}));

const mockExercises = [
  { id: 1, name: 'Bench Press', muscle_group: 'chest' },
  { id: 2, name: 'Squat', muscle_group: 'legs' },
  { id: 3, name: 'Row', muscle_group: 'back' },
  { id: 4, name: 'Running', muscle_group: 'legs', category: 'cardio' },
];
const mockExerciseMap = Object.fromEntries(mockExercises.map((e) => [e.id, e]));
const mockUpsertWorkout = jest.fn();

// Context values must be stable across renders (hooks depend on them)
const mockExerciseCtx = {
  exercises: mockExercises, exerciseMap: mockExerciseMap, loading: false, loadExercises: () => Promise.resolve(),
};
const mockWorkoutCtx = { workouts: [], loaded: true, upsertWorkout: mockUpsertWorkout };
const mockAuthCtx = { user: { id: 1 }, username: 'demo' };
jest.mock('../../../contexts/ExerciseContext', () => ({ useExercises: () => mockExerciseCtx }));
jest.mock('../../../contexts/WorkoutContext', () => ({ useWorkouts: () => mockWorkoutCtx }));
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => mockAuthCtx }));

const pe = (id, exercise) => ({ id, exercise, sets: 1, reps_per_set: [10], weights_per_set: [100] });

function Probe({ label }) {
  const params = useParams();
  const location = useLocation();
  const id = params.draftId ?? params.id;
  if (label === 'selector') return <div><div>selector</div><div>{location.pathname}</div><div>{location.search}</div></div>;
  const duration = location.state?.durationMs;
  return <div>{label}{id ? `:${id}` : ''}{duration != null ? ` (${duration >= 0 ? 'timed' : 'bad'})` : ''}{location.state?.reachedGoals?.length ? ' reached' : ''}</div>;
}

const renderAt = (path) =>
  renderLogger(path, {
    selector: <Probe label="selector" />,
    routes: [
      <Route key="home" path="/" element={<Probe label="home" />} />,
      <Route key="progress" path="/analytics" element={<Probe label="progress" />} />,
      <Route key="summary" path="/workouts/:id/summary" element={<Probe label="summary" />} />,
    ],
  });

// Decision (b), ticket 06: resuming a draft lands on the workout; the in-progress row's Continue reopens the exercise.
// Decision (b), ticket 06: resuming a draft lands on the workout, and an in-progress row's Continue reopens the
// exercise. A current exercise without sets has no row, so it is opened by its URL (as after a reload on that screen).
const resumeAt = (path) => {
  const current = getDraft(path.split('/').pop())?.current;
  const key = current && !(current.sets?.length) && (current.exercise?.id ?? current.members?.[0]?.exercise?.id);
  if (key) return renderAt(`${path}/exercise/${key}`);
  const view = renderAt(path);
  const resume = screen.queryByRole('button', { name: /^continue /i });
  if (resume) fireEvent.click(resume);
  return view;
};

const openDiscard = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Workout actions' }));
  fireEvent.click(screen.getByRole('menuitem', { name: /discard workout/i }));
};
const rowTexts = () => screen.queryAllByTestId('workout-exercise').map((r) => r.textContent);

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
  // toasts are module state (one at a time): replace any left over from an earlier test
  act(() => { toast({ title: '' }).dismiss(); });
  localStorage.clear();
  createWorkoutWithExercises.mockReset();
  getExerciseHistory.mockResolvedValue([]);
  mockUpsertWorkout.mockReset();
});

test('resuming a draft mid-exercise lands on the workout; Continue reopens the exercise screen with its logged sets', async () => {
  seed();
  resumeAt('/log/b');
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

test('← on the workout screen goes Home and keeps the draft', () => {
  seed();
  resumeAt('/log/b');
  fireEvent.click(screen.getByRole('button', { name: /back to workout/i }));
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('home')).toBeInTheDocument();
  const d = getDraft('b');
  expect(d.name).toBe('My Legs');
  expect(d.current.sets).toHaveLength(1);
  expect(d.restTimerStart).toBe(1234);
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
  resumeAt('/log/b');
  fireEvent.click(screen.getByRole('button', { name: /back to workout/i }));
  openDiscard();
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
  resumeAt('/log/b');
  fireEvent.click(screen.getByRole('button', { name: /back to workout/i }));
  openDiscard();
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
  await screen.findByText(/^summary:/);
  expect(createWorkoutWithExercises).toHaveBeenCalledWith(
    expect.any(String), [pe('x', 1)], 'Chest Workout', 1000,
    new Date().toLocaleDateString('en-CA') // the user's local date, as the Workout Day
  );
  expect(screen.getByText('summary:99 (timed)')).toBeInTheDocument();
  expect(mockUpsertWorkout).toHaveBeenCalledWith({ id: 99 });
  expect(getDraft('a')).toBeNull();
  expect(getDraft('b')).not.toBeNull();
});

test('finishing passes the Strength Goals it reached to the summary', async () => {
  seed();
  createWorkoutWithExercises.mockResolvedValue({ id: 99, reached_goals: [{ id: 3 }] });
  renderAt('/log/a');
  const finish = screen.getByRole('button', { name: /finish workout/i });
  await waitFor(() => expect(finish).toBeEnabled()); // brief mount spinner
  fireEvent.click(finish);
  await screen.findByText('summary:99 (timed) reached');
});

test('Finish shows a saving state; a failed save keeps the draft and Retry saves it', async () => {
  seed();
  let reject;
  createWorkoutWithExercises.mockImplementationOnce(() => new Promise((_, r) => { reject = r; }));
  renderAt('/log/a');
  const finish = screen.getByRole('button', { name: /finish workout/i });
  await waitFor(() => expect(finish).toBeEnabled());
  fireEvent.click(finish);
  const saving = screen.getByRole('button', { name: /saving workout/i });
  expect(saving).toBeDisabled();
  fireEvent.click(saving); // no double create
  await act(async () => { reject(new Error('network')); });
  expect(screen.getByRole('alert')).toHaveTextContent(/couldn’t save your workout/i);
  expect(getDraft('a')).not.toBeNull();
  expect(createWorkoutWithExercises).toHaveBeenCalledTimes(1);
  expect(mockUpsertWorkout).not.toHaveBeenCalled();

  createWorkoutWithExercises.mockResolvedValueOnce({ id: 42 });
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await screen.findByText(/^summary:42/);
  expect(createWorkoutWithExercises).toHaveBeenCalledTimes(2);
  expect(createWorkoutWithExercises.mock.calls[1][1]).toEqual([pe('x', 1)]);
  expect(getDraft('a')).toBeNull();
});

test('add exercise carries the draft id to the selector', () => {
  seed();
  renderAt('/log/a');
  fireEvent.click(screen.getByRole('button', { name: /add exercise/i }));
  expect(screen.getByText('selector')).toBeInTheDocument();
});

test('an open workout is not stored until there is content', async () => {
  saveDraft(newDraft('fresh'));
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

  test('preloads the queue in template order, titled with the template name', () => {
    seedTemplate();
    renderAt('/log/t');
    expect(rowTexts()).toEqual([
      expect.stringMatching(/Queued.*Bench Press.*0\/3 sets/),
      expect.stringMatching(/Queued.*Squat.*0\/4 sets/),
    ]);
    // nothing logged yet: Finish disabled; title is the template's
    expect(screen.getByRole('button', { name: /finish workout/i })).toBeDisabled();
    expect(screen.getByRole('textbox', { name: 'Workout name' })).toHaveValue('Push Pull');
  });

  test('skipping via ⋯ removes a queued exercise; Undo puts it back in place', async () => {
    seedTemplate();
    renderAt('/log/t');
    fireEvent.click(screen.getByRole('button', { name: 'Bench Press actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Skip exercise' }));
    expect(rowTexts()).toEqual([expect.stringMatching(/Squat/)]);
    expect(getDraft('t').queue.map((q) => q.exercise.id)).toEqual([2]);
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(rowTexts()).toEqual([expect.stringMatching(/Bench Press/), expect.stringMatching(/Squat/)]);
    expect(getDraft('t').queue.map((q) => q.exercise.id)).toEqual([1, 2]);
  });

  test('skipping via swipe action removes a queued exercise', async () => {
    seedTemplate();
    touchPhone();
    renderAt('/log/t');
    await swipeOpen(screen.getByRole('button', { name: 'Log Squat' }));
    fireEvent.click(screen.getByRole('button', { name: 'Skip Squat' }));
    await waitFor(() => expect(getDraft('t').queue.map((q) => q.exercise.id)).toEqual([1]));
  });

  test('old default-named template drafts take the template name', () => {
    saveDraft({ ...draftFromTemplate(template, 't'), name: 'Untitled Workout', isCustomName: false });
    renderAt('/log/t');
    expect(screen.getByRole('textbox', { name: 'Workout name' })).toHaveValue('Push Pull');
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

  test('finishing with a partial queue saves only logged exercises, keeping the template name', async () => {
    seedTemplate({
      current: { exercise: mockExercises[0], sets: [{ id: 's1', reps: 8, weight: 100 }], step: 2 },
    });
    createWorkoutWithExercises.mockResolvedValue({ id: 5 });
    resumeAt('/log/t');
    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    // logged exercise leaves the queue; Squat still queued
    expect(getDraft('t').queue.map((q) => q.exercise.id)).toEqual([2]);
    const finish = screen.getByRole('button', { name: /finish workout/i });
    await waitFor(() => expect(finish).toBeEnabled());
    fireEvent.click(finish);
    await screen.findByText(/^summary:/);
    const [, saved, name] = createWorkoutWithExercises.mock.calls[0];
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ exercise: 1, sets: 1, reps_per_set: [8], weights_per_set: [100] });
    expect(name).toBe('Push Pull');
    expect(getDraft('t')).toBeNull();
  });
});

describe('started from a template with a superset', () => {
  const [bench, squat, row] = mockExercises;
  // Squat, then a Row + Bench superset (template order: Row first)
  const template = {
    id: 8,
    name: 'SS Day',
    exercises: [
      { id: 30, exercise: squat, order: 0, target_sets: 5, superset_group: null },
      { id: 31, exercise: row, order: 1, target_sets: 3, superset_group: 4 },
      { id: 32, exercise: bench, order: 2, target_sets: 2, superset_group: 4 },
    ],
  };
  const seedTemplate = () => saveDraft(draftFromTemplate(template, 'ts'));
  const strip = () => within(screen.getByRole('list', { name: 'Superset' }));
  const current = () => strip().getByText((_, el) => el?.getAttribute('aria-current') === 'step').textContent;
  let clock;

  beforeEach(() => {
    clock = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => (clock += 1000));
  });
  afterEach(() => jest.restoreAllMocks());

  test('the superset is one queued card listing its members in template order', () => {
    seedTemplate();
    renderAt('/log/ts');
    expect(rowTexts()).toEqual([
      expect.stringMatching(/Queued.*Squat.*0\/5 sets/),
      expect.stringMatching(/Queued.*Superset.*Row.*0\/3 sets.*Bench Press.*0\/2 sets/),
    ]);
    expect(screen.getAllByTestId('superset-member').map((m) => m.textContent)).toEqual([
      'Row0/3 sets', 'Bench Press0/2 sets',
    ]);
  });

  test('starting it opens the superset screen at its first member with target set counts; Finish saves the group', async () => {
    seedTemplate();
    createWorkoutWithExercises.mockResolvedValue({ id: 9 });
    renderAt('/log/ts');
    fireEvent.click(screen.getByRole('button', { name: 'Log superset Row · Bench Press' }));
    expect(strip().getAllByRole('listitem').map((li) => li.textContent)).toEqual(
      expect.arrayContaining([expect.stringMatching(/Row/), expect.stringMatching(/Bench Press/)])
    );
    expect(current()).toMatch(/Row/);
    expect(screen.getByText('Set 1 of 3')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Log set 1' }));
    // rotates to Bench with its own target
    expect(current()).toMatch(/Bench Press/);
    expect(screen.getByText('Set 1 of 2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Log set 1' }));
    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    // both members leave the queue; Squat still queued; the superset is one done card
    expect(getDraft('ts').queue.map((q) => q.exercise.id)).toEqual([2]);
    expect(rowTexts()).toEqual([
      expect.stringMatching(/Done.*Superset.*Row.*Bench Press/),
      expect.stringMatching(/Queued.*Squat/),
    ]);
    const finish = screen.getByRole('button', { name: /finish workout/i });
    await waitFor(() => expect(finish).toBeEnabled());
    fireEvent.click(finish);
    await screen.findByText(/^summary:/);
    const [, saved] = createWorkoutWithExercises.mock.calls[0];
    expect(saved.map((e) => e.exercise)).toEqual([3, 1]);
    expect(saved[0].superset_group).not.toBeUndefined();
    expect(saved[0].superset_group).toBe(saved[1].superset_group);
  });

  test('an exercise queued alone and in the superset: Done on the superset leaves the lone one queued', () => {
    saveDraft(draftFromTemplate({ name: 'Dup', exercises: [
      { exercise: bench, order: 0, target_sets: 5, superset_group: null },
      { exercise: row, order: 1, target_sets: 3, superset_group: 1 },
      { exercise: bench, order: 2, target_sets: 2, superset_group: 1 },
    ] }, 'dup'));
    renderAt('/log/dup');
    fireEvent.click(screen.getByRole('button', { name: 'Log superset Row · Bench Press' }));
    fireEvent.click(screen.getByRole('button', { name: 'Log set 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Log set 1' }));
    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    expect(getDraft('dup').queue.map((q) => [q.exercise.id, q.target_sets])).toEqual([[1, 5]]);
  });

  test('skipping the queued superset removes all its members; Undo restores them', async () => {
    seedTemplate();
    resumeAt('/log/ts');
    fireEvent.click(screen.getByRole('button', { name: 'superset Row · Bench Press actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Skip superset' }));
    expect(getDraft('ts').queue.map((q) => q.exercise.id)).toEqual([2]);
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(getDraft('ts').queue.map((q) => q.exercise.id)).toEqual([2, 3, 1]);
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
    resumeAt('/log/e');
    expect(screen.getByRole('heading', { name: 'Bench Press' })).toBeInTheDocument();
    expect(screen.getByText('Set 1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Log set 1' })).toBeInTheDocument();
    expect(screen.queryByText(/review your sets/i)).toBeNull();
  });

  describe('empty state: how to log, until the first set ever', () => {
    const HOW = /Dial in reps and weight/;

    test('a user who never logged a set is told how; logging one is remembered for that user', () => {
      seedCurrent({ exercise: mockExercises[0], sets: [] });
      resumeAt('/log/e');
      expect(screen.queryByText('No sets logged yet')).toBeNull();
      expect(screen.queryByTestId('no-sets')).toBeNull();
      expect(screen.getByText(HOW)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Log set 1' }));
      expect(wasSeen(FIRST_SET_LOGGED, 'demo')).toBe(true);
      expect(wasSeen(FIRST_SET_LOGGED, 'someone-else')).toBe(false);
    });

    test('once a set was logged, the next empty exercise says nothing', () => {
      rememberSeen(FIRST_SET_LOGGED, 'demo');
      seedCurrent({ exercise: mockExercises[0], sets: [] });
      resumeAt('/log/e');
      expect(screen.queryByText('No sets logged yet')).toBeNull();
      expect(screen.queryByText(HOW)).toBeNull();
    });

    describe('saved workouts', () => {
      afterEach(() => { mockWorkoutCtx.workouts = []; mockWorkoutCtx.loaded = true; });

      test('a user with saved workouts is never told how, even on a device that has no memory of a set', () => {
        mockWorkoutCtx.workouts = [{ id: 1, name: 'Chest Workout' }];
        seedCurrent({ exercise: mockExercises[0], sets: [] });
        resumeAt('/log/e');
        expect(screen.queryByText('No sets logged yet')).toBeNull();
        expect(screen.queryByText(HOW)).toBeNull();
      });

      test('while the saved workouts are not known yet, nothing is said (no flash for a user with history)', () => {
        mockWorkoutCtx.loaded = false;
        seedCurrent({ exercise: mockExercises[0], sets: [] });
        resumeAt('/log/e');
        expect(screen.queryByText('No sets logged yet')).toBeNull();
        expect(screen.queryByText(HOW)).toBeNull();
      });
    });

    test("another user's logged set does not hide it", () => {
      rememberSeen(FIRST_SET_LOGGED, 'someone-else');
      seedCurrent({ exercise: mockExercises[0], sets: [] });
      resumeAt('/log/e');
      expect(screen.getByText(HOW)).toBeInTheDocument();
    });
  });

  test('"of M" comes from the template target, and drops once past it', () => {
    seedCurrent({ exercise: mockExercises[0], sets: [], targetSets: 2 });
    resumeAt('/log/e');
    expect(screen.getByText('Set 1 of 2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Log set 1' }));
    expect(screen.getByText('Set 2 of 2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Log set 2' }));
    expect(screen.getByText('Set 3')).toBeInTheDocument();
  });

  test('logging adds a row immediately with the wheel values and persists it', () => {
    seedCurrent({ exercise: mockExercises[0], sets: [{ id: 's1', reps: 8, weight: 135 }] });
    resumeAt('/log/e');
    fireEvent.click(screen.getByRole('button', { name: 'Log set 2' }));
    // wheels prefill from the last set
    expect(loggedSets()).toEqual(['8 × 135 lb', '8 × 135 lb']);
    expect(screen.queryByText(/adding/i)).toBeNull();
    expect(screen.getByRole('button', { name: 'Log set 3' })).toBeInTheDocument();
    expect(getDraft('e').current.sets).toHaveLength(2);
  });

  test('delete via the row control, Undo restores it at its original position', async () => {
    seedCurrent({ exercise: mockExercises[0], sets: sets3 });
    resumeAt('/log/e');
    fireEvent.click(screen.getByRole('button', { name: 'Delete set 2' }));
    expect(loggedSets()).toEqual(['10 × 100 lb', '6 × 110 lb']);
    expect(getDraft('e').current.sets.map((s) => s.id)).toEqual(['s1', 's3']);
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(loggedSets()).toEqual(['10 × 100 lb', '8 × 105 lb', '6 × 110 lb']);
    expect(getDraft('e').current.sets.map((s) => s.id)).toEqual(['s1', 's2', 's3']);
  });

  test('no timer and no timer note before the first set, then it counts up from each logged set', () => {
    jest.useFakeTimers();
    jest.setSystemTime(NOW);
    seedCurrent({ exercise: mockExercises[0], sets: [] });
    resumeAt('/log/e');
    const timer = () => screen.getByTestId('rest-timer').textContent;
    expect(screen.queryByTestId('rest-timer')).toBeNull();
    expect(screen.queryByText(/timer starts/i)).toBeNull();
    act(() => { jest.advanceTimersByTime(5000); });
    expect(screen.queryByTestId('rest-timer')).toBeNull();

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
    resumeAt('/log/e');
    expect(screen.getByTestId('rest-timer').textContent).toMatch(/01:30 since last set/);
  });

  test('Done with sets adds the exercise to the workout', async () => {
    seedCurrent({ exercise: mockExercises[0], sets: [] });
    resumeAt('/log/e');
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
    resumeAt('/log/e');
    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    expect(screen.getByRole('button', { name: /add exercise/i })).toBeInTheDocument();
    expect(screen.queryByText('Bench Press')).toBeNull();
    expect(getDraft('e').exercises).toHaveLength(1);
  });

  test('← keeps in-progress sets; the exercise can be resumed from the workout', () => {
    seedCurrent({ exercise: mockExercises[0], sets: sets3.slice(0, 2) });
    resumeAt('/log/e');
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
    resumeAt('/log/e');
    backToWorkout();
    const finish = screen.getByRole('button', { name: /finish workout/i });
    await waitFor(() => expect(finish).toBeEnabled());
    fireEvent.click(finish);
    await screen.findByText(/^summary:/);
    const [, saved, name, volume] = createWorkoutWithExercises.mock.calls[0];
    expect(saved.map((e) => e.exercise)).toEqual([2, 1]);
    expect(name).toBe('Leg and Chest Workout');
    expect(volume).toBe(2000);
  });

  test('starting another exercise resets the timer to neutral', () => {
    saveDraft({ ...newDraft('e'), exercises: [pe('x', 1)], restTimerStart: Date.now() - 60000 });
    // the selector hands the picked exercise back via route state
    renderPick('/log/e', mockExercises[1]);
    expect(screen.getByRole('heading', { name: 'Squat' })).toBeInTheDocument();
    expect(screen.queryByTestId('rest-timer')).toBeNull();
    expect(getDraft('e').restTimerStart).toBeNull();
  });

  test('Undo is dropped once the exercise screen is left', async () => {
    seedCurrent({ exercise: mockExercises[0], sets: sets3 });
    resumeAt('/log/e');
    fireEvent.click(screen.getByRole('button', { name: 'Delete set 1' }));
    await screen.findByRole('button', { name: 'Undo' });
    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull());
    expect(getDraft('e').current.sets).toEqual([]);
    expect(getDraft('e').exercises[0].sets).toBe(2);
  });

  test('wheels snap off-grid weights so the logged value matches the display', () => {
    seedCurrent({ exercise: mockExercises[0], sets: [{ id: 's1', reps: 5, weight: 101.3 }] });
    resumeAt('/log/e');
    fireEvent.click(screen.getByRole('button', { name: 'Log set 2' }));
    expect(loggedSets()[1]).toBe('5 × 101.5 lb');
  });

  test('a queued exercise in progress is not listed again in the queue', async () => {
    saveDraft({
      ...draftFromTemplate({ name: 'T', exercises: [
        { exercise: mockExercises[0], order: 0, target_sets: 3 },
        { exercise: mockExercises[1], order: 1, target_sets: 2 },
      ] }, 'q'),
      current: { exercise: mockExercises[0], sets: [sets3[0]], step: 0, targetSets: 3 },
    });
    touchPhone();
    renderAt('/log/q');
    expect(screen.getByRole('button', { name: 'Continue Bench Press' })).toBeInTheDocument();
    expect(rowTexts()).toEqual([
      expect.stringMatching(/In progress.*Bench Press.*1\/3 sets/),
      expect.stringMatching(/Queued.*Squat/),
    ]);
    await swipeOpen(screen.getByRole('button', { name: 'Log Squat' }));
    fireEvent.click(screen.getByRole('button', { name: 'Skip Squat' }));
    await waitFor(() => expect(getDraft('q').queue.map((q) => q.exercise.id)).toEqual([1]));
  });

  describe('"Last time" card', () => {
    const session = (reps, weights, extra = {}) => ({
      id: 9, date: '2025-11-28T15:00:00Z', workout_day: '2025-11-28', sets: reps.length,
      reps_per_set: reps, weights_per_set: weights, weight_unit: 'lb', ...extra,
    });
    const card = () => screen.findByRole('button', { name: /^last time/i });

    test('one weight: reps as pills and the weight once; it opens the History sheet', async () => {
      getExerciseHistory.mockResolvedValue([session([8, 8, 8], [195, 195, 195])]);
      seedCurrent({ exercise: mockExercises[0], sets: [] });
      resumeAt('/log/e');
      const button = await card();
      expect(button).toHaveAccessibleName('Last time: 8, 8, 8 at 195 lb. History');
      const shown = screen.getByTestId('last-time');
      expect(within(shown).getAllByTestId('last-time-rep').map((p) => p.textContent)).toEqual(['8', '8', '8']);
      expect(shown).toHaveTextContent(/Last time\s*8\s*8\s*8\s*@ 195\slb/);
      fireEvent.click(button);
      const dialog = screen.getByRole('dialog');
      expect(within(dialog).getByText('Bench Press history')).toBeInTheDocument();
    });

    test('uneven reps at one weight stay pills', async () => {
      getExerciseHistory.mockResolvedValue([session([10, 8, 6], [135, 135, 135])]);
      seedCurrent({ exercise: mockExercises[0], sets: [] });
      resumeAt('/log/e');
      await card();
      expect(screen.getAllByTestId('last-time-rep').map((p) => p.textContent)).toEqual(['10', '8', '6']);
      expect(screen.getByTestId('last-time')).toHaveTextContent(/@ 135\slb/);
    });

    test('mixed weights fall back to a compact list', async () => {
      getExerciseHistory.mockResolvedValue([session([8, 8, 6], [195, 195, 185])]);
      seedCurrent({ exercise: mockExercises[0], sets: [] });
      resumeAt('/log/e');
      const button = await card();
      expect(screen.queryAllByTestId('last-time-rep')).toEqual([]);
      expect(screen.getByTestId('last-time')).toHaveTextContent(/Last time\s*8 · 8 @ 195 · 6 @ 185\slb/);
      expect(button).toHaveAccessibleName('Last time: 8, 8 at 195, 6 at 185 lb. History');
    });

    test('never done before: no card, and no History button or "Last:" line either', async () => {
      seedCurrent({ exercise: mockExercises[0], sets: [] });
      resumeAt('/log/e');
      await waitFor(() => expect(getExerciseHistory).toHaveBeenCalled());
      await act(async () => {});
      expect(screen.queryByTestId('last-time')).toBeNull();
      expect(screen.queryByRole('button', { name: /history/i })).toBeNull();
      expect(screen.queryByTestId('last-session-line')).toBeNull();
    });

    describe('the reserved place of the card', () => {
      const slot = () => screen.queryByTestId('last-time-slot');

      test('kept only while the history loads; gone once the exercise is known as never done', async () => {
        rememberSeen(FIRST_SET_LOGGED, 'demo');
        let answer;
        getExerciseHistory.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
        seedCurrent({ exercise: mockExercises[0], sets: [] });
        resumeAt('/log/e');
        await waitFor(() => expect(getExerciseHistory).toHaveBeenCalled());
        expect(slot()).toBeInTheDocument();
        await act(async () => answer([]));
        expect(slot()).toBeNull();
        expect(screen.queryByTestId('last-time')).toBeNull();
      });

      test('not kept while the first-time hint shows', async () => {
        getExerciseHistory.mockReturnValue(new Promise(() => {}));
        seedCurrent({ exercise: mockExercises[0], sets: [] });
        resumeAt('/log/e');
        await waitFor(() => expect(getExerciseHistory).toHaveBeenCalled());
        expect(screen.getByTestId('first-set-hint')).toBeInTheDocument();
        expect(slot()).toBeNull();
      });
    });

    test('with history the separate History button and the "Last:" line are gone', async () => {
      getExerciseHistory.mockResolvedValue([session([8, 8, 8], [195, 195, 195])]);
      seedCurrent({ exercise: mockExercises[0], sets: [] });
      resumeAt('/log/e');
      await card();
      expect(screen.getAllByRole('button', { name: /history/i })).toHaveLength(1);
      expect(screen.queryByTestId('last-session-line')).toBeNull();
      expect(screen.queryByText(/^Last:/)).toBeNull();
    });

    test('history that fails to load: the card says so and opens the sheet with Retry', async () => {
      getExerciseHistory.mockRejectedValue(new Error('down'));
      seedCurrent({ exercise: mockExercises[0], sets: [] });
      resumeAt('/log/e');
      fireEvent.click(await screen.findByRole('button', { name: /^last time: couldn.t load/i }));
      expect(within(screen.getByRole('dialog')).getByRole('button', { name: /retry/i })).toBeInTheDocument();
    });
  });

  test('the title is the short lift name; its accessible name keeps the full name and it still opens the exercise page', () => {
    const bench = { id: 1, name: 'Barbell Bench Press - Medium Grip', muscle_group: 'chest' };
    seedCurrent({ exercise: bench, sets: [] });
    resumeAt('/log/e');
    const title = screen.getByRole('button', { name: 'Barbell Bench Press - Medium Grip' });
    expect(title).toHaveTextContent(/^Bench Press$/);
    expect(screen.getByRole('heading', { level: 1 })).toContainElement(title);
  });

  describe('editing a logged set', () => {
    const weightValue = () => screen.getByTestId('weight-value').textContent;

    test('tap a set loads it into the wheels; Update changes only that set', () => {
      seedCurrent({ exercise: mockExercises[0], sets: sets3 });
      resumeAt('/log/e');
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
      resumeAt('/log/e');
      fireEvent.click(screen.getByRole('button', { name: 'Edit set 1' }));
      fireEvent.click(screen.getByRole('button', { name: 'Update set 1' }));
      expect(getDraft('e').restTimerStart).toBe(1234);
    });

    test('cancel edit returns to logging the next set without changes', () => {
      seedCurrent({ exercise: mockExercises[0], sets: sets3 });
      resumeAt('/log/e');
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
      resumeAt('/log/e');
      fireEvent.click(screen.getByRole('button', { name: 'Edit set 3' }));
      fireEvent.click(screen.getByRole('button', { name: 'Delete set 3' }));
      expect(screen.getByRole('button', { name: 'Log set 3' })).toBeInTheDocument();
    });
  });

  describe('prefill and last-session values', () => {
    const lastSession = { id: 9, date: '2026-12-01', workout_day: '2026-12-01', reps_per_set: [10, 8], weights_per_set: [145, 150] };

    test("wheels prefill from last session's same set, then its last set", async () => {
      getExerciseHistory.mockResolvedValue([lastSession]);
      seedCurrent({ exercise: mockExercises[0], sets: [] });
      resumeAt('/log/e');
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
      resumeAt('/log/e');
      fireEvent.click(screen.getByRole('button', { name: 'Increase weight by 5' }));
      await act(async () => { resolve([lastSession]); });
      expect(screen.getByTestId('weight-value').textContent).toBe('50');
    });

    test('no ghost values without history', async () => {
      seedCurrent({ exercise: mockExercises[0], sets: sets3 });
      resumeAt('/log/e');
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
      resumeAt('/log/e');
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

    test('typed weight is used, snapped to the 0.5 grid, and switches the step to fit', () => {
      seedCurrent({ exercise: mockExercises[0], sets: [{ id: 's1', reps: 5, weight: 100 }] });
      resumeAt('/log/e');
      typeWeight('225');
      expect(weightValue()).toBe('225');
      expect(stepRadio('5')).toHaveAttribute('aria-checked', 'true');
      typeWeight('142.4');
      expect(weightValue()).toBe('142.5');
      expect(stepRadio('2.5')).toHaveAttribute('aria-checked', 'true');
      typeWeight('141.3');
      expect(weightValue()).toBe('141.5');
      expect(stepRadio('0.5')).toHaveAttribute('aria-checked', 'true');
      fireEvent.click(screen.getByRole('button', { name: 'Log set 2' }));
      expect(loggedSets()[1]).toBe('5 × 141.5 lb');
    });

    test('Escape abandons a typed weight', () => {
      seedCurrent({ exercise: mockExercises[0], sets: [{ id: 's1', reps: 5, weight: 100 }] });
      resumeAt('/log/e');
      fireEvent.click(screen.getByRole('button', { name: 'Type weight' }));
      const input = screen.getByRole('spinbutton', { name: 'Weight (lb)' });
      fireEvent.change(input, { target: { value: '300' } });
      fireEvent.keyDown(input, { key: 'Escape' });
      fireEvent.blur(input);
      expect(weightValue()).toBe('100');
    });

    test('deleting a set keeps a weight the user dialed in for the next set', () => {
      seedCurrent({ exercise: mockExercises[0], sets: sets3 });
      resumeAt('/log/e');
      typeWeight('202.5');
      fireEvent.click(screen.getByRole('button', { name: 'Delete set 1' }));
      expect(weightValue()).toBe('202.5');
    });

    test('a set can be logged again after deleting the one just logged', () => {
      seedCurrent({ exercise: mockExercises[0], sets: [sets3[0]] });
      resumeAt('/log/e');
      fireEvent.click(screen.getByRole('button', { name: 'Log set 2' }));
      fireEvent.click(screen.getByRole('button', { name: 'Delete set 2' }));
      fireEvent.click(screen.getByRole('button', { name: 'Log set 2' }));
      expect(loggedSets()).toHaveLength(2);
    });

    test('invalid typed weight keeps the previous value', () => {
      seedCurrent({ exercise: mockExercises[0], sets: [{ id: 's1', reps: 5, weight: 100 }] });
      resumeAt('/log/e');
      typeWeight('');
      expect(weightValue()).toBe('100');
    });

    test('switching to 5 snaps an off-grid weight onto the 5 lb wheel', () => {
      seedCurrent({ exercise: mockExercises[0], sets: [{ id: 's1', reps: 5, weight: 102.5 }] });
      resumeAt('/log/e');
      expect(stepRadio('2.5')).toHaveAttribute('aria-checked', 'true');
      fireEvent.click(stepRadio('5'));
      expect(weightValue()).toBe('105');
      expect(screen.getByRole('button', { name: 'Increase weight by 5' })).toBeInTheDocument();
    });
  });
});

describe('workout screen', () => {
  const NOW = new Date('2026-12-05T12:00:00Z').getTime();
  const bench = {
    id: 'd1', exercise: 1, sets: 3, reps_per_set: [10, 8, 8], weights_per_set: [145, 155, 165],
  };
  const squat = { id: 'd2', exercise: 2, sets: 1, reps_per_set: [5], weights_per_set: [200] };
  const row = { id: 'q1', exercise: { id: 3, name: 'Renegade Row', muscle_group: 'back' }, target_sets: 4 };
  const seedFull = (extra = {}) => saveDraft({
    ...newDraft('w', new Date(NOW - (23 * 60 + 14) * 1000)),
    exercises: [bench],
    current: { exercise: mockExercises[1], sets: [{ id: 's1', reps: 5, weight: 225 }], step: 0 },
    queue: [row],
    ...extra,
  });

  afterEach(() => jest.useRealTimers());

  test('one list: done rows with set summary + volume, in-progress, queued', () => {
    seedFull();
    renderAt('/log/w');
    expect(rowTexts()).toEqual([
      expect.stringMatching(/Done:Bench Press3 × 145–1654\.0k lb/),
      expect.stringMatching(/In progress:Squat1 set/),
      expect.stringMatching(/Queued:Renegade Row0\/4 sets/),
    ]);
  });

  test('subtitle: elapsed since draft start, done/total, running volume', () => {
    jest.useFakeTimers();
    jest.setSystemTime(NOW);
    seedFull();
    renderAt('/log/w');
    // 4010 done + 1125 in progress
    expect(screen.getByText('23:14 · 1/3 done · 5.1k vol')).toBeInTheDocument();
    act(() => { jest.advanceTimersByTime(1000); });
    expect(screen.getByText('23:15 · 1/3 done · 5.1k vol')).toBeInTheDocument();
  });

  test('tapping a queued row opens its exercise screen', () => {
    seedFull({ current: undefined });
    resumeAt('/log/w');
    fireEvent.click(screen.getByRole('button', { name: 'Log Renegade Row' }));
    expect(screen.getByRole('heading', { name: 'Renegade Row' })).toBeInTheDocument();
    expect(screen.getByText('Set 1 of 4')).toBeInTheDocument();
  });

  test('remove a done exercise via ⋯; Undo restores it at its position', async () => {
    seedFull({ exercises: [bench, squat], current: undefined, queue: [] });
    resumeAt('/log/w');
    fireEvent.click(screen.getByRole('button', { name: 'Bench Press actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove exercise' }));
    expect(rowTexts()).toEqual([expect.stringMatching(/Squat/)]);
    expect(getDraft('w').exercises.map((e) => e.id)).toEqual(['d2']);
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(getDraft('w').exercises.map((e) => e.id)).toEqual(['d1', 'd2']);
    expect(rowTexts()).toEqual([expect.stringMatching(/Bench Press/), expect.stringMatching(/Squat/)]);
  });

  test('remove a done exercise via the swipe action', async () => {
    seedFull({ exercises: [bench, squat], current: undefined, queue: [] });
    touchPhone();
    resumeAt('/log/w');
    await swipeOpen(screen.getByRole('button', { name: 'Edit Squat' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Squat' }));
    await waitFor(() => expect(getDraft('w').exercises.map((e) => e.id)).toEqual(['d1']));
    expect(await screen.findByRole('button', { name: 'Undo' })).toBeInTheDocument();
  });

  test('tapping a done row reopens it with its sets; Done puts it back in place', () => {
    seedFull({ exercises: [bench, squat], current: undefined, queue: [] });
    resumeAt('/log/w');
    fireEvent.click(screen.getByRole('button', { name: 'Edit Bench Press' }));
    expect(screen.getByRole('heading', { name: 'Bench Press' })).toBeInTheDocument();
    expect(screen.getAllByTestId('logged-set').map((r) => r.textContent))
      .toEqual(['10 × 145 lb', '8 × 155 lb', '8 × 165 lb']);
    fireEvent.click(screen.getByRole('button', { name: 'Log set 4' }));
    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    expect(rowTexts()).toEqual([
      expect.stringMatching(/Done:Bench Press4 ×/),
      expect.stringMatching(/Done:Squat/),
    ]);
    const saved = getDraft('w').exercises;
    expect(saved.map((e) => e.exercise)).toEqual([1, 2]);
    expect(saved[0].sets).toBe(4);
  });

  test('a reopened exercise stepped out of keeps its place and is saved there on Finish', async () => {
    seedFull({ exercises: [bench, squat], current: undefined, queue: [] });
    createWorkoutWithExercises.mockResolvedValue({ id: 8 });
    resumeAt('/log/w');
    fireEvent.click(screen.getByRole('button', { name: 'Edit Bench Press' }));
    fireEvent.click(screen.getByRole('button', { name: /back to workout/i }));
    expect(rowTexts()).toEqual([
      expect.stringMatching(/In progress:Bench Press3 sets/),
      expect.stringMatching(/Done:Squat/),
    ]);
    fireEvent.click(screen.getByRole('button', { name: /finish workout/i }));
    await screen.findByText(/^summary:/);
    const [, saved] = createWorkoutWithExercises.mock.calls[0];
    expect(saved.map((e) => e.exercise)).toEqual([1, 2]);
  });

  test('a reopened exercise emptied of sets is removed with Undo', async () => {
    seedFull({ exercises: [bench, squat], current: undefined, queue: [] });
    resumeAt('/log/w');
    fireEvent.click(screen.getByRole('button', { name: 'Edit Bench Press' }));
    for (let i = 0; i < 3; i += 1) fireEvent.click(screen.getByRole('button', { name: 'Delete set 1' }));
    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    expect(rowTexts()).toEqual([expect.stringMatching(/Done:Squat/)]);
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(getDraft('w').exercises.map((e) => e.id)).toEqual(['d1', 'd2']);
  });

  test('a reopened in-progress exercise keeps its place when an earlier row is removed', () => {
    const deadlift = { id: 'd3', exercise: 3, sets: 1, reps_per_set: [3], weights_per_set: [300] };
    seedFull({ exercises: [bench, squat, deadlift], current: undefined, queue: [] });
    resumeAt('/log/w');
    fireEvent.click(screen.getByRole('button', { name: 'Edit Squat' }));
    fireEvent.click(screen.getByRole('button', { name: /back to workout/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Bench Press actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove exercise' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue Squat' }));
    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    expect(getDraft('w').exercises.map((e) => e.exercise)).toEqual([2, 3]);
  });

  test('reopening and re-saving an exercise keeps a queued copy of it', () => {
    const benchAgain = { id: 'q2', exercise: mockExercises[0], target_sets: 3 };
    seedFull({ exercises: [bench], current: undefined, queue: [benchAgain] });
    resumeAt('/log/w');
    fireEvent.click(screen.getByRole('button', { name: 'Edit Bench Press' }));
    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    expect(getDraft('w').queue.map((q) => q.id)).toEqual(['q2']);
  });

  test('reopen + Done on an auto-named workout shows no rename toast', async () => {
    seedFull({ exercises: [bench, squat], current: undefined, queue: [] });
    resumeAt('/log/w');
    fireEvent.click(screen.getByRole('button', { name: 'Edit Bench Press' }));
    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    await act(async () => {});
    expect(screen.queryByText(/Renamed to/)).toBeNull();
  });

  test('Finish is disabled until a set is logged', () => {
    saveDraft(newDraft('fresh'));
    renderAt('/log/fresh');
    expect(screen.getByRole('button', { name: /finish workout/i })).toBeDisabled();
    expect(screen.getByText(/No exercises yet/)).toBeInTheDocument();
  });

  test('Finish is enabled with only an in-progress set', () => {
    seedFull({ exercises: [], queue: [] });
    renderAt('/log/w');
    expect(screen.getByRole('button', { name: /finish workout/i })).toBeEnabled();
  });

  test('labeled Add exercise button opens the selector', () => {
    seedFull();
    renderAt('/log/w');
    fireEvent.click(screen.getByRole('button', { name: 'Add exercise' }));
    expect(screen.getByText('selector')).toBeInTheDocument();
  });

  test('same layout on first load and after returning from an exercise', () => {
    seedFull();
    renderAt('/log/w');
    const before = { rows: rowTexts(), add: !!screen.getByRole('button', { name: 'Add exercise' }) };
    fireEvent.click(screen.getByRole('button', { name: 'Continue Squat' }));
    fireEvent.click(screen.getByRole('button', { name: /back to workout/i }));
    expect({ rows: rowTexts(), add: !!screen.getByRole('button', { name: 'Add exercise' }) }).toEqual(before);
    expect(screen.getByRole('button', { name: /finish workout/i })).toBeEnabled();
  });

  test('auto-rename after adding an exercise shows a toast', async () => {
    saveDraft({ ...newDraft('r'), exercises: [pe('x', 1)] });
    renderPick('/log/r', mockExercises[1]);
    fireEvent.click(screen.getByRole('button', { name: 'Log set 1' }));
    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    expect(screen.getByRole('textbox', { name: 'Workout name' })).toHaveValue('Chest and Leg Workout');
    expect(await screen.findByText('Renamed to Chest and Leg Workout')).toBeInTheDocument();
  });

  test('no rename toast on first load', async () => {
    saveDraft({ ...newDraft('r'), exercises: [pe('x', 1)] });
    renderAt('/log/r');
    expect(screen.getByRole('textbox', { name: 'Workout name' })).toHaveValue('Chest Workout');
    expect(screen.queryByText(/Renamed to/)).toBeNull();
  });

  test('a custom title is never auto-renamed', () => {
    saveDraft({ ...newDraft('r'), exercises: [pe('x', 1)] });
    renderPick('/log/r', mockExercises[1]);
    fireEvent.click(screen.getByRole('button', { name: /back to workout/i }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Workout name' }), { target: { value: 'Push' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add exercise' }));
    expect(getDraft('r').name).toBe('Push');
    expect(getDraft('r').isCustomName).toBe(true);
  });

  test('Discard via ⋯ confirms, deletes the draft and returns Home', async () => {
    seedFull();
    renderAt('/log/w');
    openDiscard();
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: /discard workout/i }));
    await screen.findByText('home');
    expect(getDraft('w')).toBeNull();
  });
});

test('← on the workout screen keeps the draft, without a toast', () => {
  seed();
  renderAt('/log/a');
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('home')).toBeInTheDocument();
  expect(screen.queryByText('Saved as draft')).not.toBeInTheDocument();
  expect(getDraft('a').exercises).toHaveLength(1);
});

test('← on an empty workout goes Home without a draft toast', () => {
  saveDraft(newDraft('e'));
  renderAt('/log/e');
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('home')).toBeInTheDocument();
  expect(screen.queryByText('Saved as draft')).not.toBeInTheDocument();
});

test('← after clearing the title of an otherwise empty workout shows no draft toast', () => {
  saveDraft({ ...newDraft('n'), name: '', isCustomName: true });
  resumeAt('/log/n');
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('home')).toBeInTheDocument();
  expect(screen.queryByText('Saved as draft')).not.toBeInTheDocument();
});

describe('supersets', () => {
  const [bench, squat, row] = mockExercises;
  const loggedSets = () => screen.queryAllByTestId('logged-set').map((r) => r.textContent);
  const heading = () => screen.getByRole('heading', { level: 1 }).textContent;
  const strip = () => within(screen.getByRole('list', { name: 'Superset' }));
  const current = () => strip().getByText((_, el) => el?.getAttribute('aria-current') === 'step').textContent;
  const log = (n) => fireEvent.click(screen.getByRole('button', { name: `Log set ${n}` }));
  const seedSuperset = (members, extra = {}) =>
    saveDraft({
      ...newDraft('s'),
      current: { step: 1, exercise: members[0].exercise, sets: members[0].sets, members, active: 0, lastLogged: null },
      ...extra,
    });
  let clock;

  beforeEach(() => {
    // the superset double-tap guard ignores logs < 400ms apart
    clock = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => (clock += 1000));
  });
  afterEach(() => jest.restoreAllMocks());

  test('"+ Superset" under the title opens the selector in superset mode excluding members', () => {
    saveDraft({ ...newDraft('s'), current: { step: 1, exercise: bench, sets: [] } });
    resumeAt('/log/s');
    expect(screen.queryByRole('list', { name: 'Superset' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /superset/i }));
    expect(screen.getByText('/log/s/add')).toBeInTheDocument();
    expect(screen.getByText('?superset=1&exclude=1')).toBeInTheDocument();
  });

  test('a partner from the selector joins: member strip with the current highlighted, chip at its end', () => {
    saveDraft({ ...newDraft('s'), current: { step: 1, exercise: bench, sets: [] } });
    renderPick('/log/s', row, { superset: true });
    expect(strip().getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Bench Press', '·Row']);
    expect(current()).toBe('Bench Press');
    expect(heading()).toBe('Bench Press');
    fireEvent.click(screen.getByRole('button', { name: /superset/i }));
    expect(screen.getByText('/log/s/add')).toBeInTheDocument();
    expect(screen.getByText('?superset=1&exclude=1%2C3')).toBeInTheDocument();
  });

  test('Log set auto-advances in added order and wraps; editing a set does not advance', () => {
    seedSuperset([{ exercise: bench, sets: [] }, { exercise: row, sets: [] }, { exercise: squat, sets: [] }]);
    resumeAt('/log/s');
    log(1);
    expect(current()).toBe('Row');
    expect(heading()).toBe('Row');
    log(1);
    expect(current()).toBe('Squat');
    log(1);
    expect(current()).toBe('Bench Press');
    expect(loggedSets()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Edit set 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Increase weight by 5' }));
    fireEvent.click(screen.getByRole('button', { name: 'Update set 1' }));
    expect(current()).toBe('Bench Press');
  });

  test("each member seeds wheels and shows its own sets and last-session values", async () => {
    getExerciseHistory.mockImplementation((id) =>
      Promise.resolve(id === 1
        ? [{ id: 8, date: '2026-12-01', workout_day: '2026-12-01', reps_per_set: [5], weights_per_set: [200] }]
        : [{ id: 9, date: '2026-12-01', workout_day: '2026-12-01', reps_per_set: [12], weights_per_set: [90] }]));
    seedSuperset([
      { exercise: bench, sets: [{ id: 'b1', reps: 5, weight: 200 }] },
      { exercise: row, sets: [] },
    ], { exercises: [] });
    // resume with Row current after Bench was logged
    const d = getDraft('s');
    saveDraft({ ...d, current: { ...d.current, exercise: row, sets: [], active: 1, lastLogged: 1 } });
    resumeAt('/log/s');
    expect(current()).toBe('Row');
    await waitFor(() => expect(screen.getByTestId('weight-value').textContent).toBe('90'));
    expect(loggedSets()).toEqual([]);
    log(1);
    expect(heading()).toBe('Bench Press');
    expect(loggedSets()).toEqual(['5 × 200 lb']);
    await waitFor(() => expect(screen.getAllByTestId('last-set').map((e) => e.textContent)).toEqual(['(last 5×200)']));
    await waitFor(() => expect(screen.getByTestId('weight-value').textContent).toBe('200'));
  });

  test('rest timer resets after every logged set, whichever member', () => {
    seedSuperset([{ exercise: bench, sets: [] }, { exercise: row, sets: [] }]);
    resumeAt('/log/s');
    log(1);
    const first = getDraft('s').restTimerStart;
    expect(first).not.toBeNull();
    log(1);
    const second = getDraft('s').restTimerStart;
    expect(second).toBeGreaterThan(first);
    expect(screen.getByTestId('rest-timer').textContent).toMatch(/since last set/);
  });

  test('Done drops empty members; a lone survivor is saved as a plain exercise', async () => {
    seedSuperset([{ exercise: bench, sets: [] }, { exercise: row, sets: [] }, { exercise: squat, sets: [] }]);
    resumeAt('/log/s');
    log(1); // Bench only
    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    const [entry, ...rest] = getDraft('s').exercises;
    expect(rest).toHaveLength(0);
    expect(entry).toMatchObject({ exercise: 1, sets: 1 });
    expect(entry.superset_group ?? null).toBeNull();
  });

  test('Finish saves the members with a shared superset_group, dropping empty ones', async () => {
    createWorkoutWithExercises.mockResolvedValue({ id: 5 });
    seedSuperset([{ exercise: bench, sets: [] }, { exercise: row, sets: [] }, { exercise: squat, sets: [] }]);
    resumeAt('/log/s');
    log(1); // Bench
    log(1); // Row
    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    const finish = screen.getByRole('button', { name: /finish workout/i });
    await waitFor(() => expect(finish).toBeEnabled());
    fireEvent.click(finish);
    await screen.findByText(/^summary:/);
    const [, saved] = createWorkoutWithExercises.mock.calls[0];
    expect(saved.map((e) => e.exercise)).toEqual([1, 3]);
    expect(saved[0].superset_group).not.toBeNull();
    expect(saved[0].superset_group).toBe(saved[1].superset_group);
  });

  test('a partner added after logging sets on a lone exercise is next in the round', () => {
    saveDraft({ ...newDraft('s'), current: { step: 1, exercise: bench, sets: [] } });
    const { unmount } = resumeAt('/log/s');
    log(1);
    unmount(); // the selector replaces the logger
    renderPick('/log/s', row, { superset: true });
    expect(current()).toBe('Row');
  });

  test('set-delete Undo survives the auto-advance to the next member', async () => {
    seedSuperset([
      { exercise: bench, sets: [{ id: 'b1', reps: 5, weight: 200 }, { id: 'b2', reps: 5, weight: 205 }] },
      { exercise: row, sets: [] },
    ]);
    resumeAt('/log/s');
    fireEvent.click(screen.getByRole('button', { name: 'Delete set 1' }));
    const undo = await screen.findByRole('button', { name: 'Undo' });
    log(2); // Bench set → advances to Row
    expect(current()).toBe('Row');
    fireEvent.click(undo);
    log(1); // Row → back to Bench
    expect(loggedSets()).toEqual(['5 × 200 lb', '5 × 205 lb', expect.any(String)]);
  });

  test('a restored superset entry never joins a newer superset (group numbers are not reused)', async () => {
    createWorkoutWithExercises.mockResolvedValue({ id: 6 });
    // group 1 (Bench+Row) was removed; Row's Undo is still pending. A new superset gets group 2.
    saveDraft({
      ...newDraft('s'),
      lastSupersetGroup: 1,
      current: { step: 1, exercise: bench, sets: [], active: 0,
        members: [{ exercise: bench, sets: [] }, { exercise: squat, sets: [] }] },
    });
    resumeAt('/log/s');
    log(1); log(1);
    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    expect(getDraft('s').exercises.map((e) => e.superset_group)).toEqual([2, 2]);
    expect(getDraft('s').lastSupersetGroup).toBe(2);
  });

  test('+ Superset before any set on a brand-new workout keeps the first exercise', () => {
    renderPick('/log/n', bench);
    fireEvent.click(screen.getByRole('button', { name: /superset/i }));
    expect(screen.getByText('selector')).toBeInTheDocument();
    expect(getDraft('n')?.current?.exercise?.id).toBe(1);
  });

  const member = (name) => strip().getByRole('button', { name: new RegExp(`^${name}`) });
  const finishedNames = () =>
    strip().queryAllByRole('button').filter((b) => b.dataset.finished === 'true').map((b) => b.textContent);
  // a real tap: pointer down/up, then click
  const tap = (el) => { fireEvent.pointerDown(el); fireEvent.pointerUp(el); fireEvent.click(el); };
  const trio = () => [{ exercise: bench, sets: [] }, { exercise: row, sets: [] }, { exercise: squat, sets: [] }];

  test('tapping a member jumps to it; the rotation continues from there', () => {
    seedSuperset(trio());
    resumeAt('/log/s');
    tap(member('Squat'));
    expect(current()).toBe('Squat');
    expect(heading()).toBe('Squat');
    log(1);
    expect(current()).toBe('Bench Press');
    expect(getDraft('s').current.members[2].sets).toHaveLength(1);
  });

  test('long-press (hold) finishes a member: struck through, skipped by auto-advance', async () => {
    seedSuperset(trio());
    resumeAt('/log/s');
    fireEvent.pointerDown(member('Row'));
    await act(() => new Promise((r) => setTimeout(r, 600)));
    fireEvent.pointerUp(member('Row'));
    fireEvent.click(member('Row')); // the click ending the hold doesn't restore it
    expect(finishedNames()).toEqual(['Row (finished)']);
    expect(current()).toBe('Bench Press');
    log(1);
    expect(current()).toBe('Squat');
    log(1);
    expect(current()).toBe('Bench Press');
  });

  test('a long hold on the current member finishes it; the release click on the new screen is ignored', async () => {
    seedSuperset(trio());
    resumeAt('/log/s');
    fireEvent.pointerDown(member('Bench Press'));
    await act(() => new Promise((r) => setTimeout(r, 1300)));
    fireEvent.pointerUp(member('Bench Press'));
    fireEvent.click(member('Bench Press'));
    expect(finishedNames()).toEqual(['Bench Press (finished)']);
    expect(current()).toBe('Row');
  });

  test('a slow mouse press switches, it does not finish', async () => {
    seedSuperset(trio());
    resumeAt('/log/s');
    // jsdom has no PointerEvent, so pointerType is set by hand
    const down = createEvent.pointerDown(member('Row'));
    Object.defineProperty(down, 'pointerType', { value: 'mouse' });
    fireEvent(member('Row'), down);
    await act(() => new Promise((r) => setTimeout(r, 600)));
    fireEvent.pointerUp(member('Row'));
    fireEvent.click(member('Row'));
    expect(finishedNames()).toEqual([]);
    expect(current()).toBe('Row');
  });

  test('a member jumped to stays current when a partner is added', () => {
    seedSuperset(trio());
    const { unmount } = resumeAt('/log/s');
    log(1); // Bench → Row
    tap(member('Squat'));
    unmount(); // the selector replaces the logger
    renderPick('/log/s', { id: 99, name: 'Curl', muscle_group: 'arms' }, { superset: true });
    expect(current()).toBe('Squat');
  });

  test('finishing the current member moves on to the next active one', () => {
    seedSuperset(trio());
    resumeAt('/log/s');
    fireEvent.contextMenu(member('Bench Press'));
    expect(finishedNames()).toEqual(['Bench Press (finished)']);
    expect(current()).toBe('Row');
  });

  test('tapping a finished member restores it to the rotation and makes it current', () => {
    seedSuperset(trio());
    resumeAt('/log/s');
    fireEvent.contextMenu(member('Row'));
    expect(finishedNames()).toEqual(['Row (finished)']);
    tap(member('Row'));
    expect(finishedNames()).toEqual([]);
    expect(current()).toBe('Row');
    log(1);
    expect(current()).toBe('Squat');
    log(1);
    expect(current()).toBe('Bench Press');
    log(1);
    expect(current()).toBe('Row');
  });

  test('one active member left: no auto-advance, rapid logs all count, last one cannot be finished', () => {
    seedSuperset([{ exercise: bench, sets: [] }, { exercise: row, sets: [] }]);
    resumeAt('/log/s');
    fireEvent.contextMenu(member('Row'));
    expect(current()).toBe('Bench Press');
    fireEvent.contextMenu(member('Bench Press')); // the last active member stays active
    expect(finishedNames()).toEqual(['Row (finished)']);
    Date.now.mockImplementation(() => (clock += 100)); // logs < 400ms apart
    log(1);
    log(2);
    log(3);
    expect(current()).toBe('Bench Press');
    expect(loggedSets()).toHaveLength(3);
    expect(getDraft('s').current.members[1].sets).toHaveLength(0);
  });

  test('"finished" is not saved with the draft', () => {
    seedSuperset(trio());
    const { unmount } = resumeAt('/log/s');
    log(1); // Bench → Row
    fireEvent.contextMenu(member('Squat'));
    expect(finishedNames()).toEqual(['Squat (finished)']);
    expect(JSON.stringify(getDraft('s'))).not.toMatch(/finished/i);
    unmount();
    resumeAt('/log/s');
    expect(finishedNames()).toEqual([]);
  });

  test('a pre-superset in-progress draft still loads as a single exercise', () => {
    saveDraft({ ...newDraft('s'), current: { step: 1, exercise: squat, sets: [{ id: 'q1', reps: 5, weight: 225 }] } });
    resumeAt('/log/s');
    expect(heading()).toBe('Squat');
    expect(loggedSets()).toEqual(['5 × 225 lb']);
    expect(screen.queryByRole('list', { name: 'Superset' })).toBeNull();
    expect(screen.getByRole('button', { name: /superset/i })).toBeInTheDocument();
  });
});

describe('superset card in the workout list', () => {
  const [bench, squat, row] = mockExercises;
  const heading = () => screen.getByRole('heading', { level: 1 }).textContent;
  const current = () => within(screen.getByRole('list', { name: 'Superset' }))
    .getByText((_, el) => el?.getAttribute('aria-current') === 'step').textContent;
  const loggedSets = () => screen.queryAllByTestId('logged-set').map((r) => r.textContent);
  const memberTexts = () => screen.getAllByTestId('superset-member').map((m) => m.textContent);
  const entry = (id, exercise, sets, extra = {}) => ({
    id, exercise, sets: sets.length, reps_per_set: sets.map(() => 10), weights_per_set: sets, ...extra,
  });
  // Bench (2 sets) + Row (2 sets, logged last) superset, then a plain Squat
  const benchA = entry('a1', 1, [100, 110], { superset_group: 1 });
  const rowA = entry('a2', 3, [80, 90], { superset_group: 1, last_logged: true });
  const squatA = entry('a3', 2, [200]);
  const seedDone = (extra = {}) => saveDraft({
    ...newDraft('c'), exercises: [benchA, rowA, squatA], lastSupersetGroup: 1, ...extra,
  });
  let clock;

  beforeEach(() => {
    clock = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => (clock += 1000));
  });
  afterEach(() => jest.restoreAllMocks());

  test('a superset is one card labelled Superset listing its members with set summaries', () => {
    seedDone();
    renderAt('/log/c');
    expect(rowTexts()).toEqual([
      expect.stringMatching(/^Done:Superset3\.8k lb/),
      expect.stringMatching(/Done:Squat1 × 200/),
    ]);
    expect(memberTexts()).toEqual(['Bench Press2 × 100–110', 'Row2 × 80–90']);
    expect(screen.getByText('2/2 done · 5.8k vol', { exact: false })).toBeInTheDocument();
  });

  test('tapping the card reopens the superset at the member after the last logged set', () => {
    seedDone({ exercises: [{ ...benchA, last_logged: true }, { ...rowA, last_logged: undefined }, squatA] });
    renderAt('/log/c');
    fireEvent.click(screen.getByRole('button', { name: 'Edit superset Bench Press · Row' }));
    expect(current()).toBe('Row');
    expect(heading()).toBe('Row');
    expect(loggedSets()).toEqual(['10 × 80 lb', '10 × 90 lb']);
  });

  test('the round wraps: Row logged last resumes at Bench; with no record, after the last member with the most sets', () => {
    seedDone();
    const { unmount } = renderAt('/log/c');
    fireEvent.click(screen.getByRole('button', { name: 'Edit superset Bench Press · Row' }));
    expect(current()).toBe('Bench Press');
    unmount();
    localStorage.clear();
    seedDone({ exercises: [entry('b1', 1, [100, 110], { superset_group: 1 }), entry('b2', 3, [80], { superset_group: 1 })] });
    renderAt('/log/c');
    fireEvent.click(screen.getByRole('button', { name: 'Edit superset Bench Press · Row' }));
    expect(current()).toBe('Row');
  });

  test('a reopened superset keeps logging and Done puts it back in place as one card', () => {
    seedDone();
    renderAt('/log/c');
    fireEvent.click(screen.getByRole('button', { name: 'Edit superset Bench Press · Row' }));
    fireEvent.click(screen.getByRole('button', { name: 'Log set 3' })); // Bench → advances to Row
    expect(current()).toBe('Row');
    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    expect(rowTexts()).toEqual([expect.stringMatching(/^Done:Superset/), expect.stringMatching(/Done:Squat/)]);
    const saved = getDraft('c').exercises;
    expect(saved.map((e) => e.exercise)).toEqual([1, 3, 2]);
    expect(saved[0].sets).toBe(3);
    expect(saved[0].superset_group).not.toBeUndefined();
    expect(saved[0].superset_group).toBe(saved[1].superset_group);
    // Bench was logged last: reopening continues at Row
    fireEvent.click(screen.getByRole('button', { name: 'Edit superset Bench Press · Row' }));
    expect(current()).toBe('Row');
  });

  test('a reopened superset can add members via + Superset', () => {
    seedDone();
    const { unmount } = renderAt('/log/c');
    fireEvent.click(screen.getByRole('button', { name: 'Edit superset Bench Press · Row' }));
    fireEvent.click(screen.getByRole('button', { name: /^\+? ?superset$/i }));
    expect(screen.getByText('/log/c/add')).toBeInTheDocument();
    expect(screen.getByText('?superset=1&exclude=1%2C3')).toBeInTheDocument();
    unmount();
    renderPick('/log/c', squat, { superset: true });
    // Row was logged last: the new member is next in the round
    expect(current()).toBe('Squat');
    fireEvent.click(screen.getByRole('button', { name: 'Log set 1' }));
    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    expect(memberTexts()).toEqual(['Bench Press2 × 100–110', 'Row2 × 80–90', expect.stringMatching(/^Squat1 ×/)]);
    // the old plain Squat stays a separate row
    expect(rowTexts()).toHaveLength(2);
    const groups = getDraft('c').exercises.map((e) => e.superset_group ?? null);
    expect(groups.slice(0, 3).every((g) => g != null && g === groups[0])).toBe(true);
    expect(groups[3]).toBeNull();
  });

  test('← from a superset keeps its sets in progress as one card, resumed at the current member', async () => {
    createWorkoutWithExercises.mockResolvedValue({ id: 12 });
    seedDone();
    renderAt('/log/c');
    fireEvent.click(screen.getByRole('button', { name: 'Edit superset Bench Press · Row' }));
    fireEvent.click(screen.getByRole('button', { name: 'Log set 3' }));
    fireEvent.click(screen.getByRole('button', { name: /back to workout/i }));
    expect(rowTexts()).toEqual([
      expect.stringMatching(/^In progress:Superset5 sets/),
      expect.stringMatching(/Done:Squat/),
    ]);
    expect(memberTexts()).toEqual(['Bench Press3 × 100–110', 'Row2 × 80–90']);
    fireEvent.click(screen.getByRole('button', { name: 'Continue superset Bench Press · Row' }));
    expect(current()).toBe('Row');
    fireEvent.click(screen.getByRole('button', { name: /back to workout/i }));
    fireEvent.click(screen.getByRole('button', { name: /finish workout/i }));
    await screen.findByText(/^summary:/);
    const [, saved] = createWorkoutWithExercises.mock.calls[0];
    expect(saved.map((e) => [e.exercise, e.sets])).toEqual([[1, 3], [3, 2], [2, 1]]);
    expect(saved[0].superset_group).not.toBeNull();
    expect(saved[0].superset_group).toBe(saved[1].superset_group);
    expect(saved[2].superset_group ?? null).toBeNull();
  });

  test('a new superset stepped out of shows as an in-progress card listing every member', () => {
    saveDraft({
      ...newDraft('c'),
      current: { step: 1, exercise: bench, sets: [], active: 0,
        members: [{ exercise: bench, sets: [] }, { exercise: row, sets: [] }] },
    });
    resumeAt('/log/c');
    fireEvent.click(screen.getByRole('button', { name: 'Log set 1' }));
    fireEvent.click(screen.getByRole('button', { name: /back to workout/i }));
    expect(rowTexts()).toEqual([expect.stringMatching(/^In progress:Superset1 set/)]);
    expect(memberTexts()).toEqual([expect.stringMatching(/^Bench Press1 ×/), 'Row0 sets']);
  });

  test('removing the card removes every member; Undo restores them in place', async () => {
    seedDone();
    renderAt('/log/c');
    fireEvent.click(screen.getByRole('button', { name: 'superset Bench Press · Row actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove superset' }));
    expect(rowTexts()).toEqual([expect.stringMatching(/Done:Squat/)]);
    expect(getDraft('c').exercises.map((e) => e.id)).toEqual(['a3']);
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(getDraft('c').exercises.map((e) => e.id)).toEqual(['a1', 'a2', 'a3']);
  });

  test('a reopened superset emptied of sets is removed with Undo', async () => {
    // reopened Bench+Row superset whose sets were all deleted
    const e1 = entry('e1', 1, [100], { superset_group: 1 });
    const e2 = entry('e2', 3, [80], { superset_group: 1, last_logged: true });
    seedDone({
      exercises: [squatA],
      current: { step: 1, exercise: bench, sets: [], active: 0, returnIndex: 0, returnEntry: [e1, e2],
        members: [{ exercise: bench, sets: [] }, { exercise: row, sets: [] }] },
    });
    resumeAt('/log/c');
    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    expect(rowTexts()).toEqual([expect.stringMatching(/Done:Squat/)]);
    expect(await screen.findByText('Superset removed')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(getDraft('c').exercises.map((e) => e.id)).toEqual(['e1', 'e2', 'a3']);
  });

  test('auto-naming treats superset members like any exercise', () => {
    saveDraft({
      ...newDraft('c'),
      current: { step: 1, exercise: bench, sets: [], active: 0,
        members: [{ exercise: bench, sets: [] }, { exercise: row, sets: [] }] },
    });
    resumeAt('/log/c');
    fireEvent.click(screen.getByRole('button', { name: 'Log set 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Log set 1' }));
    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    expect(screen.getByDisplayValue('Chest and Back Workout')).toBeInTheDocument();
  });
});

describe('reopened superset member emptied of sets', () => {
  const [bench, , row] = mockExercises;
  test('is dropped on Done with Undo that puts it back into the superset', async () => {
    const e1 = { id: 'e1', exercise: 1, sets: 1, reps_per_set: [10], weights_per_set: [100], superset_group: 4 };
    const e2 = { id: 'e2', exercise: 3, sets: 1, reps_per_set: [10], weights_per_set: [80], superset_group: 4 };
    const sq = { id: 'e3', exercise: 2, sets: 1, reps_per_set: [5], weights_per_set: [200] };
    // reopened: Bench keeps its set, Row's set was deleted
    saveDraft({
      ...newDraft('r'), exercises: [sq], lastSupersetGroup: 4,
      current: { step: 1, exercise: bench, sets: [{ id: 'b', reps: 10, weight: 100 }], active: 0,
        returnIndex: 0, returnEntry: [e1, e2],
        members: [{ exercise: bench, sets: [{ id: 'b', reps: 10, weight: 100 }] }, { exercise: row, sets: [] }] },
    });
    resumeAt('/log/r');
    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    expect(rowTexts()).toEqual([expect.stringMatching(/Done:Bench Press/), expect.stringMatching(/Done:Squat/)]);
    expect(await screen.findByText('Row removed')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    const saved = getDraft('r').exercises;
    expect(saved.map((e) => [e.exercise, e.superset_group ?? null])).toEqual([[1, 4], [3, 4], [2, null]]);
    expect(rowTexts()).toEqual([expect.stringMatching(/^Done:Superset/), expect.stringMatching(/Done:Squat/)]);
  });
});

describe('cardio exercise', () => {
  const running = mockExercises[3];
  const openCardio = (draft = newDraft('c')) => {
    saveDraft(draft);
    renderPick(`/log/${draft.id}`, running);
  };
  const typeInto = (button, input, value) => {
    fireEvent.click(screen.getByRole('button', { name: button }));
    const el = screen.getByRole('textbox', { name: input });
    fireEvent.change(el, { target: { value } });
    fireEvent.keyDown(el, { key: 'Enter' });
  };
  const finishWorkout = async () => {
    const finish = screen.getByRole('button', { name: /finish workout/i });
    await waitFor(() => expect(finish).toBeEnabled());
    fireEvent.click(finish);
    await screen.findByText(/^summary:/);
  };

  test('shows the cardio form, not sets/rest timer/superset', () => {
    openCardio();
    expect(screen.getByRole('heading', { name: 'Running' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Type duration' })).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Distance unit' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /log set/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/superset/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/since last set|rest/i)).not.toBeInTheDocument();
  });

  test('Save adds a cardio row; Finish saves a "Cardio Workout" with the cardio entry', async () => {
    createWorkoutWithExercises.mockResolvedValue({ id: 77 });
    openCardio();
    typeInto('Type duration', 'Duration (mm:ss)', '30:00');
    typeInto('Type distance', 'Distance (mi)', '3.1');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByTestId('workout-exercise')).toHaveTextContent('30:00 · 3.1 mi · 9:41/mi');
    expect(screen.getByTestId('workout-exercise')).not.toHaveTextContent(/sets?\b/);
    expect(screen.getByDisplayValue('Cardio Workout')).toBeInTheDocument();
    await finishWorkout();
    const [, entries, name] = createWorkoutWithExercises.mock.calls[0];
    expect(name).toBe('Cardio Workout');
    expect(entries).toEqual([
      expect.objectContaining({ exercise: 4, duration_sec: 1800, distance: 3.1, distance_unit: 'mi' }),
    ]);
  });

  test('a mixed workout keeps the strength name', async () => {
    createWorkoutWithExercises.mockResolvedValue({ id: 78 });
    openCardio({ ...newDraft('m'), exercises: [pe('x', 1)] });
    typeInto('Type duration', 'Duration (mm:ss)', '20:00');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByDisplayValue('Chest Workout')).toBeInTheDocument();
    await finishWorkout();
    const [, entries, name] = createWorkoutWithExercises.mock.calls[0];
    expect(name).toBe('Chest Workout');
    expect(entries[1]).toMatchObject({ exercise: 4, duration_sec: 1200, distance: null, distance_unit: null });
  });

  const run = (id, duration_sec, distance = null, distance_unit = null) => ({
    id, exercise: 4, sets: 0, reps_per_set: [], weights_per_set: [], duration_sec, distance, distance_unit,
  });
  const unitChecked = () =>
    screen.getAllByRole('radio').find((r) => r.getAttribute('aria-checked') === 'true').textContent;

  test('a new entry is prefilled from the last session of the exercise', async () => {
    getExerciseHistory.mockResolvedValue([
      { id: 9, date: '2026-11-28T12:00:00Z', workout_day: '2026-11-28', sets: 0, reps_per_set: [], weights_per_set: [],
        duration_sec: 1500, distance: '5.00', distance_unit: 'km' },
    ]);
    openCardio();
    await waitFor(() => expect(screen.getByTestId('duration-value')).toHaveTextContent('25:00'));
    expect(screen.getByTestId('distance-value')).toHaveTextContent('5');
    expect(unitChecked()).toBe('km');
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(getDraft('c').exercises).toEqual([
      expect.objectContaining({ exercise: 4, duration_sec: 1500, distance: 5, distance_unit: 'km' }),
    ]);
  });

  test('without history the form is empty and the unit is the last one used (else mi)', async () => {
    openCardio();
    expect(screen.getByTestId('duration-value')).toHaveTextContent('0:00');
    expect(unitChecked()).toBe('mi');
    fireEvent.click(screen.getByRole('radio', { name: 'km' }));
    typeInto('Type duration', 'Duration (mm:ss)', '20:00');
    typeInto('Type distance', 'Distance (km)', '4');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(getExerciseHistory).toHaveBeenCalled());

    // the next new entry (no distance in its history) defaults to km
    cleanup();
    openCardio(newDraft('c2'));
    expect(unitChecked()).toBe('km');
  });

  test('typing before the history arrives is not overwritten by the prefill', async () => {
    let resolve;
    getExerciseHistory.mockReturnValue(new Promise((r) => { resolve = r; }));
    openCardio();
    typeInto('Type duration', 'Duration (mm:ss)', '12:00');
    await act(async () => resolve([{ id: 9, duration_sec: 1500, distance: null, distance_unit: null }]));
    expect(screen.getByTestId('duration-value')).toHaveTextContent('12:00');
  });

  test('prefill uses the newest cardio session, preferring an entry already in this workout', async () => {
    getExerciseHistory.mockResolvedValue([
      { id: 8, duration_sec: null, distance: null, distance_unit: null, sets: 3, reps_per_set: [10, 10, 10] },
      { id: 9, duration_sec: 1500, distance: 5, distance_unit: 'km' },
    ]);
    openCardio();
    await waitFor(() => expect(screen.getByTestId('duration-value')).toHaveTextContent('25:00'));
    cleanup();
    openCardio({ ...newDraft('c3'), exercises: [run('r1', 900, 2, 'mi')] });
    await waitFor(() => expect(getExerciseHistory).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId('duration-value')).toHaveTextContent('15:00');
    expect(unitChecked()).toBe('mi');
  });

  test('picking a unit before the history arrives keeps it; duration is still prefilled', async () => {
    let resolve;
    getExerciseHistory.mockReturnValue(new Promise((r) => { resolve = r; }));
    openCardio();
    fireEvent.click(screen.getByRole('radio', { name: 'km' }));
    await act(async () => resolve([{ id: 9, duration_sec: 1500, distance: 3, distance_unit: 'mi' }]));
    expect(screen.getByTestId('duration-value')).toHaveTextContent('25:00');
    expect(unitChecked()).toBe('km');
    expect(screen.getByTestId('distance-value')).toHaveTextContent('—');
  });

  test('reopening an entry shows its values; Update edits only that entry', () => {
    saveDraft({ ...newDraft('u'), exercises: [run('r1', 600), pe('x', 1), run('r2', 1800, 3.1, 'mi')] });
    renderAt('/log/u');
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit Running' })[1]);
    expect(screen.getByTestId('duration-value')).toHaveTextContent('30:00');
    expect(screen.getByTestId('distance-value')).toHaveTextContent('3.1');
    typeInto('Type duration', 'Duration (mm:ss)', '31:00');
    fireEvent.click(screen.getByRole('button', { name: 'Update' }));
    const saved = getDraft('u').exercises;
    expect(saved.map((e) => [e.exercise, e.duration_sec ?? null])).toEqual([[4, 600], [1, null], [4, 1860]]);
    expect(saved[2]).toMatchObject({ distance: 3.1, distance_unit: 'mi' });
    expect(rowTexts()).toHaveLength(3);
  });

  test('clearing the duration on Update removes the entry; Undo restores it in place', async () => {
    saveDraft({ ...newDraft('d'), exercises: [pe('x', 1), run('r1', 1800, 3.1, 'mi')] });
    renderAt('/log/d');
    fireEvent.click(screen.getByRole('button', { name: 'Edit Running' }));
    typeInto('Type duration', 'Duration (mm:ss)', '0');
    fireEvent.click(screen.getByRole('button', { name: 'Update' }));
    expect(await screen.findByText('Running removed')).toBeInTheDocument();
    expect(getDraft('d').exercises.map((e) => e.id)).toEqual(['x']);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(getDraft('d').exercises.map((e) => e.id)).toEqual(['x', 'r1']);
    expect(rowTexts()[1]).toMatch(/30:00 · 3.1 mi/);
  });

  test('shows the last cardio session and a History sheet of cardio sessions', async () => {
    const year = new Date().getFullYear();
    getExerciseHistory.mockResolvedValue([
      { id: 10, date: `${year}-11-30T15:00:00Z`, workout_day: `${year}-11-30`, duration_sec: null, sets: 1, reps_per_set: [10], weights_per_set: [0] },
      { id: 9, date: `${year}-11-28T15:00:00Z`, workout_day: `${year}-11-28`, duration_sec: 1800, distance: '5.00', distance_unit: 'km', sets: 0, reps_per_set: [], weights_per_set: [] },
    ]);
    openCardio();
    expect(await screen.findByTestId('last-session-line')).toHaveTextContent('Last: 30:00 · 5 km · 6:00/km · Nov 28');
    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    const sheet = screen.getByRole('dialog');
    expect(sheet.textContent.replace(/\u00a0/g, ' ')).toMatch(/30:00 · 5 km · 6:00\/km/);
  });

  test('adding the same cardio exercise again creates a second entry', async () => {
    createWorkoutWithExercises.mockResolvedValue({ id: 79 });
    openCardio({ ...newDraft('t'), exercises: [run('r1', 600)] });
    typeInto('Type duration', 'Duration (mm:ss)', '15:00');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(rowTexts()).toHaveLength(2);
    await finishWorkout();
    const [, entries] = createWorkoutWithExercises.mock.calls[0];
    expect(entries.map((e) => [e.exercise, e.duration_sec])).toEqual([[4, 600], [4, 900]]);
  });

  test('resuming a draft restores its cardio entries and a reopened cardio entry', () => {
    saveDraft({
      ...newDraft('res'),
      exercises: [run('r1', 600)],
      current: { exercise: running, sets: [], step: 2, returnIndex: 1, returnEntry: run('r2', 1800, 5, 'km') },
    });
    resumeAt('/log/res');
    expect(screen.getByTestId('duration-value')).toHaveTextContent('30:00');
    expect(unitChecked()).toBe('km');
    expect(screen.getByRole('button', { name: 'Update' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /back to workout/i }));
    expect(rowTexts()).toEqual([expect.stringMatching(/10:00/), expect.stringMatching(/30:00 · 5 km/)]);
  });

  test('a template with cardio queues it with no target; opening it logs a cardio entry', async () => {
    createWorkoutWithExercises.mockResolvedValue({ id: 79 });
    saveDraft(draftFromTemplate({ name: 'Run + Bench', exercises: [
      { id: 30, exercise: running, order: 0, target_sets: null },
      { id: 31, exercise: mockExercises[0], order: 1, target_sets: 3 },
    ] }, 'tc'));
    renderAt('/log/tc');
    expect(rowTexts()).toEqual([
      expect.stringMatching(/Queued.*Running.*Cardio/),
      expect.stringMatching(/Queued.*Bench Press.*0\/3 sets/),
    ]);
    expect(rowTexts()[0]).not.toMatch(/sets/);
    fireEvent.click(screen.getByRole('button', { name: 'Log Running' }));
    expect(screen.getByRole('button', { name: 'Type duration' })).toBeInTheDocument();
    typeInto('Type duration', 'Duration (mm:ss)', '10:00');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(getDraft('tc').queue.map((q) => q.exercise.id)).toEqual([1]);
    expect(rowTexts()[0]).toMatch(/Running.*10:00/);
    await finishWorkout();
    const [, entries, name] = createWorkoutWithExercises.mock.calls[0];
    expect(name).toBe('Run + Bench');
    expect(entries).toEqual([expect.objectContaining({ exercise: 4, duration_sec: 600 })]);
  });

  test('a queued template cardio exercise opens prefilled from its last session', async () => {
    getExerciseHistory.mockResolvedValue([
      { id: 9, date: '2026-11-28T12:00:00Z', workout_day: '2026-11-28', sets: 0, reps_per_set: [], weights_per_set: [],
        duration_sec: 1500, distance: '5.00', distance_unit: 'km' },
    ]);
    saveDraft(draftFromTemplate({ name: 'Run', exercises: [
      { id: 30, exercise: running, order: 0, target_sets: null },
    ] }, 'tp'));
    renderAt('/log/tp');
    fireEvent.click(screen.getByRole('button', { name: 'Log Running' }));
    await waitFor(() => expect(screen.getByTestId('duration-value')).toHaveTextContent('25:00'));
    expect(unitChecked()).toBe('km');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(getDraft('tp').queue).toEqual([]);
    expect(getDraft('tp').exercises).toEqual([
      expect.objectContaining({ exercise: 4, duration_sec: 1500, distance: 5, distance_unit: 'km' }),
    ]);
  });
});


test('tapping the exercise name opens its detail page; back resumes the exercise with its sets', () => {
  seed();
  render(
    <MemoryRouter initialEntries={['/log/b/exercise/2']}><NavigationProvider seed={false}>
      <Routes>
        <Route path="/log/:draftId" element={<WorkoutLoggerPage />} />
        <Route path="/log/:draftId/exercise/:itemKey" element={<WorkoutLoggerPage />} />
        <Route path="/exercises/:id" element={<Probe label="exercise" />} />
      </Routes>
    </NavigationProvider></MemoryRouter>
  );
  fireEvent.click(within(screen.getByRole('heading', { name: 'Squat' })).getByRole('button', { name: 'Squat' }));
  expect(screen.getByText('exercise:2')).toBeInTheDocument();
  const d = getDraft('b');
  expect(d.current.exercise.id).toBe(2);
  expect(d.current.sets).toHaveLength(1);
  cleanup();
  resumeAt('/log/b');
  expect(screen.getByRole('heading', { name: 'Squat' })).toBeInTheDocument();
  expect(screen.getAllByTestId('logged-set').map((r) => r.textContent)).toEqual(['5 × 225 lb']);
});

// Open the exercise screen as the selector leaves it: the pick saved, the URL on its exercise
// (a superset's key is its first member; the logger replaces a key that isn't the open one).
function renderPick(path, exercise, { superset = false } = {}) {
  savePick(path.split('/').pop(), { exercise, superset });
  return renderAt(`${path}/exercise/${exercise.id}`);
}

function AuthWithBack() {
  const nav = useNav();
  return <button type="button" onClick={() => nav.back()}>auth</button>;
}

test('no-user redirect leaves no back step to the logger', async () => {
  const user = mockAuthCtx.user;
  saveDraft({ ...newDraft('d1'), exercises: [pe('x', 1)] });
  const tree = () => (
    <MemoryRouter initialEntries={['/analytics', '/log/d1']} initialIndex={1}><NavigationProvider seed={false}>
      <Routes>
        <Route path="/analytics" element={<Probe label="progress" />} />
        <Route path="/log/:draftId" element={<WorkoutLoggerPage />} />
        <Route path="/auth" element={<AuthWithBack />} />
      </Routes>
    </NavigationProvider></MemoryRouter>
  );
  try {
    const view = render(tree());
    mockAuthCtx.user = null; // logged out while the logger is open
    view.rerender(tree());
    fireEvent.click(await screen.findByRole('button', { name: 'auth' }));
    expect(await screen.findByText('progress')).toBeInTheDocument();
  } finally {
    mockAuthCtx.user = user;
  }
});

// Ticket 06 (orchestrator): the current exercise always has a row on the workout, even without sets, so it is
// never unreachable (e.g. after a resume).
describe('a current exercise without sets', () => {
  it('is listed on the workout as a Continue row that reopens it', async () => {
    saveDraft({ ...newDraft('z'), exercises: [pe('x', 1)], current: { exercise: mockExercises[0], sets: [], step: 2 } });
    renderAt('/log/z');
    fireEvent.click(await screen.findByRole('button', { name: `Continue ${mockExercises[0].name}, no sets yet` }));
    expect(await screen.findByRole('heading', { name: mockExercises[0].name })).toBeInTheDocument();
  });
});
