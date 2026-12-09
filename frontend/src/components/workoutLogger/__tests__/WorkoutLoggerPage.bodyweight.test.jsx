// Logging a Bodyweight Exercise (body_weight_share set): added-weight wheel, "Using … (date)" line.
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import WorkoutLoggerPage from '../WorkoutLoggerPage';
import { Toaster } from '../../ui/toaster';
import { toast } from '../../../hooks/use-toast';
import { newDraft, saveDraft, getDraft } from '../../../utils/workoutDrafts';
import { getBodyWeightEntries, getExerciseHistory } from '../../../api';
import { daysBefore, utcDateKey } from '../../../utils/bodyWeight';
import { formatShortDate } from '../../../utils/formatDate';

jest.mock('../../../api', () => ({
  createWorkoutWithExercises: jest.fn(),
  getExerciseHistory: jest.fn(),
  getBodyWeightEntries: jest.fn(),
}));

const mockExercises = [
  { id: 1, name: 'Bench Press', muscle_group: 'chest' },
  { id: 5, name: 'Pullups', muscle_group: 'back', category: 'strength', body_weight_share: 100 },
];
const mockExerciseCtx = {
  exercises: mockExercises,
  exerciseMap: Object.fromEntries(mockExercises.map((e) => [e.id, e])),
  loading: false,
  loadExercises: () => Promise.resolve(),
};
const mockWorkoutCtx = { workouts: [], upsertWorkout: jest.fn() };
const mockAuthCtx = { user: { id: 1 } };
let mockUnit = 'lb';
jest.mock('../../../contexts/ExerciseContext', () => ({ useExercises: () => mockExerciseCtx }));
jest.mock('../../../contexts/WorkoutContext', () => ({ useWorkouts: () => mockWorkoutCtx }));
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => mockAuthCtx }));
jest.mock('../../../contexts/PreferencesContext', () => ({
  useWeightUnit: () => mockUnit,
  usePreferences: () => ({ weightUnit: mockUnit, setWeightUnit: async () => true }),
}));

const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/log/:draftId" element={<WorkoutLoggerPage />} />
        <Route path="/body-weight" element={<div>body weight screen</div>} />
      </Routes>
      <Toaster />
    </MemoryRouter>
  );

const today = utcDateKey(); // entries match the server's (UTC) workout date
const yesterday = daysBefore(today, 1);
const tomorrow = daysBefore(today, -1);
const seedCurrent = (exercise, sets = [], weightUnit = mockUnit) =>
  saveDraft({ ...newDraft('bw'), current: { step: 1, exercise, sets, weightUnit } });
const loggedSets = () => screen.queryAllByTestId('logged-set').map((r) => r.textContent);
const pullups = mockExercises[1];

beforeEach(() => {
  act(() => { toast({ title: '' }).dismiss(); });
  localStorage.clear();
  mockUnit = 'lb';
  getExerciseHistory.mockResolvedValue([]);
  getBodyWeightEntries.mockReset();
  getBodyWeightEntries.mockResolvedValue([
    { id: 2, date: tomorrow, weight: 200, weight_unit: 'lb' }, // future: not counted
    { id: 1, date: yesterday, weight: 195, weight_unit: 'lb' },
  ]);
});

test('wheel is "Added weight", starts at 0 and shows the body weight used (on/before today)', async () => {
  seedCurrent(pullups);
  renderAt('/log/bw');
  expect(screen.getByText('Added weight (lb)')).toBeInTheDocument();
  expect(screen.getByTestId('weight-value')).toHaveTextContent(/^0$/);
  const using = await screen.findByTestId('body-weight-used');
  expect(using).toHaveTextContent(`Using 195 lb (${formatShortDate(yesterday)})`);
});

