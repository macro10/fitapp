import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import FeedPage from '../../friends/FeedPage';
import { clearKept } from '../../../utils/keptPages';
import * as api from '../../../api';

jest.mock('../../../api', () => ({
  getFeed: jest.fn(), getCrew: jest.fn(), dismissCrewStart: jest.fn(),
  acceptCrewInvitation: jest.fn(), declineCrewInvitation: jest.fn(),
}));

const me = { id: 1, username: 'noah' };
const ging = { id: 2, username: 'ging' };
const member = (user, ...trained_days) => ({ user, trained_days });
const overview = (extra) => ({ crew: null, invitations: [], suggest_start: false, ...extra });
const crewOf = (...members) => ({
  id: 5, name: 'Iron Crew', max_members: 8, week_starts_on: '2026-12-14', members, invited: [],
});
const IRON = crewOf(member(me, '2026-12-14', '2026-12-16'), member(ging));
const INVITED = overview({ invitations: [{ crew: { id: 5, name: 'Iron Crew' }, from: ging }] });
const refusal = (status, message) => ({ response: { status, data: { error: { message } } } });

const open = () => render(
  <MemoryRouter initialEntries={['/friends']}>
    <Routes>
      <Route path="/friends" element={<FeedPage />} />
      <Route path="/friends/crew" element={<p>Crew page</p>} />
    </Routes>
  </MemoryRouter>
);
const crewSection = () => screen.getByRole('region', { name: 'Crew' });
const feedShows = () => screen.findByText(/No workouts yet/);

beforeEach(() => {
  clearKept();
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 11, 16, 21, 0)); // late Wednesday the 16th, local time (UTC is the 17th west of UTC-3)
  api.getFeed.mockResolvedValue({ results: [], next: null, has_friends: true });
  api.getCrew.mockResolvedValue(overview());
});
afterEach(() => jest.useRealTimers());

test("shows each member's days, You first, and asks for the local date", async () => {
  api.getCrew.mockResolvedValue(overview({ crew: IRON }));
  open();
  const rows = within(await screen.findByRole('list', { name: 'Days trained this week' })).getAllByRole('listitem');
  expect(rows).toHaveLength(2);
  expect(rows[0]).toHaveTextContent('You');
  expect(rows[0]).toHaveTextContent('trained Monday and Wednesday');
  expect(rows[1]).toHaveTextContent('ging');
  expect(rows[1]).toHaveTextContent('no days yet');
  expect(api.getCrew).toHaveBeenCalledWith('2026-12-16');
  expect(crewSection()).not.toHaveTextContent(/invite friends/i);
});

const openWeek = async (week) => {
  api.getCrew.mockResolvedValue(overview({ crew: { ...IRON, week } }));
  open();
  await screen.findByRole('link', { name: 'Iron Crew' });
};

test("the crew's week: the numbers once, the ring only for the eye, the card still one link", async () => {
  await openWeek({ trained_days: 9, target: 12, streak: 6, counts_you: true });
  expect(screen.getAllByText(/9 of 12 days/)).toHaveLength(1);
  expect(screen.getByText('6-week streak')).toBeInTheDocument();
  expect(screen.getByTestId('crew-ring')).toHaveAttribute('aria-hidden', 'true');
  expect(within(crewSection()).getAllByRole('link')).toHaveLength(1);
});

test('the first week has no target, so no ring', async () => {
  await openWeek({ trained_days: 3, target: null, streak: 0, counts_you: false });
  expect(screen.getByText('3 days this week')).toBeInTheDocument();
  expect(screen.getByText('Your first shared week starts Monday')).toBeInTheDocument();
  expect(screen.queryByTestId('crew-ring')).not.toBeInTheDocument();
});

test('an answer without a week shows the card as before', async () => {
  await openWeek(undefined);
  expect(screen.getByRole('list', { name: 'Days trained this week' })).toBeInTheDocument();
  expect(crewSection()).not.toHaveTextContent(/this week|of \d+ day/);
});

test('the card opens the crew page', async () => {
  api.getCrew.mockResolvedValue(overview({ crew: IRON }));
  open();
  fireEvent.click(await screen.findByRole('link', { name: 'Iron Crew' }));
  expect(screen.getByText('Crew page')).toBeInTheDocument();
});

test('alone in the crew: one line about inviting friends', async () => {
  api.getCrew.mockResolvedValue(overview({ crew: crewOf(member(me)) }));
  open();
  expect(await screen.findByText(/invite friends/i)).toBeInTheDocument();
});

test('the start card opens the crew page', async () => {
  api.getCrew.mockResolvedValue(overview({ suggest_start: true }));
  open();
  fireEvent.click(await screen.findByRole('link', { name: 'Start a crew' }));
  expect(screen.getByText('Crew page')).toBeInTheDocument();
});

test('"Not now" puts the start card away on the server', async () => {
  api.getCrew.mockResolvedValue(overview({ suggest_start: true }));
  api.dismissCrewStart.mockResolvedValue(undefined);
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
  await waitFor(() => expect(screen.queryByRole('link', { name: 'Start a crew' })).not.toBeInTheDocument());
  expect(api.dismissCrewStart).toHaveBeenCalledTimes(1);
  expect(crewSection()).toHaveFocus();
});

