import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import FriendWorkoutPage from '../friends/FriendWorkoutPage';
import { getFeedWorkout, setReaction } from '../../api';
import { trayButton } from '../../testUtils/reactionTray';

jest.mock('../../api', () => ({ getFeedWorkout: jest.fn(), setReaction: jest.fn(), getComments: async () => [] }));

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
  // short title, full name kept as the heading's name; one meta line instead of stat tiles (calmer-screens 02)
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Chest \+ Back$/);
  expect(screen.getByRole('heading', { level: 1 }).className).not.toMatch(/line-clamp|truncate/);
  expect(screen.queryByText('Chest and Back Workout')).toBeNull();
  expect(screen.getByTestId('workout-meta')).toHaveTextContent(/^Fri, Dec 4(, 2026)? · 2,400 lb · 4 sets$/);
  expect(screen.queryByRole('list', { name: 'Workout stats' })).toBeNull();
  expect(getFeedWorkout).toHaveBeenCalledWith(9);
  expect(screen.getByTestId('friend-workout-user')).toHaveTextContent('noah_b');
  // 60 kg shown in lb
  expect(screen.getByText('10 · 8 @ 132.3 lb')).toBeInTheDocument();
  expect(screen.getByTestId('superset-group')).toHaveTextContent('Pull Up');
  expect(screen.getByTestId('cardio-line')).toBeInTheDocument();
});

test('bodyweight sets read BW (no load, no body weight, no per-exercise volume)', async () => {
  getFeedWorkout.mockResolvedValue(workout);
  renderAt();
  expect(await screen.findByText('10 × BW · 6 × BW + 25 lb')).toBeInTheDocument();
  expect(screen.getAllByTestId('superset-member')[1].textContent).toBe('Pull Up10 × BW · 6 × BW + 25 lb');
});

test('converts bodyweight added weight to the viewer unit', async () => {
  mockUnit = 'kg';
  getFeedWorkout.mockResolvedValue(workout);
  renderAt();
  expect(await screen.findByText('10 × BW · 6 × BW + 11.3 kg')).toBeInTheDocument();
});