test('logged sets and the delete Undo read "BW" / "BW + added"', async () => {
  seedCurrent(pullups, [{ id: 's1', reps: 10, weight: 0 }, { id: 's2', reps: 6, weight: 25 }]);
  renderAt('/log/bw');
  await screen.findByTestId('body-weight-used');
  expect(loggedSets()).toEqual(['10 × BW', '6 × BW + 25 lb']);
  fireEvent.click(screen.getByRole('button', { name: 'Delete set 2' }));
  expect(await screen.findByText('6 × BW + 25 lb')).toBeInTheDocument();
});

test('the line converts the entry into the preference', async () => {
  mockUnit = 'kg';
  getBodyWeightEntries.mockResolvedValue([{ id: 1, date: today, weight: 88.5, weight_unit: 'kg' }]);
  seedCurrent(pullups, [], 'kg');
  renderAt('/log/bw');
  expect(screen.getByText('Added weight (kg)')).toBeInTheDocument();
  expect(await screen.findByTestId('body-weight-used')).toHaveTextContent(`Using 88.5 kg (${formatShortDate(today)})`);
});

test('tapping the line opens the body weight screen and keeps the draft', async () => {
  seedCurrent(pullups, [{ id: 's1', reps: 10, weight: 0 }]);
  renderAt('/log/bw');
  fireEvent.click(await screen.findByTestId('body-weight-used'));
  expect(screen.getByText('body weight screen')).toBeInTheDocument();
  expect(getDraft('bw').current.sets).toHaveLength(1);
});

test('no entry on/before today: no line', async () => {
  getBodyWeightEntries.mockResolvedValue([{ id: 2, date: tomorrow, weight: 200, weight_unit: 'lb' }]);
  seedCurrent(pullups);
  renderAt('/log/bw');
  await act(async () => {});
  expect(getBodyWeightEntries).toHaveBeenCalled();
  expect(screen.queryByTestId('body-weight-used')).toBeNull();
});

test('a legacy last session (no Body Weight Used) does not prefill the added weight', async () => {
  getExerciseHistory.mockResolvedValue([
    { id: 9, date: yesterday, sets: 1, reps_per_set: [8], weights_per_set: [195], weight_unit: 'lb', body_weight_used: null },
  ]);
  seedCurrent(pullups);
  renderAt('/log/bw');
  await screen.findByTestId('body-weight-used');
  expect(screen.getByTestId('weight-value')).toHaveTextContent(/^0$/);
});

test('a last session with a Body Weight Used prefills its added weight', async () => {
  getExerciseHistory.mockResolvedValue([
    { id: 9, date: yesterday, sets: 1, reps_per_set: [8], weights_per_set: [20], weight_unit: 'lb', body_weight_used: 195, body_weight_used_unit: 'lb' },
  ]);
  seedCurrent(pullups);
  renderAt('/log/bw');
  await screen.findByTestId('body-weight-used');
  await waitFor(() => expect(screen.getByTestId('weight-value')).toHaveTextContent(/^20$/));
});

test('a regular exercise is unchanged: Weight label, no body weight fetch', async () => {
  seedCurrent(mockExercises[0]);
  renderAt('/log/bw');
  expect(screen.getByText('Weight (lb)')).toBeInTheDocument();
  await act(async () => {});
  expect(getBodyWeightEntries).not.toHaveBeenCalled();
  expect(screen.queryByTestId('body-weight-used')).toBeNull();
});

test('workout screen: a done bodyweight row reads "BW" and its volume counts body weight', async () => {
  saveDraft({
    ...newDraft('bw'),
    exercises: [{ id: 'd1', exercise: 5, sets: 2, reps_per_set: [10, 10], weights_per_set: [0, 25], weight_unit: 'lb' }],
  });
  renderAt('/log/bw');
  const row = await screen.findByTestId('workout-exercise');
  await waitFor(() => expect(row).toHaveTextContent('2 × BW + 0–25'));
  expect(row).toHaveTextContent('4.2k lb'); // 10×195 + 10×220 = 4150
});
