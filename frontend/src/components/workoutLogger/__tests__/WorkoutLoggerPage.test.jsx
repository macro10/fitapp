import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useParams } from 'react-router-dom';
import WorkoutLoggerPage from '../WorkoutLoggerPage';
import { newDraft, saveDraft, getDraft } from '../../../utils/workoutDrafts';
import { createWorkoutWithExercises } from '../../../api';

jest.mock('../../../api', () => ({ createWorkoutWithExercises: jest.fn() }));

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
  mockUpsertWorkout.mockReset();
});

test('resuming a draft restores its name, completed exercises and in-progress sets', async () => {
  seed();
  renderAt('/log/b');
  expect(screen.getByDisplayValue('My Legs')).toBeInTheDocument();
  expect(screen.getByText('Squat')).toBeInTheDocument(); // review step header
  expect(screen.getByText(/5 reps @ 225 lbs/)).toBeInTheDocument();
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

test('Cancel deletes only this draft and does not rewrite it afterwards', async () => {
  seed();
  renderAt('/log/b');
  fireEvent.click(screen.getByTitle('Cancel Workout'));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: /cancel workout/i }));
  await screen.findByText('home');
  expect(getDraft('b')).toBeNull();
  expect(getDraft('a')).not.toBeNull();
  expect(localStorage.getItem('inProgressWorkout')).toBeNull();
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
