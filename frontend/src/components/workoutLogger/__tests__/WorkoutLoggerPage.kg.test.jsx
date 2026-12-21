// Logging in kg (Weight Unit preference) and old drafts without a unit.
import { render, screen, fireEvent, within, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import WorkoutLoggerPage from '../WorkoutLoggerPage';
import { Toaster } from '../../ui/toaster';
import { toast } from '../../../hooks/use-toast';
import { newDraft, saveDraft, getDraft, savePick } from '../../../utils/workoutDrafts';
import { createWorkoutWithExercises, getExerciseHistory } from '../../../api';

import { NavigationProvider } from '../../../contexts/NavigationContext';
jest.mock('../../../api', () => ({
  createWorkoutWithExercises: jest.fn(),
  getExerciseHistory: jest.fn(),
}));

const mockExercises = [
  { id: 1, name: 'Bench Press', muscle_group: 'chest' },
  { id: 2, name: 'Squat', muscle_group: 'legs' },
];
const mockExerciseCtx = {
  exercises: mockExercises,
  exerciseMap: Object.fromEntries(mockExercises.map((e) => [e.id, e])),
  loading: false,
  loadExercises: () => Promise.resolve(),
};
const mockWorkoutCtx = { workouts: [], upsertWorkout: jest.fn() };
const mockAuthCtx = { user: { id: 1 } };
let mockUnit = 'kg';
jest.mock('../../../contexts/ExerciseContext', () => ({ useExercises: () => mockExerciseCtx }));
jest.mock('../../../contexts/WorkoutContext', () => ({ useWorkouts: () => mockWorkoutCtx }));
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => mockAuthCtx }));
jest.mock('../../../contexts/PreferencesContext', () => ({
  useWeightUnit: () => mockUnit,
  usePreferences: () => ({ weightUnit: mockUnit, setWeightUnit: async () => true }),
}));

const renderAt = (path, state) =>
  render(
    <MemoryRouter initialEntries={[{ pathname: path, state }]}><NavigationProvider seed={false}>
      <Routes>
        <Route path="/log/:draftId" element={<WorkoutLoggerPage />} />
        <Route path="/workouts/:id/summary" element={<div>summary</div>} />
        <Route path="/" element={<div>home</div>} />
      </Routes>
      <Toaster />
    </NavigationProvider></MemoryRouter>
  );

const weightValue = () => screen.getByTestId('weight-value').textContent;
const loggedSets = () => screen.queryAllByTestId('logged-set').map((r) => r.textContent);
const stepRadios = () => within(screen.getByRole('radiogroup', { name: 'Weight step' })).getAllByRole('radio');
// Starts `exercise` from the selector (as a new exercise in the preference's unit).
const startExercise = (exercise) => {
  saveDraft(newDraft('k'));
  savePick('k', { exercise, superset: false });
  return renderAt('/log/k');
};
const finish = async () => {
  fireEvent.click(screen.getByRole('button', { name: /back to workout/i }));
  const btn = screen.getByRole('button', { name: /finish workout/i });
  await waitFor(() => expect(btn).toBeEnabled());
  fireEvent.click(btn);
  await screen.findByText('summary');
  return createWorkoutWithExercises.mock.calls[0];
};

beforeEach(() => {
  act(() => { toast({ title: '' }).dismiss(); });
  localStorage.clear();
  mockUnit = 'kg';
  createWorkoutWithExercises.mockReset();
  createWorkoutWithExercises.mockResolvedValue({ id: 7 });
  getExerciseHistory.mockResolvedValue([]);
});

test('kg: wheel starts at 20 kg with steps 0.5 | 1.25 | 2.5 (2.5 selected)', async () => {
  startExercise(mockExercises[0]);
  await waitFor(() => expect(getExerciseHistory).toHaveBeenCalled());
  expect(weightValue()).toBe('20');
  expect(screen.getByText('Weight (kg)')).toBeInTheDocument();
  expect(stepRadios().map((r) => [r.textContent, r.getAttribute('aria-checked')]))
    .toEqual([['0.5', 'false'], ['1.25', 'false'], ['2.5', 'true']]);
  fireEvent.click(screen.getByRole('button', { name: 'Increase weight by 2.5' }));
  expect(weightValue()).toBe('22.5');
});

