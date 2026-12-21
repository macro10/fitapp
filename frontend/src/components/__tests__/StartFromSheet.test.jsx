// From a muscle group's sheet on Progress, through the filtered selector, into the workout.
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import MuscleGroupSheet from '../analytics/cards/MuscleGroupSheet';
import ExerciseSelectorPage from '../workoutLogger/ExerciseSelectorPage';
import WorkoutLoggerPage from '../workoutLogger/WorkoutLoggerPage';
import { PreferencesProvider } from '../../contexts/PreferencesContext';
import { getExerciseHistory, getMuscleGroup, getProfile } from '../../api';
import { getDraft, listDrafts, newDraft, saveDraft } from '../../utils/workoutDrafts';

import { loggerRoutes } from '../../testUtils/loggerRoutes';
import { NavigationProvider } from '../../contexts/NavigationContext';
jest.mock('../../api', () => ({
  getMuscleGroup: jest.fn(),
  getExerciseHistory: jest.fn(),
  getProfile: jest.fn(),
}));

const BENCH = { id: 1, name: 'Bench Press', muscle_group: 'chest' };
const SQUAT = { id: 2, name: 'Squat', muscle_group: 'legs' };
const ROW = { id: 3, name: 'Row', muscle_group: 'back' };
const RUN = { id: 4, name: 'Running', muscle_group: 'legs', category: 'cardio' };
const mockExercises = [BENCH, SQUAT, ROW, RUN];
const mockExerciseCtx = {
  exercises: mockExercises,
  exerciseMap: Object.fromEntries(mockExercises.map((e) => [e.id, e])),
  loading: false,
  loadExercises: () => Promise.resolve(),
};
const mockWorkoutCtx = { workouts: [], upsertWorkout: jest.fn() };
const mockAuthCtx = { user: { id: 1 }, isAuthenticated: true };
jest.mock('../../contexts/ExerciseContext', () => ({ useExercises: () => mockExerciseCtx }));
jest.mock('../../contexts/WorkoutContext', () => ({ useWorkouts: () => mockWorkoutCtx }));
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => mockAuthCtx }));

const NEVER = {
  recent_sets: 0, usual_sets: null, weeks: [{ start: '2026-12-10', sets: 0 }],
  exercises: [], also_worked_by: [], last_trained: null,
};
const benchEntry = { id: 'x', exercise: 1, sets: 1, reps_per_set: [10], weights_per_set: [100], weight_unit: 'lb' };
const legsDay = { ...newDraft('d1'), name: 'Leg day', isCustomName: true, exercises: [benchEntry] };

function Chrome() {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  return <><button onClick={() => navigate(-1)}>browser back</button><output data-testid="url">{pathname + search}</output></>;
}
const url = () => screen.getByTestId('url').textContent;

const openSheet = (group = 'legs') => render(
  <MemoryRouter initialEntries={['/', '/analytics']}><NavigationProvider seed={false}>
    <PreferencesProvider>
      <Chrome />
      <Routes>
        <Route path="/" element={<div>home</div>} />
        <Route path="/analytics" element={<MuscleGroupSheet group={group} open onOpenChange={() => {}} />} />
        {loggerRoutes()}
      </Routes>
    </PreferencesProvider>
  </NavigationProvider></MemoryRouter>
);
const tap = async (name) => fireEvent.click(await screen.findByRole('button', { name }));
const pickSquat = () => tap(/^Squat/);

beforeEach(() => {
  localStorage.clear();
  getMuscleGroup.mockResolvedValue(NEVER);
  getExerciseHistory.mockResolvedValue([]);
  getProfile.mockResolvedValue({ weight_unit: 'lb' });
});

test.each([
  ['chest', 'Start a chest workout'], ['back', 'Start a back workout'], ['shoulders', 'Start a shoulders workout'],
  ['arms', 'Start an arms workout'], ['legs', 'Start a legs workout'], ['core', 'Start a core workout'],
])('%s: "%s", also when never trained', async (group, name) => {
  openSheet(group);
  await tap(name);
  expect(url()).toBe(`/workout/exercise-selector?group=${group}`);
});

test('starts a workout with a pick from the group; back goes to its workout, then Progress, never the selector', async () => {
  openSheet();
  await tap('Start a legs workout');
  expect(screen.queryByRole('button', { name: /^Bench Press/ })).not.toBeInTheDocument();
  await pickSquat();
  expect(screen.getByRole('heading', { name: 'Squat' })).toBeInTheDocument();
  // The pick replaced the selector's entry with the workout (ADR 0009: back from an exercise is its workout).
  fireEvent.click(screen.getByText('browser back'));
  expect(url()).toMatch(/^\/log\/[^/]+$/);
  fireEvent.click(screen.getByText('browser back'));
  expect(url()).toBe('/analytics');
});