test('a failed "Not now" keeps the start card', async () => {
  api.getCrew.mockResolvedValue(overview({ suggest_start: true }));
  api.dismissCrewStart.mockRejectedValue(new Error('offline'));
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
  await act(async () => {});
  expect(screen.getByRole('button', { name: 'Not now' })).toBeEnabled();
});

test('without a crew or anything to ask, nothing is shown', async () => {
  open();
  await feedShows();
  expect(crewSection()).toBeEmptyDOMElement();
});

test('joining from an invitation shows the crew', async () => {
  api.getCrew.mockResolvedValue({ ...INVITED, suggest_start: true });
  api.acceptCrewInvitation.mockResolvedValue(overview({ crew: IRON }));
  open();
  expect(await screen.findByText('ging invited you to Iron Crew')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Start a crew' })).not.toBeInTheDocument(); // one question at a time
  fireEvent.click(screen.getByRole('button', { name: 'Join Iron Crew' }));
  expect(await screen.findByRole('link', { name: 'Iron Crew' })).toBeInTheDocument();
  expect(screen.queryByText(/invited you/)).not.toBeInTheDocument();
  expect(api.acceptCrewInvitation).toHaveBeenCalledWith(5, '2026-12-16');
});

test('"Not now" on an invitation declines it', async () => {
  api.getCrew.mockResolvedValue(INVITED);
  api.declineCrewInvitation.mockResolvedValue(overview());
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Not now, Iron Crew' }));
  await waitFor(() => expect(screen.queryByText(/invited you/)).not.toBeInTheDocument());
  expect(api.declineCrewInvitation).toHaveBeenCalledWith(5, '2026-12-16');
});

test("a full crew: the server's words, and the invitation stays", async () => {
  api.getCrew.mockResolvedValue(INVITED);
  api.acceptCrewInvitation.mockRejectedValue(refusal(400, 'Iron Crew is full right now'));
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Join Iron Crew' }));
  expect(await screen.findByText('Iron Crew is full right now')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Join Iron Crew' })).toBeEnabled();
});

test('an invitation that was withdrawn meanwhile goes away', async () => {
  api.getCrew.mockResolvedValueOnce(INVITED);
  api.acceptCrewInvitation.mockRejectedValue(refusal(404, 'Not found.'));
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Join Iron Crew' }));
  await waitFor(() => expect(screen.queryByText(/invited you/)).not.toBeInTheDocument());
  expect(screen.queryByText('Not found.')).not.toBeInTheDocument();
});

test('a failed load leaves the Feed alone and can be retried', async () => {
  api.getCrew.mockRejectedValueOnce(new Error('offline'));
  open();
  await feedShows();
  api.getCrew.mockResolvedValue(overview({ crew: IRON }));
  fireEvent.click(within(crewSection()).getByRole('button', { name: 'Retry' }));
  expect(await screen.findByRole('link', { name: 'Iron Crew' })).toBeInTheDocument();
});

test('the Feed waits for the crew above it, so that nothing is pushed down', async () => {
  let answer;
  api.getCrew.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
  open();
  await act(async () => {});
  expect(screen.getByRole('status', { name: 'Loading feed' })).toBeInTheDocument();
  expect(screen.queryByText(/No workouts yet/)).not.toBeInTheDocument();
  await act(async () => answer(overview({ crew: IRON })));
  expect(screen.getByText(/No workouts yet/)).toBeInTheDocument();
  expect(crewSection()).toHaveTextContent('Iron Crew');
});

test('a crew that takes too long no longer holds the Feed', async () => {
  api.getCrew.mockReturnValue(new Promise(() => {}));
  open();
  await act(async () => { jest.advanceTimersByTime(1500); });
  expect(await feedShows()).toBeInTheDocument();
});

test('refreshes when the app comes back to the front', async () => {
  api.getCrew.mockResolvedValue(overview({ crew: IRON }));
  open();
  await screen.findByRole('link', { name: 'Iron Crew' });
  api.getCrew.mockResolvedValue(overview({ crew: { ...IRON, name: 'Steel Crew' } }));
  fireEvent(document, new Event('visibilitychange'));
  expect(await screen.findByRole('link', { name: 'Steel Crew' })).toBeInTheDocument();
});

test("a friend's name opens their page, beside the link to the crew; a member who is no friend and you do not", async () => {
  const ana = { id: 3, username: 'ana' };
  api.getCrew.mockResolvedValue(overview({
    crew: crewOf({ ...member(me), is_friend: false }, { ...member(ging), is_friend: true }, { ...member(ana), is_friend: false }),
  }));
  open();
  const list = await screen.findByRole('list', { name: 'Days trained this week' });
  expect(within(list).getAllByRole('link')).toHaveLength(1);
  const link = within(list).getByRole('link', { name: 'ging' });
  expect(link).toHaveAttribute('href', '/friends/people/2');
  expect(link.parentElement.closest('a')).toBeNull();
});
