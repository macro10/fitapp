import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import * as api from '../../api';
import { NavigationProvider } from '../../contexts/NavigationContext';
import { useSocialBadge } from '../../hooks/useSocialBadge';
import { FRIENDS_KEY } from '../../utils/keptFriends';
import { clearKept, getKept, setKept } from '../../utils/keptPages';
import FeedPage from '../friends/FeedPage';
import FriendWorkoutPage from '../friends/FriendWorkoutPage';

const mockToast = jest.fn();
jest.mock('../../hooks/use-toast', () => ({ useToast: () => ({ toast: mockToast }) }));
jest.mock('../../api', () => ({
  getFeed: jest.fn(), getStories: jest.fn(), getCrew: jest.fn(), getSocialBadge: jest.fn(), markSocialSeen: jest.fn(),
  getSocialActivity: jest.fn(), acceptFriendRequest: jest.fn(), declineFriendRequest: jest.fn(),
  acceptCrewInvitation: jest.fn(), declineCrewInvitation: jest.fn(), getInviteLink: jest.fn(),
  getFeedWorkout: jest.fn(), getComments: jest.fn(),
}));

const SAM = { id: 7, username: 'Sam' };
const NOAH = { id: 3, username: 'Noah' };
const ago = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();
const workout = { id: 9, name: 'Back Workout', workout_day: '2026-12-30' };
const reaction = { kind: 'reaction', workout, people: [{ user: { id: 1, username: 'Maya' }, kind: 'fire' }], count: 1, created_at: ago(5), new: true };
const comment = { kind: 'comment', workout, user: NOAH, text: 'Those rows are moving', comment_id: 31, created_at: ago(8), new: false };
const reply = { kind: 'reply', workout: { ...workout, id: 12 }, user: NOAH, text: 'Thanks', comment_id: 32, created_at: ago(9), new: false, on_own: false };
const request = { id: 4, created_at: ago(20), from: SAM };
const invitation = { crew: { id: 2, name: 'Early birds' }, from: NOAH };
const activity = (over) => ({ requests: [], invitations: [], items: [], unseen: 0, ...over });

function Badge() {
  return <output aria-label="badge">{useSocialBadge('/friends')}</output>;
}
function Opened() {
  const { pathname, state } = useLocation();
  return <p>{`opened ${pathname} ${state?.comments ?? 'top'}`}</p>;
}
const renderFeed = () => render(
  <MemoryRouter initialEntries={['/friends']}>
    <NavigationProvider>
      <Badge />
      <Routes>
        <Route path="/friends" element={<FeedPage />} />
        <Route path="*" element={<Opened />} />
      </Routes>
    </NavigationProvider>
  </MemoryRouter>
);
const openSheet = async () => {
  fireEvent.click(await screen.findByRole('button', { name: /^Activity/ }));
  return within(await screen.findByRole('dialog', { name: 'Activity' }));
};
const badge = (n) => waitFor(() => expect(screen.getByLabelText('badge')).toHaveTextContent(new RegExp(`^${n}$`)));

beforeEach(() => {
  clearKept();
  mockToast.mockReset();
  api.getFeed.mockResolvedValue({ results: [], next: null, has_friends: true });
  api.getStories.mockResolvedValue([]);
  api.getCrew.mockResolvedValue({ crew: null, invitations: [] });
  api.getSocialBadge.mockResolvedValue({ incoming_requests: 1, new_kudos: 2, new_comments: 0, crew_invitations: 0 });
  api.markSocialSeen.mockResolvedValue(undefined);
  api.getSocialActivity.mockResolvedValue(activity({ requests: [request], items: [reaction, comment, reply], unseen: 2 }));
});

test('opening the tab clears nothing; the bell says how many', async () => {
  renderFeed();
  expect(await screen.findByRole('button', { name: 'Activity, 3 new' })).toBeInTheDocument();
  await badge(3);
  expect(api.markSocialSeen).not.toHaveBeenCalled();
  expect(api.getSocialActivity).not.toHaveBeenCalled();
});