test('back from the selector goes to Progress', async () => {
  openSheet();
  await tap('Start a legs workout');
  fireEvent.click(screen.getAllByRole('button', { name: 'Back' })[0]); // the second is the muscle chip
  expect(url()).toBe('/analytics');
});

test('with workouts in progress it adds to the one the resume bar shows', async () => {
  saveDraft(legsDay, new Date(2026, 11, 2));
  saveDraft({ ...legsDay, id: 'newer', createdAt: '2026-12-03T00:00:00Z' }, new Date(2026, 11, 1));
  openSheet();
  await tap('Add legs exercises');
  expect(url()).toBe('/workout/exercise-selector?draft=d1&group=legs');
});

test('the button follows workouts started or finished elsewhere', async () => {
  openSheet();
  await screen.findByRole('button', { name: 'Start a legs workout' });
  act(() => { saveDraft(legsDay); });
  expect(screen.getByRole('button', { name: 'Add legs exercises' })).toBeInTheDocument();
  // another tab's write that this tab was not told about yet
  localStorage.clear();
  await tap('Add legs exercises');
  expect(url()).toBe('/workout/exercise-selector?group=legs');
});

describe('adding to a workout in progress loses nothing', () => {
  const add = async (current) => {
    saveDraft({ ...legsDay, current });
    openSheet();
    await tap('Add legs exercises');
    await pickSquat();
    const draft = getDraft('d1');
    expect(listDrafts()).toHaveLength(1);
    expect(draft).toMatchObject({ name: 'Leg day', isCustomName: true, current: { exercise: SQUAT } });
    return draft;
  };
  const exerciseIds = (draft) => draft.exercises.map((e) => e.exercise);

  test('sets of the open exercise', async () => {
    const draft = await add({ exercise: ROW, sets: [{ id: 's', reps: 5, weight: 135 }], step: 2 });
    expect(draft.exercises).toEqual([benchEntry, expect.objectContaining({ exercise: 3, reps_per_set: [5], weights_per_set: [135] })]);
    expect(draft.queue).toEqual([]);
  });

  test('an open exercise without sets waits in the workout', async () => {
    const draft = await add({ exercise: ROW, sets: [], step: 2, targetSets: 3 });
    expect(exerciseIds(draft)).toEqual([1]);
    expect(draft.queue).toEqual([expect.objectContaining({ exercise: ROW, target_sets: 3 })]);
    await tap(/back to workout/i);
    expect(screen.getByText('Row')).toBeInTheDocument();
  });

  test('a superset member without sets waits while the other keeps its sets', async () => {
    const draft = await add({
      exercise: ROW, sets: [], step: 2, active: 0,
      members: [{ exercise: ROW, sets: [] }, { exercise: BENCH, sets: [{ id: 's', reps: 8, weight: 95 }] }],
    });
    expect(exerciseIds(draft)).toEqual([1, 1]);
    expect(draft.queue.map((q) => q.exercise)).toEqual([ROW]);
  });

  test.each([
    ['with its sets', [{ id: 's', reps: 10, weight: 100 }]],
    ['with its sets deleted', []],
  ])('a superset partner added to a reopened entry %s waits', async (_, sets) => {
    const draft = await add({
      exercise: ROW, sets: [], step: 2, active: 1, returnIndex: 0, returnEntry: { ...benchEntry, id: 'again' },
      members: [{ exercise: BENCH, sets }, { exercise: ROW, sets: [] }],
    });
    expect(exerciseIds(draft)).toEqual([1, 1]);
    expect(draft.queue.map((q) => q.exercise)).toEqual([ROW]);
  });

  test('a reopened cardio entry goes back to its place', async () => {
    const run = { id: 'r', exercise: 4, sets: 0, reps_per_set: [], weights_per_set: [], duration_sec: 1800 };
    const draft = await add({ exercise: RUN, sets: [], step: 2, returnIndex: 0, returnEntry: run });
    expect(draft.exercises).toEqual([run, benchEntry]);
  });
});

test('a failed load still offers the button; while loading it waits', async () => {
  let fail;
  getMuscleGroup.mockReturnValue(new Promise((_, reject) => { fail = reject; }));
  openSheet();
  const sheet = within(screen.getByRole('dialog'));
  expect(sheet.queryByRole('button', { name: 'Start a legs workout' })).not.toBeInTheDocument();
  await act(async () => fail(new Error('offline')));
  expect(sheet.getByRole('button', { name: 'Start a legs workout' })).toBeInTheDocument();
});
