import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import WorkoutDetailPage from '../WorkoutDetailPage';
import BodyWeightPage from '../BodyWeightPage';
import ReachedGoalsPage from '../goals/ReachedGoalsPage';
import ExerciseDetailPage from '../exercises/ExerciseDetailPage';
import { WorkoutProvider, useWorkouts } from '../../contexts/WorkoutContext';
import { FEED_KEY } from '../../utils/keptFriends';
import { getKept, setKept } from '../../utils/keptPages';
import { keepBodyWeight } from '../../utils/bodyWeight';
import * as api from '../../api';

import { NavigationProvider } from '../../contexts/NavigationContext';
jest.mock('../../api');
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ token: 'a.b.c', userToken: 'a.b.c', isAuthenticated: true }) }));
jest.mock('../../contexts/PreferencesContext', () => ({ useWeightUnit: () => 'lb' }));
const mockBench = { id: 1, name: 'Bench Press', muscle_group: 'chest', category: 'strength', body_weight_share: null };
jest.mock('../../contexts/ExerciseContext', () => ({
  useExercises: () => ({ exercises: [mockBench], exerciseMap: { 1: mockBench }, loadExercises: () => Promise.resolve() }),
}));

const workout = {
  id: 41, name: 'Chest Workout', date: '2026-12-01T10:00:00Z', workout_day: '2026-12-01', total_volume: '1000.00',
  performed_exercises: [{ id: 9, exercise: mockBench, sets: 1, reps_per_set: [10], weights_per_set: [100], weight_unit: 'lb' }],
};
const reached = { id: 3, exercise: mockBench, weight: 225, weight_unit: 'lb', reps: 5, reached_on: '2026-12-10', workout_id: 41 };
const session = { workout_id: 41, date: '2026-12-01', sets: 1, reps_per_set: [10], weights_per_set: [100], weight_unit: 'lb' };
const entries = [{ id: 2, date: '2026-12-02', weight: '180.0', weight_unit: 'lb' }, { id: 1, date: '2026-12-01', weight: '181.0', weight_unit: 'lb' }];
const never = () => new Promise(() => {});
const settle = () => act(async () => {});

function DeleteIt() {
  const { deleteWorkout } = useWorkouts();
  return <button type="button" onClick={() => deleteWorkout(41)}>delete it</button>;
}
const open = (path) => render(
  <MemoryRouter initialEntries={[path]}><NavigationProvider seed={false}>
    <WorkoutProvider>
      <DeleteIt />
      <Routes>
        <Route path="/workouts/:id" element={<WorkoutDetailPage />} />
        <Route path="/exercises/:id" element={<ExerciseDetailPage />} />
        <Route path="/body-weight" element={<BodyWeightPage />} />
        <Route path="/goals/reached" element={<ReachedGoalsPage />} />
      </Routes>
    </WorkoutProvider>
  </NavigationProvider></MemoryRouter>
);
const visit = async (path) => {
  const { unmount } = open(path);
  await settle();
  unmount();
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  api.getWorkoutSummaries.mockResolvedValue([]);
  api.getWorkoutDetail.mockResolvedValue(workout);
  api.deleteWorkout.mockResolvedValue({});
  api.getExerciseRecords.mockResolvedValue({ best_e1rm: null, prs: [], series: [], series_unit: 'lb' });
  api.getExerciseHistory.mockResolvedValue([session]);
  api.getBodyWeightEntries.mockResolvedValue(entries);
  api.deleteBodyWeightEntry.mockResolvedValue();
  api.getReachedStrengthGoals.mockResolvedValue([reached]);
});

const hang = () => ['getWorkoutDetail', 'getExerciseRecords', 'getExerciseHistory', 'getBodyWeightEntries', 'getReachedStrengthGoals']
  .forEach((name) => api[name].mockImplementation(never));

test.each([
  ['/workouts/41', 'Bench Press', 'Loading workout'],
  ['/exercises/1', /10 @ 100/, 'Loading…'],
  ['/body-weight', /181/, 'Loading body weight'],
  ['/goals/reached', '225 lb × 5', 'Loading reached goals'],
])('%s shows its content at once when opened again', async (path, text, placeholder) => {
  await visit(path);
  hang();
  open(path);
  expect(screen.getAllByText(text).length).toBeGreaterThan(0);
  expect(screen.queryByLabelText(placeholder)).not.toBeInTheDocument();
  expect(screen.queryByText(placeholder)).not.toBeInTheDocument();
  await settle();
});

test('a failed quiet refresh leaves the workout on screen; a 404 says not found', async () => {
  await visit('/workouts/41');
  api.getWorkoutDetail.mockRejectedValue(new Error('offline'));
  const { unmount } = open('/workouts/41');
  await settle();
  expect(screen.getAllByText('Bench Press').length).toBeGreaterThan(0);
  unmount();
  api.getWorkoutDetail.mockRejectedValue({ response: { status: 404 } });
  open('/workouts/41');
  expect(await screen.findByText('Workout not found')).toBeInTheDocument();
});

test('a deleted workout is gone from its page, the Feed, exercise history and reached goals', async () => {
  for (const path of ['/workouts/41', '/exercises/1', '/goals/reached']) await visit(path); // eslint-disable-line no-await-in-loop
  act(() => setKept(FEED_KEY, { items: [{ workout_id: 41 }, { workout_id: 42 }], next: null, hasFriends: true, pages: 1 }));
  const { unmount } = open('/body-weight');
  await settle();
  fireEvent.click(screen.getByText('delete it'));
  await settle();
  unmount();
  expect(getKept(FEED_KEY).items).toEqual([{ workout_id: 42 }]);

  hang();
  const page = open('/workouts/41');
  expect(screen.getByText('Workout not found')).toBeInTheDocument();
  page.unmount();
  const exercise = open('/exercises/1');
  expect(screen.getByText('Loading…')).toBeInTheDocument();
  exercise.unmount();
  open('/goals/reached');
  expect(screen.getByLabelText('Loading reached goals')).toBeInTheDocument();
  await settle();
});

test('a page open while the workout is deleted loads again', async () => {
  open('/goals/reached');
  await screen.findByText('225 lb × 5');
  api.getReachedStrengthGoals.mockResolvedValue([]);
  fireEvent.click(screen.getByText('delete it'));
  expect(await screen.findByText('Goals you reach are kept here.')).toBeInTheDocument();
});

test('a weigh-in deleted while the page is reopened stays away', async () => {
  let done;
  api.deleteBodyWeightEntry.mockImplementation(() => new Promise((resolve) => { done = resolve; }));
  const first = open('/body-weight');
  await settle();
  fireEvent.click(screen.getAllByRole('button', { name: /delete/i }).find((b) => /Dec 1\b/.test(b.getAttribute('aria-label') || '')));
  first.unmount();
  open('/body-weight');
  await settle(); // the refresh still has it
  await act(async () => { done(); });
  expect(getKept('body-weight').map((e) => e.id)).toEqual([2]);
});

test('a weigh-in saved in the logger is what the page opens with', async () => {
  await visit('/body-weight');
  keepBodyWeight({ id: 5, date: '2026-12-03', weight: '175.0', weight_unit: 'lb' });
  hang();
  open('/body-weight');
  expect(screen.getAllByText(/175/).length).toBeGreaterThan(0);
  expect(screen.getByDisplayValue('175.0')).toBeInTheDocument();
  await settle();
});