test('no exercise-detail links and no delete / template / repeat actions', async () => {
  getFeedWorkout.mockResolvedValue(workout);
  renderAt();
  await screen.findByRole('heading', { name: 'Chest and Back Workout' });
  expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/friends/people/2']); // only the owner
  expect(screen.queryByRole('button', { name: /more actions|delete|template|repeat/i })).not.toBeInTheDocument();
  expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(
    ['Back', "React to noah_b's Chest and Back Workout", 'Choose a reaction', null, null, null, 'Send'] // null: the quick answers
  );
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

test('own workout: bodyweight rows read BW too (no Body Weight Used in the feed payload)', async () => {
  getFeedWorkout.mockResolvedValue({ ...workout, is_own: true });
  renderAt();
  await screen.findByRole('link', { name: 'Pull Up' });
  expect(screen.getByText('10 × BW · 6 × BW + 25 lb')).toBeInTheDocument();
});

test('each lift\'s records are a trophy line in its own card: valueless bodyweight e1rm, weights in the viewer unit', async () => {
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
  await screen.findByTestId('workout-meta');
  const lines = screen.getAllByTestId('records-line').map((l) => l.textContent);
  expect(lines).toEqual([
    'Personal records: Heaviest 100 kg · Est. 1RM 120 kg',
    'Personal records: Most reps 12 reps · Est. 1RM',
    'Personal records: Longest distance 6 km',
  ]);
  const members = screen.getAllByTestId('superset-member');
  expect(members[0]).toHaveTextContent(/^Bench Press.*Est\. 1RM 120 kg$/);
  expect(members[1]).toHaveTextContent(/^Pull Up.*Est\. 1RM$/);
  // each lift is named once: no separate records section or badges
  expect(screen.queryByRole('region', { name: 'Personal records' })).toBeNull();
  expect(screen.queryByTestId('pr-badge')).toBeNull();
  expect(screen.getAllByText('Bench Press')).toHaveLength(1);
  expect(screen.getAllByText('Pull Up')).toHaveLength(1);
});

test('no PRs → no trophy line', async () => {
  getFeedWorkout.mockResolvedValue({ ...workout, prs: [] });
  renderAt();
  await screen.findByRole('heading', { name: 'Chest and Back Workout' });
  expect(screen.queryByTestId('records-line')).toBeNull();
});

const ana = { id: 5, username: 'ana' };
const me = { id: 1, username: 'lifter' };

const counts = (some) => ({ kudos: 0, strong: 0, fire: 0, ...some });

test('lists who reacted and how; the viewer\'s own reaction joins and leaves the list', async () => {
  const anas = { user: ana, kind: 'fire' };
  getFeedWorkout.mockResolvedValue({
    ...workout, kudos_count: 1, kudos: [ana], reactions: counts({ fire: 1 }), my_reaction: null, reacted_by: [anas],
  });
  setReaction.mockResolvedValueOnce({
    kudos_count: 2, kudoed_by_me: true, kudos: [ana, me], reactions: counts({ fire: 1, strong: 1 }),
    my_reaction: 'strong', reacted_by: [anas, { user: me, kind: 'strong' }],
  });
  setReaction.mockResolvedValueOnce({
    kudos_count: 1, kudoed_by_me: false, kudos: [ana], reactions: counts({ fire: 1 }), my_reaction: null, reacted_by: [anas],
  });
  renderAt();
  const list = await screen.findByRole('list', { name: 'Reactions from' });
  const rows = () => within(list).getAllByRole('listitem').map((li) => li.textContent);
  expect(rows()).toEqual(['ANanaFire']);
  fireEvent.click(await trayButton('Strong'));
  await waitFor(() => expect(rows()).toEqual(['ANanaFire', 'LIlifterStrong']));
  expect(setReaction).toHaveBeenLastCalledWith(9, 'strong');
  fireEvent.click(screen.getByRole('button', { name: /^Strong, your reaction/ }));
  await waitFor(() => expect(rows()).toEqual(['ANanaFire']));
  expect(setReaction).toHaveBeenLastCalledWith(9, null);
});

test('own workout: who reacted and the counts, but no reaction buttons', async () => {
  getFeedWorkout.mockResolvedValue({
    ...workout, user: me, is_own: true, kudos_count: 2, kudos: [noah, ana], reactions: counts({ kudos: 1, fire: 1 }),
    my_reaction: null, reacted_by: [{ user: noah, kind: 'kudos' }, { user: ana, kind: 'fire' }],
  });
  renderAt();
  const list = await screen.findByRole('list', { name: 'Reactions from' });
  expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['NBnoah_bNice', 'ANanaFire']);
  expect(screen.getByTestId('reaction-counts')).toHaveTextContent('1 Nice 1 Fire');
  expect(screen.queryByRole('button', { name: /react/i })).not.toBeInTheDocument();
});

test('own workout without reactions shows no Reactions section', async () => {
  getFeedWorkout.mockResolvedValue({ ...workout, user: me, is_own: true });
  renderAt();
  await screen.findByRole('heading', { name: 'Chest and Back Workout' });
  expect(screen.queryByRole('region', { name: 'Reactions' })).not.toBeInTheDocument();
  expect(screen.queryByText('No reactions yet.')).not.toBeInTheDocument();
});

test('exercises come before reactions and comments', async () => {
  getFeedWorkout.mockResolvedValue(workout);
  renderAt();
  const exercise = await screen.findByText('Bench Press');
  const reactions = screen.getByRole('region', { name: 'Reactions' });
  expect(exercise.compareDocumentPosition(reactions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test('no reaction yet on a friend\'s workout invites the first one', async () => {
  getFeedWorkout.mockResolvedValue(workout);
  renderAt();
  expect(await screen.findByText('Be the first to react.')).toBeInTheDocument();
  expect(screen.queryByRole('list', { name: 'Reactions from' })).not.toBeInTheDocument();
});

test('an answer without `reacted_by` (older server) lists Kudos', async () => {
  getFeedWorkout.mockResolvedValue({ ...workout, kudos_count: 1, kudos: [ana] });
  renderAt();
  expect(await screen.findByRole('list', { name: 'Reactions from' })).toHaveTextContent('anaNice');
});

test('a friend\'s workout without visible volume shows no volume number', async () => {
  getFeedWorkout.mockResolvedValue({ ...workout, total_volume: 0, performed_exercises: [strength(11, pullup, [10], [0], { uses_body_weight: true })] });
  renderAt();
  expect(await screen.findByTestId('workout-meta')).toHaveTextContent(/^Fri, Dec 4(, 2026)? · 1 set$/);
});

test('own workout shows its volume, also at 0', async () => {
  getFeedWorkout.mockResolvedValue({ ...workout, is_own: true, total_volume: 0 });
  renderAt();
  expect(await screen.findByTestId('workout-meta')).toHaveTextContent(/· 0 lb · 4 sets$/);
});

test('a friend\'s rows never show Body Weight Used or a volume: legacy bodyweight row and a row at 0', async () => {
  const legacyPullup = strength(11, pullup, [10, 6], [0, 25]);
  const emptyBar = strength(12, bench, [10, 10, 10], [0, 0, 0]);
  getFeedWorkout.mockResolvedValue({ ...workout, performed_exercises: [legacyPullup, emptyBar] });
  renderAt();
  expect(await screen.findByText('3 × 10 @ 0 lb')).toBeInTheDocument();
  const items = within(screen.getByRole('list', { name: 'Exercises' })).getAllByRole('listitem');
  expect(items[0]).toHaveTextContent(/^Pull Up/);
  expect(items[0]).not.toHaveTextContent(/sets|load/);
});

test('the owner\'s name opens their page; of who reacted, only friends\' names do', async () => {
  getFeedWorkout.mockResolvedValue({
    ...workout, kudos_count: 3, kudos: [noah, ana, me], reactions: counts({ kudos: 1, fire: 2 }), my_reaction: 'fire',
    reacted_by: [
      { user: noah, kind: 'kudos', is_friend: true }, { user: ana, kind: 'fire', is_friend: false }, { user: me, kind: 'fire', is_friend: false },
    ],
  });
  renderAt();
  const list = await screen.findByRole('list', { name: 'Reactions from' });
  expect(within(list).getAllByRole('link')).toHaveLength(1);
  expect(within(list).getByRole('link', { name: 'noah_b' })).toHaveAttribute('href', '/friends/people/2');
  expect(within(screen.getByTestId('friend-workout-user')).getByRole('link', { name: 'noah_b' }))
    .toHaveAttribute('href', '/friends/people/2');
});

test('your own name on your own workout opens nothing', async () => {
  getFeedWorkout.mockResolvedValue({ ...workout, user: me, is_own: true });
  renderAt();
  expect(await screen.findByTestId('friend-workout-user')).toHaveTextContent('lifter');
  expect(screen.queryByRole('link', { name: 'lifter' })).not.toBeInTheDocument();
});

test('no per-set PR marks; a record with a row id sits on that row', async () => {
  const prs = [
    { exercise_id: 1, exercise_name: 'Bench Press', kind: 'heaviest', value: 132.28, unit: 'lb', performed_exercise_id: 10, set_index: 1 },
    { exercise_id: 4, exercise_name: 'Run', kind: 'distance', value: 5, unit: 'km', performed_exercise_id: 12, set_index: null },
  ];
  getFeedWorkout.mockResolvedValue({ ...workout, prs });
  renderAt();
  const lines = await screen.findAllByTestId('records-line');
  expect(lines.map((l) => l.textContent)).toEqual(['Personal records: Heaviest 132.3 lb', 'Personal records: Longest distance 5 km']);
  expect(screen.queryByText(', PR set')).not.toBeInTheDocument();
});

test('no area chips on a friend\'s workout: areas are private analytics', async () => {
  getFeedWorkout.mockResolvedValue(workout);
  renderAt();
  await screen.findByTestId('workout-meta');
  expect(screen.queryByRole('link', { name: / area$/ })).toBeNull();
});