test('kg: the other unit shows under the dial and is announced once the weight settles', async () => {
  startExercise(mockExercises[0]);
  await waitFor(() => expect(getExerciseHistory).toHaveBeenCalled());
  const hint = () => screen.getByTestId('other-unit-hint').textContent;
  const announced = () => screen.getByTestId('other-unit-announce').textContent;
  expect(hint()).toBe('≈ 44.1 lb');
  expect(screen.getByTestId('other-unit-hint')).toHaveAttribute('aria-hidden', 'true');
  expect(screen.getByRole('status', { hidden: true })).toHaveAttribute('aria-live', 'polite');
  fireEvent.click(screen.getByRole('button', { name: 'Increase weight by 2.5' }));
  expect(hint()).toBe('≈ 49.6 lb');
  expect(announced()).toBe('≈ 44.1 lb');
  await waitFor(() => expect(announced()).toBe('≈ 49.6 lb'), { timeout: 2000 });
});

test('kg: the 0.5 step moves the weight by 0.5', async () => {
  startExercise(mockExercises[0]);
  await waitFor(() => expect(getExerciseHistory).toHaveBeenCalled());
  fireEvent.click(stepRadios()[0]);
  fireEvent.click(screen.getByRole('button', { name: 'Increase weight by 0.5' }));
  expect(weightValue()).toBe('20.5');
});

test('kg: an lb last session prefills converted and snapped (135 lb → 60 kg)', async () => {
  getExerciseHistory.mockResolvedValue([
    { id: 3, workout_id: 3, date: '2026-12-01', reps_per_set: [8], weights_per_set: [135], weight_unit: 'lb' },
  ]);
  startExercise(mockExercises[0]);
  await waitFor(() => expect(weightValue()).toBe('60'));
});

test('kg: the saved payload carries weight_unit "kg" and volume in lb', async () => {
  startExercise(mockExercises[0]);
  await waitFor(() => expect(getExerciseHistory).toHaveBeenCalled());
  fireEvent.click(screen.getByRole('button', { name: 'Log set 1' }));
  expect(loggedSets()).toEqual(['10 × 20 kg']);
  // only the other-unit hint under the dial reads lb
  expect(screen.queryAllByText(/\blb\b/).filter((el) => !el.dataset.testid?.startsWith('other-unit'))).toEqual([]);
  const [, saved, , volume] = await finish();
  expect(saved).toEqual([expect.objectContaining({
    exercise: 1, reps_per_set: [10], weights_per_set: [20], weight_unit: 'kg',
  })]);
  expect(volume).toBe(Math.round(200 / 0.45359237)); // 441 lb
});

test('an old draft without weight_unit loads and saves as lb', async () => {
  mockUnit = 'kg';
  saveDraft({
    ...newDraft('old'),
    exercises: [{ id: 'x', exercise: 2, sets: 1, reps_per_set: [5], weights_per_set: [225] }],
    current: { step: 2, exercise: mockExercises[0], sets: [{ id: 's1', reps: 5, weight: 135 }] },
  });
  renderAt('/log/old');
  expect(loggedSets()).toEqual(['5 × 135 lb']);
  expect(screen.getByText('Weight (lb)')).toBeInTheDocument();
  const [, saved] = await finish();
  // a stored entry without a unit stays without one here; api.js sends it as lb (api.test.js)
  expect(saved.map((e) => [e.exercise, e.weights_per_set, e.weight_unit ?? 'lb'])).toEqual([
    [2, [225], 'lb'],
    [1, [135], 'lb'],
  ]);
});

test('switching the preference mid-exercise keeps the started exercise in its unit', async () => {
  mockUnit = 'lb';
  const { rerender } = startExercise(mockExercises[0]);
  await waitFor(() => expect(getExerciseHistory).toHaveBeenCalled());
  fireEvent.click(screen.getByRole('button', { name: 'Log set 1' }));
  expect(loggedSets()).toEqual(['10 × 45 lb']);

  mockUnit = 'kg';
  rerender(
    <MemoryRouter initialEntries={['/log/k']}><NavigationProvider seed={false}>
      <Routes>
        <Route path="/log/:draftId" element={<WorkoutLoggerPage />} />
        <Route path="/workouts/:id/summary" element={<div>summary</div>} />
      </Routes>
      <Toaster />
    </NavigationProvider></MemoryRouter>
  );
  fireEvent.click(screen.getByRole('button', { name: 'Log set 2' }));
  expect(loggedSets()).toEqual(['10 × 45 lb', '10 × 45 lb']);
  expect(getDraft('k').current.weightUnit).toBe('lb');
  const [, saved] = await finish();
  expect(saved[0]).toMatchObject({ weights_per_set: [45, 45], weight_unit: 'lb' });
});
