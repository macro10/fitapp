import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import FeedPage from '../friends/FeedPage';
import { Toaster } from '../ui/toaster';
import { useSocialBadge } from '../../hooks/useSocialBadge';
import { clearKept } from '../../utils/keptPages';
import * as api from '../../api';

jest.mock('../../api', () => ({
  getFeed: jest.fn(), getCrew: jest.fn(), getFriends: jest.fn(), getInviteLink: jest.fn(),
  getSocialBadge: jest.fn(), markSocialSeen: jest.fn(),
  acceptFriendRequest: jest.fn(), declineFriendRequest: jest.fn(),
}));

const request = (id, username) => ({ id, from: { id: id + 100, username }, created_at: '2026-12-08T10:00:00Z' });
const item = (id, name) => ({
  workout_id: id, name, user: { id: 2, username: 'sam' }, date: '2026-12-01', workout_day: '2026-12-01', exercise_count: 1,
  total_sets: 3, total_volume: '100.00', cardio_duration_sec: 0, prs: [], headline: null, kudos_count: 0, is_own: false,
});
const never = () => new Promise(() => {});

function Nav() {
  return <output aria-label="badge">{useSocialBadge('/friends')}</output>;
}
const open = () => render(
  <MemoryRouter initialEntries={['/friends']}>
    <Routes>
      <Route path="/friends" element={<FeedPage />} />
      <Route path="/friends/manage" element={<p>Manage screen</p>} />
    </Routes>
    <Nav />
    <Toaster />
  </MemoryRouter>
);
const serve = (incoming) => {
  api.getFriends.mockResolvedValue({ friends: [], incoming, outgoing: [] });
  api.getSocialBadge.mockResolvedValue({ incoming_requests: incoming.length, new_kudos: 0, crew_invitations: 0 });
};
const button = (name) => screen.findByRole('button', { name });

beforeEach(() => {
  jest.clearAllMocks();
  clearKept();
  api.getFeed.mockResolvedValue({ results: [item(1, 'Chest Workout')], next: null, has_friends: true });
  api.getCrew.mockResolvedValue({ crew: null, invitations: [], suggest_start: false });
  api.markSocialSeen.mockResolvedValue();
  api.acceptFriendRequest.mockResolvedValue({});
  api.declineFriendRequest.mockResolvedValue();
  serve([request(10, 'Noah')]);
});

test('without requests the friends list is not asked for', async () => {
  serve([]);
  open();
  expect(await screen.findByText('Chest Workout')).toBeInTheDocument();
  expect(api.getFriends).not.toHaveBeenCalled();
});

test('a request and the Feed appear together', async () => {
  let arrive;
  api.getFriends.mockReturnValue(new Promise((resolve) => { arrive = resolve; }));
  open();
  await waitFor(() => expect(api.getFriends).toHaveBeenCalledTimes(1));
  await act(async () => {});
  expect(screen.queryByText('Chest Workout')).not.toBeInTheDocument();
  await act(async () => arrive({ friends: [], incoming: [request(10, 'Noah')], outgoing: [] }));
  expect(screen.getByRole('heading', { name: 'Noah wants to be friends' })).toBeInTheDocument();
  expect(screen.getByText('Chest Workout')).toBeInTheDocument();
});

test('requests that take too long no longer hold the Feed', async () => {
  api.getFriends.mockImplementation(never);
  open();
  expect(await screen.findByText('Chest Workout', {}, { timeout: 2500 })).toBeInTheDocument();
});

test('the crew card waits for the requests above it', async () => {
  api.getCrew.mockResolvedValue({ crew: null, invitations: [{ crew: { id: 5, name: 'Iron Crew' }, from: { id: 2, username: 'sam' } }], suggest_start: false });
  let arrive;
  api.getFriends.mockReturnValue(new Promise((resolve) => { arrive = resolve; }));
  open();
  await waitFor(() => expect(api.getFriends).toHaveBeenCalledTimes(1));
  await act(async () => {});
  expect(screen.queryByText(/Iron Crew/)).not.toBeInTheDocument();
  await act(async () => arrive({ friends: [], incoming: [request(10, 'Noah')], outgoing: [] }));
  expect(screen.getByText(/Iron Crew/)).toBeInTheDocument();
});

test('the wait does not start anew when the badge counts a request late', async () => {
  jest.useFakeTimers();
  try {
    let arrive;
    api.getSocialBadge.mockReturnValue(new Promise((resolve) => { arrive = resolve; }));
    api.getFriends.mockImplementation(never);
    open();
    await act(async () => { jest.advanceTimersByTime(1400); });
    await act(async () => arrive({ incoming_requests: 1, new_kudos: 0, crew_invitations: 0 }));
    expect(screen.queryByText('Chest Workout')).not.toBeInTheDocument();
    await act(async () => { jest.advanceTimersByTime(100); });
    expect(screen.getByText('Chest Workout')).toBeInTheDocument();
  } finally {
    jest.useRealTimers();
  }
});

