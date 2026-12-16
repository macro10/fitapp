import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import FriendWorkoutPage from '../friends/FriendWorkoutPage';
import { getFeedWorkout, setKudos } from '../../api';

jest.mock('../../api', () => ({ getFeedWorkout: jest.fn(), setKudos: jest.fn() }));

let mockUnit = 'lb';
jest.mock('../../contexts/PreferencesContext', () => ({ useWeightUnit: () => mockUnit }));

const noah = { id: 2, username: 'noah_b' };
const bench = { id: 1, name: 'Bench Press', muscle_group: 'chest', category: 'strength', body_weight_share: null };
const pullup = { id: 3, name: 'Pull Up', muscle_group: 'back', category: 'strength', body_weight_share: 100 };
const run = { id: 4, name: 'Run', muscle_group: 'legs', category: 'cardio', body_weight_share: null };

const strength = (id, exercise, reps, weights, extra = {}) => ({
  id, exercise, sets: reps.length, reps_per_set: reps, weights_per_set: weights, weight_unit: 'lb',
  superset_group: null, duration_sec: null, distance: null, distance_unit: null, uses_body_weight: false, ...extra,
});

const workout = {
  workout_id: 9, user: noah, is_own: false, date: '2026-12-04T15:00:00Z', workout_day: '2026-12-04', name: 'Chest and Back Workout', total_volume: 2400,
  kudos_count: 0, kudoed_by_me: false, kudos: [],
  performed_exercises: [
    strength(10, bench, [10, 8], [60, 60], { weight_unit: 'kg', superset_group: 1 }),
    strength(11, pullup, [10, 6], [0, 25], { uses_body_weight: true, superset_group: 1 }),
    {
      id: 12, exercise: run, sets: 0, reps_per_set: [], weights_per_set: [], weight_unit: null,
      superset_group: null, duration_sec: 1800, distance: 5, distance_unit: 'km', uses_body_weight: false,
    },
  ],
};

const renderAt = (path = '/friends/workouts/9') =>
  render(
    <MemoryRouter initialEntries={['/friends', path]} initialIndex={1}>
      <Routes>
        <Route path="/friends" element={<div>feed page</div>} />
        <Route path="/friends/workouts/:id" element={<FriendWorkoutPage />} />
        <Route path="/exercises/:id" element={<div>exercise detail</div>} />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  jest.resetAllMocks();
  mockUnit = 'lb';
});

test('shows owner, name, stats, sets in the viewer unit, superset and cardio', async () => {
  getFeedWorkout.mockResolvedValue(workout);
  renderAt();
  expect(await screen.findByRole('heading', { name: 'Chest and Back Workout' })).toBeInTheDocument();
  expect(getFeedWorkout).toHaveBeenCalledWith(9);
  expect(screen.getByTestId('friend-workout-user')).toHaveTextContent('noah_b');
  // 60 kg shown in lb
  const benchSets = screen.getByRole('list', { name: 'Bench Press sets' });
  expect(within(benchSets).getByText('10 × 132.3 lb')).toBeInTheDocument();
  expect(screen.getByTestId('superset-group')).toHaveTextContent('Pull Up');
  expect(screen.getByTestId('cardio-line')).toBeInTheDocument();
});

test('bodyweight sets read BW (no load, no body weight, no per-exercise volume)', async () => {
  getFeedWorkout.mockResolvedValue(workout);
  renderAt();
  const sets = await screen.findByRole('list', { name: 'Pull Up sets' });
  expect(within(sets).getByText('10 × BW')).toBeInTheDocument();
  expect(within(sets).getByText('6 × BW + 25 lb')).toBeInTheDocument();
  const card = screen.getByTestId('superset-group');
  expect(within(card).getByText('2 sets')).toBeInTheDocument();
});

test('converts bodyweight added weight to the viewer unit', async () => {
  mockUnit = 'kg';
  getFeedWorkout.mockResolvedValue(workout);
  renderAt();
  const sets = await screen.findByRole('list', { name: 'Pull Up sets' });
  expect(within(sets).getByText('6 × BW + 11.3 kg')).toBeInTheDocument();
});

test('no exercise-detail links and no delete / template / repeat actions', async () => {
  getFeedWorkout.mockResolvedValue(workout);
  renderAt();
  await screen.findByRole('heading', { name: 'Chest and Back Workout' });
  expect(screen.queryAllByRole('link')).toHaveLength(0);
  expect(screen.queryByRole('button', { name: /more actions|delete|template|repeat/i })).not.toBeInTheDocument();
  expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Back', 'Give Kudos (0 Kudos)']);
});

