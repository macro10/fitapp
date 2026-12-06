import { StrictMode } from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import FinishSummaryPage from '../FinishSummaryPage';
import { getExerciseHistory, getWorkoutDetail, createTemplate } from '../../../api';

jest.mock('../../../api', () => ({
  getExerciseHistory: jest.fn(),
  getWorkoutDetail: jest.fn(),
  createTemplate: jest.fn(),
}));
jest.mock('../../../hooks/use-toast', () => ({ useToast: () => ({ toast: jest.fn() }) }));

const bench = { id: 1, name: 'Bench Press', muscle_group: 'chest' };
const row = { id: 5, name: 'Renegade Row', muscle_group: 'back' };

const saved = {
  id: 20,
  name: 'Chest and Back Workout',
  date: '2026-12-05T18:00:00Z',
  total_volume: 5000,
  performed_exercises: [
    { id: 41, exercise: row, sets: 2, reps_per_set: [10, 10], weights_per_set: [50, 50] },
    { id: 40, exercise: bench, sets: 3, reps_per_set: [8, 8, 6], weights_per_set: [145, 155, 165] },
  ],
};
const earlier = { id: 12, name: 'Chest and Back Workout', date: '2026-12-01T18:00:00Z', total_volume: 4000 };
const older = { id: 9, name: 'Chest and Back Workout', date: '2026-11-20T18:00:00Z', total_volume: 9000 };
const other = { id: 15, name: 'Leg Workout', date: '2026-12-03T18:00:00Z', total_volume: 8000 };

let mockWorkoutCtx;
const mockExerciseCtx = { exerciseMap: { 1: bench, 5: row } };
jest.mock('../../../contexts/WorkoutContext', () => ({ useWorkouts: () => mockWorkoutCtx }));
jest.mock('../../../contexts/ExerciseContext', () => ({ useExercises: () => mockExerciseCtx }));

const setWorkouts = (workouts) => { mockWorkoutCtx = { workouts }; };

const history = {
  1: [
    { workout_id: 20, sets: 3, weights_per_set: [145, 155, 165] }, // this workout
    { workout_id: 12, sets: 2, weights_per_set: [150, 160] },
  ],
  5: [{ workout_id: 12, sets: 2, weights_per_set: [55, 55] }],
};

const renderAt = (state = { durationMs: 47 * 60000 }) =>
  render(
    <StrictMode>
      <MemoryRouter initialEntries={[{ pathname: '/workouts/20/summary', state }]}>
        <Routes>
          <Route path="/" element={<div>home</div>} />
          <Route path="/workouts/:id/summary" element={<FinishSummaryPage />} />
        </Routes>
      </MemoryRouter>
    </StrictMode>
  );

beforeEach(() => {
  sessionStorage.clear();
  getExerciseHistory.mockReset();
  getExerciseHistory.mockImplementation((id) => Promise.resolve(history[id] || []));
  getWorkoutDetail.mockReset();
  createTemplate.mockReset();
  setWorkouts([saved, earlier, other, older]);
});

const stat = (label) => screen.getByText(label).nextSibling.textContent;

test('shows duration, volume, exercises and sets', async () => {
  renderAt();
  expect(screen.getByRole('heading', { name: 'Chest and Back Workout' })).toBeInTheDocument();
  expect(screen.getByText('Workout saved')).toBeInTheDocument();
  expect(stat('Duration')).toBe('47 min');
  expect(stat('Volume')).toBe('5.0k lb');
  expect(stat('Exercises')).toBe('2');
  expect(stat('Sets')).toBe('5');
  await screen.findAllByTestId('pr-row');
});

test('calls out PRs against prior sessions, ignoring this workout', async () => {
  renderAt();
  const rows = await screen.findAllByTestId('pr-row');
  expect(rows.map((r) => r.textContent)).toEqual(['Bench Press165 lb · prev 160 lb']);
  expect(screen.getByText('New PR')).toBeInTheDocument();
  expect(getExerciseHistory).toHaveBeenCalledWith('1', 100);
});

test('shows the volume change vs the most recent workout with the same name', async () => {
  renderAt();
  const section = screen.getByRole('region', { name: /compared with last time/i });
  expect(section).toHaveTextContent('+1.0k lb (+25%)');
  expect(section).toHaveTextContent('vs last Chest and Back Workout · Dec 1');
  await screen.findAllByTestId('pr-row');
});

test('no PRs and no previous workout: PR section hidden, neutral comparison copy', async () => {
  getExerciseHistory.mockImplementation(() => Promise.resolve([]));
  setWorkouts([saved, other]);
  renderAt();
  await waitFor(() => expect(getExerciseHistory).toHaveBeenCalled());
  await waitFor(() => expect(screen.getByRole('region', { name: /compared with last time/i }))
    .toHaveTextContent(/first time logging this workout/i));
  expect(screen.queryByRole('region', { name: /personal records/i })).toBeNull();
  expect(screen.queryByTestId('pr-row')).toBeNull();
});

