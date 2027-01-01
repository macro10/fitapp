import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import FeedPage from '../friends/FeedPage';
import FriendWorkoutPage from '../friends/FriendWorkoutPage';
import FriendsPage from '../friends/FriendsPage';
import { clearKept } from '../../utils/keptPages';
import * as api from '../../api';

jest.mock('../../api', () => ({
  getCrew: () => Promise.resolve({ crew: null, invitations: [], suggest_start: false }), getFeed: jest.fn(), getFeedWorkout: jest.fn(), setReaction: jest.fn(), getComments: jest.fn(), postComment: jest.fn(), getFriends: jest.fn(), getInviteLink: jest.fn(),
}));

const sam = { id: 2, username: 'sam' };
const headline = { exercise_id: 1, exercise_name: 'Squat', kind: 'heaviest', value: 225, unit: 'lb', gain: 10, set: null, more_records: 0 }; // a full post, so with a Kudos button
const item = (id, name) => ({
  workout_id: id, name, user: sam, date: '2026-12-01', workout_day: '2026-12-01', exercise_count: 1, total_sets: 3,
  total_volume: '100.00', cardio_duration_sec: 0, prs: [], headline, kudos_count: 0, kudoed_by_me: false, is_own: false,
});
const PAGES = { 1: [item(1, 'Chest Workout')], 2: [item(2, 'Leg Workout')] };
const workout = { ...item(1, 'Chest Workout'), performed_exercises: [], kudos: [] };
const never = () => new Promise(() => {});

const open = (path) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/friends" element={<FeedPage />} />
      <Route path="/friends/manage" element={<FriendsPage />} />
      <Route path="/friends/workouts/:id" element={<FriendWorkoutPage />} />
    </Routes>
  </MemoryRouter>
);

beforeEach(() => {
  api.getFeed.mockImplementation(async (page) => ({ results: PAGES[page], next: page === 1 ? 2 : null, has_friends: true }));
  api.getFeedWorkout.mockResolvedValue(workout);
  api.setReaction.mockResolvedValue({
    kudos_count: 1, kudoed_by_me: true, kudos: [{ id: 1, username: 'me' }], reactions: { kudos: 0, strong: 0, fire: 1 },
    my_reaction: 'fire', reacted_by: [{ user: { id: 1, username: 'me' }, kind: 'fire' }],
  });
  api.getComments.mockResolvedValue([]);
  api.getFriends.mockResolvedValue({ friends: [sam], incoming: [], outgoing: [] });
  api.getInviteLink.mockResolvedValue({ token: 'abc' });
});

test('the Feed reopens with every loaded page and refreshes them all', async () => {
  const { unmount } = open('/friends');
  fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
  await screen.findByText('Leg');
  unmount();

  api.getFeed.mockClear();
  open('/friends');
  expect(screen.getByText('Chest')).toBeInTheDocument();
  expect(screen.getByText('Leg')).toBeInTheDocument();
  await act(async () => {});
  expect(api.getFeed.mock.calls).toEqual([[1], [2]]);
  expect(screen.getAllByTestId('feed-item')).toHaveLength(2);
});

test('a page that arrives after a logout is not kept', async () => {
  const { unmount } = open('/friends');
  const more = await screen.findByRole('button', { name: 'Load more' });
  let arrive;
  api.getFeed.mockImplementation(() => new Promise((resolve) => { arrive = resolve; }));
  fireEvent.click(more);
  unmount();
  clearKept();
  await act(async () => arrive({ results: PAGES[2], next: null, has_friends: true }));
  open('/friends');
  expect(screen.getByRole('status', { name: 'Loading feed' })).toBeInTheDocument();
});

test.each([
  ["the workout's page", '/friends/workouts/1', 'the Feed', '/friends'],
  ['the Feed', '/friends', "the workout's page", '/friends/workouts/1'],
])('a reaction given on %s shows on %s', async (_a, from, _b, to) => {
  const other = open(to);
  await screen.findByRole('button', { name: /^React to/ });
  other.unmount();
  const { unmount } = open(from);
  fireEvent.click(await screen.findByRole('button', { name: /^React to/ }));
  await act(async () => {});
  unmount();

  api.getFeed.mockImplementation(never);
  api.getFeedWorkout.mockImplementation(never);
  open(to);
  expect(screen.getByRole('button', { name: /^Fire, your reaction/ })).toHaveAttribute('aria-pressed', 'true');
  if (to !== '/friends') expect(screen.getByRole('list', { name: 'Reactions from' })).toHaveTextContent('meFire');
});

test('a kept workout that is gone now turns into "not available"', async () => {
  const { unmount } = open('/friends/workouts/1');
  await screen.findByTestId('friend-workout-user');
  unmount();
  api.getFeedWorkout.mockRejectedValue({ response: { status: 404 } });
  open('/friends/workouts/1');
  expect(screen.getByTestId('friend-workout-user')).toBeInTheDocument();
  expect(await screen.findByText('Workout not available')).toBeInTheDocument();
});

test('Manage friends reopens with the list and the invite link', async () => {
  const { unmount } = open('/friends/manage');
  await screen.findByRole('button', { name: 'Unfriend sam' });
  unmount();
  api.getFriends.mockImplementation(never);
  api.getInviteLink.mockImplementation(never);
  open('/friends/manage');
  expect(screen.getByRole('button', { name: 'Unfriend sam' })).toBeInTheDocument();
  expect(screen.queryByLabelText('Loading friends')).not.toBeInTheDocument();
});

test('the comment button opens the workout with the field focused; a sent comment shows on the Feed at once', async () => {
  window.scrollBy = jest.fn();
  api.getFeed.mockResolvedValue({ results: [{ ...item(1, 'Chest Workout'), comment_count: 0, latest_comment: null }], next: null, has_friends: true });
  const { unmount } = open('/friends');
  fireEvent.click(await screen.findByRole('button', { name: /^Comment on sam's Chest Workout/ }));
  const field = await screen.findByRole('textbox', { name: 'Write a comment' });
  expect(field).toHaveFocus();
  await act(async () => {});
  api.postComment.mockResolvedValue({ id: 5, user: { id: 1, username: 'me' }, text: 'Strong', created_at: new Date().toISOString(), can_delete: true });
  fireEvent.change(field, { target: { value: 'Strong' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await screen.findByText('Comment sent');
  unmount();

  api.getFeed.mockImplementation(never);
  open('/friends');
  expect(screen.getByTestId('latest-comment').textContent.trim()).toBe('me: Strong');
});