test('404 shows not available, back to Feed', async () => {
  getFeedWorkout.mockRejectedValue({ response: { status: 404 } });
  renderAt();
  expect(await screen.findByText('Workout not available')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Back to Feed' }));
  expect(await screen.findByText('feed page')).toBeInTheDocument();
});

test('a malformed id shows not available without a request', async () => {
  renderAt('/friends/workouts/abc');
  expect(await screen.findByText('Workout not available')).toBeInTheDocument();
  expect(getFeedWorkout).not.toHaveBeenCalled();
});

test('network error offers Retry', async () => {
  getFeedWorkout.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(workout);
  renderAt();
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
  expect(await screen.findByRole('heading', { name: 'Chest and Back Workout' })).toBeInTheDocument();
});

test('Back returns to the Feed', async () => {
  getFeedWorkout.mockResolvedValue(workout);
  renderAt();
  await screen.findByRole('heading', { name: 'Chest and Back Workout' });
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(await screen.findByText('feed page')).toBeInTheDocument();
});

test('own workout keeps exercise-detail links', async () => {
  getFeedWorkout.mockResolvedValue({ ...workout, is_own: true });
  renderAt();
  fireEvent.click(await screen.findByRole('link', { name: 'Bench Press' }));
  expect(await screen.findByText('exercise detail')).toBeInTheDocument();
});

test('own workout hides per-exercise volume for bodyweight rows (no Body Weight Used in the feed payload)', async () => {
  getFeedWorkout.mockResolvedValue({ ...workout, is_own: true });
  renderAt();
  await screen.findByRole('link', { name: 'Pull Up' });
  expect(screen.getByText('2 sets')).toBeInTheDocument();
});

test('lists all PR badges (no overflow), valueless bodyweight e1rm, weights in the viewer unit', async () => {
  mockUnit = 'kg';
  const prs = [
    { exercise_id: 1, exercise_name: 'Bench Press', kind: 'heaviest', value: 220.46, unit: 'lb' },
    { exercise_id: 1, exercise_name: 'Bench Press', kind: 'e1rm', value: 264.55, unit: 'lb' },
    { exercise_id: 3, exercise_name: 'Pull Up', kind: 'reps', value: 12, unit: 'reps' },
    { exercise_id: 3, exercise_name: 'Pull Up', kind: 'e1rm', value: null, unit: 'lb' },
    { exercise_id: 4, exercise_name: 'Run', kind: 'distance', value: 6, unit: 'km' },
  ];
  getFeedWorkout.mockResolvedValue({ ...workout, prs });
  renderAt();
  const section = await screen.findByRole('region', { name: 'Personal records' });
  const badges = within(section).getAllByTestId('pr-badge');
  expect(badges.map((b) => b.textContent)).toEqual([
    'Bench Press · Heaviest 100 kg', 'Bench Press · Est. 1RM 120 kg', 'Pull Up · Most reps 12 reps',
    'Pull Up · Est. 1RM', 'Run · Longest distance 6 km',
  ]);
  expect(screen.queryByTestId('pr-badge-more')).not.toBeInTheDocument();
});

test('no PRs → no PR section', async () => {
  getFeedWorkout.mockResolvedValue({ ...workout, prs: [] });
  renderAt();
  await screen.findByRole('heading', { name: 'Chest and Back Workout' });
  expect(screen.queryByRole('region', { name: 'Personal records' })).not.toBeInTheDocument();
});

const ana = { id: 5, username: 'ana' };
const me = { id: 1, username: 'lifter' };

test('lists who gave Kudos and toggles the viewer\'s own Kudos in the list', async () => {
  getFeedWorkout.mockResolvedValue({ ...workout, kudos_count: 1, kudos: [ana] });
  setKudos.mockResolvedValueOnce({ kudos_count: 2, kudoed_by_me: true, kudos: [ana, me] });
  setKudos.mockResolvedValueOnce({ kudos_count: 1, kudoed_by_me: false, kudos: [ana] });
  renderAt();
  const list = await screen.findByRole('list', { name: 'Kudos from' });
  expect(within(list).getByText('ana')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /^Give Kudos/ }));
  expect(await within(list).findByText('lifter')).toBeInTheDocument();
  expect(setKudos).toHaveBeenLastCalledWith(9, true);
  const takeBack = screen.getByRole('button', { name: /^Take back Kudos/ });
  expect(within(takeBack).getByTestId('kudos-count')).toHaveTextContent('2');
  fireEvent.click(takeBack);
  await screen.findByRole('button', { name: /^Give Kudos/ });
  await waitFor(() => expect(within(list).queryByText('lifter')).not.toBeInTheDocument());
  expect(setKudos).toHaveBeenLastCalledWith(9, false);
});

test('own workout: who gave Kudos, count, but no Kudos button', async () => {
  getFeedWorkout.mockResolvedValue({ ...workout, user: me, is_own: true, kudos_count: 2, kudos: [noah, ana] });
  renderAt();
  const list = await screen.findByRole('list', { name: 'Kudos from' });
  expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['NBnoah_b', 'ANana']);
  expect(screen.getByTestId('kudos-count')).toHaveTextContent('2 Kudos');
  expect(screen.queryByRole('button', { name: /Kudos/ })).not.toBeInTheDocument();
});

test('no Kudos yet on a friend\'s workout invites the first one', async () => {
  getFeedWorkout.mockResolvedValue(workout);
  renderAt();
  expect(await screen.findByText('Be the first to give Kudos.')).toBeInTheDocument();
  expect(screen.queryByRole('list', { name: 'Kudos from' })).not.toBeInTheDocument();
});