test('the Feed shows without waiting for the badge', async () => {
  api.getSocialBadge.mockReturnValue(new Promise(() => {}));
  renderFeed();
  expect(await screen.findByText(/No workouts yet/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Activity' })).toBeInTheDocument();
});

test('seen only once the list has loaded; the request still counts', async () => {
  let answer;
  api.getSocialActivity.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
  renderFeed();
  await badge(3);
  const sheet = await openSheet();
  expect(sheet.getByRole('status', { name: 'Loading activity' })).toBeInTheDocument();
  expect(api.markSocialSeen).not.toHaveBeenCalled();
  await act(async () => answer(activity({ requests: [request], items: [reaction] })));
  expect(api.markSocialSeen).toHaveBeenCalledTimes(1);
  await badge(1);
  expect(sheet.getByText('New')).toBeInTheDocument();
  expect(sheet.getByText('5 min ago')).toBeInTheDocument();
});

test('a request that came in since the last count counts as soon as the list shows it', async () => {
  api.getSocialBadge.mockResolvedValue({ incoming_requests: 0, new_kudos: 0, new_comments: 0, crew_invitations: 0 });
  renderFeed();
  await badge(0);
  const sheet = await openSheet();
  await sheet.findByText(/wants to be friends/);
  await badge(1);
  expect(screen.getByRole('button', { name: 'Activity, 1 new', hidden: true })).toBeInTheDocument();
});

test('one that is gone from the list stops counting', async () => {
  api.getSocialActivity.mockResolvedValue(activity());
  renderFeed();
  await badge(3);
  const sheet = await openSheet();
  await sheet.findByText('Nothing new yet');
  await badge(0);
});

test('only what the list could show is seen', async () => {
  api.getSocialActivity.mockResolvedValue(activity({ items: [reaction], as_of: '2026-12-31T10:00:00.123456Z' }));
  renderFeed();
  const sheet = await openSheet();
  await sheet.findByText(/reacted to/);
  expect(api.markSocialSeen).toHaveBeenCalledWith('2026-12-31T10:00:00.123456Z');
});

test('usernames keep their own writing direction', async () => {
  renderFeed();
  const sheet = await openSheet();
  await sheet.findByText(/reacted to/);
  for (const name of ['Maya', 'Noah', 'Sam']) {
    expect(sheet.getAllByText(name).map((e) => e.tagName)).toContain('BDI');
  }
});

test('an answered request also leaves Manage friends', async () => {
  setKept(FRIENDS_KEY, { friends: [], incoming: [request], outgoing: [] });
  api.acceptFriendRequest.mockResolvedValue({ status: 'friends', user: SAM });
  renderFeed();
  const sheet = await openSheet();
  fireEvent.click(await sheet.findByRole('button', { name: 'Accept Sam' }));
  await waitFor(() => expect(getKept(FRIENDS_KEY).incoming).toEqual([]));
});

test('a failed "seen" keeps the news counted', async () => {
  api.markSocialSeen.mockRejectedValue(new Error('offline'));
  renderFeed();
  await badge(3);
  const sheet = await openSheet();
  await sheet.findByText(/reacted to/);
  await badge(3);
});

test('a failed load marks nothing seen and can be tried again', async () => {
  api.getSocialActivity.mockRejectedValueOnce(new Error('offline'));
  renderFeed();
  const sheet = await openSheet();
  expect(await sheet.findByText("Couldn't load your activity")).toBeInTheDocument();
  expect(api.markSocialSeen).not.toHaveBeenCalled();
  fireEvent.click(sheet.getByRole('button', { name: /retry|try again/i }));
  expect(await sheet.findByText(/reacted to/)).toBeInTheDocument();
});

test('nothing new', async () => {
  api.getSocialActivity.mockResolvedValue(activity());
  renderFeed();
  const sheet = await openSheet();
  expect(await sheet.findByText('Nothing new yet')).toBeInTheDocument();
});

test.each([
  [/Maya reacted to your back day/, 'opened /friends/workouts/9 top'],
  [/Noah commented: "Those rows are moving"/, 'opened /friends/workouts/9 show'],
  [/Noah replied to you: "Thanks"/, 'opened /friends/workouts/12 show'],
])('%s opens the workout', async (name, opened) => {
  renderFeed();
  const sheet = await openSheet();
  fireEvent.click(await sheet.findByRole('link', { name }));
  expect(await screen.findByText(opened)).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('accepting: toast, Feed and stories again, and the badge; what was new stays marked', async () => {
  api.acceptFriendRequest.mockResolvedValue({ status: 'friends', user: SAM });
  renderFeed();
  const sheet = await openSheet();
  const accept = await sheet.findByRole('button', { name: 'Accept Sam' });
  const before = [api.getFeed, api.getStories].map((f) => f.mock.calls.length);
  api.getSocialActivity.mockResolvedValue(activity({ items: [{ ...reaction, new: false }] }));
  api.getSocialBadge.mockResolvedValue({ incoming_requests: 0, new_kudos: 0 });
  fireEvent.click(accept);
  await waitFor(() => expect(sheet.queryByText(/wants to be friends/)).not.toBeInTheDocument());
  expect(api.acceptFriendRequest).toHaveBeenCalledWith(4);
  expect(mockToast).toHaveBeenCalledWith({ title: 'You and Sam are now friends' });
  await waitFor(() => expect(api.getFeed.mock.calls.length).toBeGreaterThan(before[0]));
  expect(api.getStories.mock.calls.length).toBeGreaterThan(before[1]);
  await badge(0);
  expect(sheet.getByText('New')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Activity' })).toHaveFocus();
});

test('accepting fails: says so, the request stays', async () => {
  api.acceptFriendRequest.mockRejectedValue(new Error('offline'));
  renderFeed();
  const sheet = await openSheet();
  fireEvent.click(await sheet.findByRole('button', { name: 'Accept Sam' }));
  expect(await sheet.findByRole('alert')).toHaveTextContent("That didn't go through. Try again.");
  expect(sheet.getByRole('button', { name: 'Accept Sam' })).toBeEnabled();
  expect(mockToast).not.toHaveBeenCalled();
});

test('a request that is gone leaves with a word', async () => {
  api.acceptFriendRequest.mockRejectedValue({ response: { status: 404 } });
  renderFeed();
  const sheet = await openSheet();
  const accept = await sheet.findByRole('button', { name: 'Accept Sam' });
  api.getSocialActivity.mockResolvedValue(activity());
  fireEvent.click(accept);
  await waitFor(() => expect(sheet.queryByText(/wants to be friends/)).not.toBeInTheDocument());
  expect(mockToast).toHaveBeenCalledWith({ title: 'This request is no longer open' });
});

test('"Not now" declines', async () => {
  api.declineFriendRequest.mockResolvedValue(undefined);
  renderFeed();
  const sheet = await openSheet();
  const button = await sheet.findByRole('button', { name: 'Not now, Sam' });
  api.getSocialActivity.mockResolvedValue(activity());
  fireEvent.click(button);
  expect(await sheet.findByText('Nothing new yet')).toBeInTheDocument();
  expect(api.declineFriendRequest).toHaveBeenCalledWith(4);
  expect(mockToast).not.toHaveBeenCalled();
});

test('a crew invitation can be taken here', async () => {
  api.getSocialActivity.mockResolvedValue(activity({ invitations: [invitation] }));
  api.acceptCrewInvitation.mockReturnValue(new Promise(() => {}));
  renderFeed();
  const sheet = await openSheet();
  expect(await sheet.findByText('Noah invited you to Early birds')).toBeInTheDocument();
  fireEvent.click(sheet.getByRole('button', { name: 'Join Early birds' }));
  await waitFor(() => expect(api.acceptCrewInvitation).toHaveBeenCalledWith(2, expect.any(String)));
});

test('a declined crew invitation goes', async () => {
  api.getSocialActivity.mockResolvedValue(activity({ invitations: [invitation] }));
  api.declineCrewInvitation.mockResolvedValue({ crew: null, invitations: [] });
  renderFeed();
  const sheet = await openSheet();
  const button = await sheet.findByRole('button', { name: 'Not now, Early birds' });
  api.getSocialActivity.mockResolvedValue(activity());
  fireEvent.click(button);
  expect(await sheet.findByText('Nothing new yet')).toBeInTheDocument();
});

test('a row whose workout is gone meanwhile leads to a page that says so', async () => {
  api.getFeedWorkout.mockRejectedValue({ response: { status: 404 } });
  api.getComments.mockRejectedValue({ response: { status: 404 } });
  render(
    <MemoryRouter initialEntries={['/friends']}>
      <NavigationProvider>
        <Routes>
          <Route path="/friends" element={<FeedPage />} />
          <Route path="/friends/workouts/:id" element={<FriendWorkoutPage />} />
        </Routes>
      </NavigationProvider>
    </MemoryRouter>
  );
  const sheet = await openSheet();
  fireEvent.click(await sheet.findByRole('link', { name: /Maya reacted/ }));
  expect(await screen.findByText('Workout not available')).toBeInTheDocument();
});