test('a badge that fails does not hold the Feed', async () => {
  api.getSocialBadge.mockRejectedValue(new Error('offline'));
  open();
  expect(await screen.findByText('Chest Workout')).toBeInTheDocument();
});

test('a request arriving later leaves the Feed on screen', async () => {
  serve([]);
  open();
  await screen.findByText('Chest Workout');
  serve([request(10, 'Noah')]);
  api.getFriends.mockImplementation(never);
  await act(async () => { fireEvent.focus(window); });
  await waitFor(() => expect(api.getFriends).toHaveBeenCalled());
  expect(screen.getByText('Chest Workout')).toBeInTheDocument();
});

test("accepting brings the friend's workouts, updates the badge and keeps the focus nearby", async () => {
  open();
  const accept = await button('Accept Noah');
  expect(screen.getByLabelText('badge')).toHaveTextContent('1');
  serve([]);
  api.getFeed.mockResolvedValue({ results: [item(2, 'Leg Workout'), item(1, 'Chest Workout')], next: null, has_friends: true });
  fireEvent.click(accept);
  expect(await screen.findByText('Leg Workout')).toBeInTheDocument();
  expect(api.acceptFriendRequest).toHaveBeenCalledWith(10);
  expect(screen.queryByText('Noah wants to be friends')).not.toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Friend requests' })).toHaveFocus();
  await waitFor(() => expect(screen.getByLabelText('badge')).toHaveTextContent('0'));
});

test('"Not now" declines without a word', async () => {
  serve([request(11, 'Ging')]);
  open();
  const notNow = await button('Not now, Ging');
  serve([]);
  api.getFeed.mockClear();
  fireEvent.click(notNow);
  await waitFor(() => expect(screen.queryByText('Ging wants to be friends')).not.toBeInTheDocument());
  expect(api.declineFriendRequest).toHaveBeenCalledWith(11);
  expect(api.getFeed).not.toHaveBeenCalled();
  expect(screen.queryByText(/You and Ging/)).not.toBeInTheDocument();
});

test('a failed answer says so and the request stays', async () => {
  api.acceptFriendRequest.mockRejectedValue(new Error('offline'));
  open();
  fireEvent.click(await button('Accept Noah'));
  expect(await screen.findByRole('alert')).toHaveTextContent("That didn't go through. Try again.");
  expect(await button('Accept Noah')).toBeEnabled();
  expect(await button('Accept Noah')).toHaveFocus();
});

test('a request withdrawn meanwhile goes away', async () => {
  api.acceptFriendRequest.mockRejectedValue({ response: { status: 404 } });
  open();
  const accept = await button('Accept Noah');
  serve([]);
  fireEvent.click(accept);
  expect(await screen.findByText('This request is no longer open')).toBeInTheDocument();
  expect(screen.queryByText('Noah wants to be friends')).not.toBeInTheDocument();
});

test('more than two: the rest is on Manage friends', async () => {
  serve(['Noah', 'Ging', 'Ann', 'Bob', 'Cy'].map((name, i) => request(i + 1, name)));
  open();
  const requests = await screen.findByRole('region', { name: 'Friend requests' });
  await within(requests).findByText('Noah wants to be friends');
  expect(within(requests).getAllByRole('heading')).toHaveLength(2);
  fireEvent.click(within(requests).getByRole('link', { name: '3 more friend requests' }));
  expect(screen.getByText('Manage screen')).toBeInTheDocument();
});

test('requests that could not be loaded can be retried', async () => {
  api.getFriends.mockRejectedValue(new Error('offline'));
  open();
  expect(await screen.findByText("Couldn't load your friend requests.")).toBeInTheDocument();
  serve([request(10, 'Noah')]);
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('Noah wants to be friends')).toBeInTheDocument();
});

describe('without friends', () => {
  beforeEach(() => {
    serve([]);
    api.getFeed.mockResolvedValue({ results: [{ ...item(1, 'Chest Workout'), is_own: true }], next: null, has_friends: false });
    api.getCrew.mockResolvedValue({ crew: null, invitations: [], suggest_start: true });
    api.getInviteLink.mockResolvedValue({ token: 'tok' });
  });
  afterEach(() => { delete navigator.share; });

  test('one way to invite, no crew to start, own workouts still listed', async () => {
    navigator.share = jest.fn().mockResolvedValue();
    open();
    const invite = await button('Invite a friend');
    await waitFor(() => expect(invite).toBeEnabled());
    expect(screen.queryByText('Train as a crew')).not.toBeInTheDocument();
    expect(screen.getByText('Chest Workout')).toBeInTheDocument();
    fireEvent.click(invite);
    expect(navigator.share).toHaveBeenCalledWith(expect.objectContaining({ url: 'http://localhost/invite/tok' }));
    await act(async () => {});
    fireEvent.click(screen.getByRole('link', { name: 'Add by username' }));
    expect(screen.getByText('Manage screen')).toBeInTheDocument();
  });
});