test('while the workout list is loading, the comparison shows a neutral loading state', async () => {
  mockWorkoutCtx = { workouts: [saved], loading: true };
  renderAt();
  expect(screen.getByRole('region', { name: /compared with last time/i })).toHaveTextContent(/loading comparison/i);
  await screen.findAllByTestId('pr-row');
});

test('history failures just hide PRs', async () => {
  getExerciseHistory.mockRejectedValue(new Error('down'));
  renderAt();
  await waitFor(() => expect(getExerciseHistory).toHaveBeenCalled());
  await new Promise((r) => setTimeout(r, 0));
  expect(screen.queryByTestId('pr-row')).toBeNull();
  expect(screen.getByText('Workout saved')).toBeInTheDocument();
});

test('deep link without duration state: no duration stat, details fetched', async () => {
  setWorkouts([{ ...saved, performed_exercises: undefined }, earlier]);
  getWorkoutDetail.mockResolvedValue(saved);
  renderAt(null);
  expect(await screen.findByText('Workout saved')).toBeInTheDocument();
  expect(screen.queryByText('Duration')).toBeNull();
  expect(stat('Sets')).toBe('5');
  await screen.findAllByTestId('pr-row');
});

test('Save as template opens the shared sheet and saves the exercises', async () => {
  createTemplate.mockResolvedValue({ id: 3 });
  renderAt();
  fireEvent.click(screen.getByRole('button', { name: /save as template/i }));
  const sheet = await screen.findByRole('dialog');
  expect(within(sheet).getByText('Bench Press')).toBeInTheDocument();
  fireEvent.click(within(sheet).getByRole('button', { name: /save template/i }));
  await waitFor(() => expect(createTemplate).toHaveBeenCalledWith({
    name: 'Chest and Back Workout',
    exercises: [{ exercise_id: 1, target_sets: 3 }, { exercise_id: 5, target_sets: 2 }],
  }));
});

test('Done returns Home at the top', async () => {
  sessionStorage.setItem('homeScrollY', JSON.stringify({ y: 500, at: Date.now() }));
  renderAt();
  await screen.findAllByTestId('pr-row');
  fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
  expect(screen.getByText('home')).toBeInTheDocument();
  expect(sessionStorage.getItem('homeScrollY')).toBeNull();
});

describe('superset grouping', () => {
  const fly = { id: 7, name: 'Cable Fly', muscle_group: 'chest' };
  const withSuperset = {
    ...saved,
    performed_exercises: [
      { id: 40, exercise: bench, sets: 3, reps_per_set: [8, 8, 6], weights_per_set: [145, 155, 165], superset_group: 2 },
      { id: 41, exercise: fly, sets: 1, reps_per_set: [12], weights_per_set: [30] },
      { id: 42, exercise: row, sets: 2, reps_per_set: [10, 10], weights_per_set: [50, 50], superset_group: 2 },
    ],
  };
  const topItems = () => within(screen.getByRole('list', { name: 'Exercises' })).getAllByRole('listitem')
    .filter((li) => li.parentElement.getAttribute('aria-label') === 'Exercises');

  test('superset members show together under a Superset label, in member order; PRs/volume unchanged', async () => {
    setWorkouts([withSuperset, earlier]);
    renderAt();
    const items = topItems();
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveAttribute('data-testid', 'superset-group');
    expect(within(items[0]).getByText('Superset')).toBeInTheDocument();
    const members = within(items[0]).getAllByTestId('superset-member');
    expect(members.map((m) => m.textContent)).toEqual([
      expect.stringMatching(/^Bench Press3 sets/),
      expect.stringMatching(/^Renegade Row2 sets/),
    ]);
    expect(items[1]).toHaveTextContent(/^Cable Fly1 set/);
    expect(stat('Exercises')).toBe('3');
    expect(stat('Volume')).toBe('5.0k lb');
    const prs = await screen.findAllByTestId('pr-row');
    expect(prs.map((r) => r.textContent)).toEqual(['Bench Press165 lb · prev 160 lb']);
  });

  test('a workout without supersets lists each exercise on its own, no Superset label', async () => {
    renderAt();
    const items = topItems();
    expect(items.map((li) => li.textContent)).toEqual([
      expect.stringMatching(/^Bench Press3 sets/),
      expect.stringMatching(/^Renegade Row2 sets/),
    ]);
    expect(screen.queryByTestId('superset-group')).toBeNull();
    await screen.findAllByTestId('pr-row');
  });
});
