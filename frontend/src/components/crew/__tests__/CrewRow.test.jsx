import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import FeedPage from '../../friends/FeedPage';
import { clearKept } from '../../../utils/keptPages';
import * as api from '../../../api';

jest.mock('../../../api', () => ({
  getFeed: jest.fn(), getCrew: jest.fn(), dismissCrewStart: jest.fn(),
}));

const me = { id: 1, username: 'noah' };
const ging = { id: 2, username: 'ging' };
const member = (user, ...trained_days) => ({ user, trained_days });
const overview = (extra) => ({ crew: null, invitations: [], suggest_start: false, ...extra });
const crewOf = (...members) => ({
  id: 5, name: 'Iron Crew', max_members: 8, week_starts_on: '2026-12-14', members, invited: [],
});
const IRON = crewOf(member(me, '2026-12-14', '2026-12-16'), member(ging));
const WEEK = { trained_days: 6, target: 9, streak: 0, counts_you: true };
const INVITED = overview({ invitations: [{ crew: { id: 5, name: 'Iron Crew' }, from: ging }] });

const open = () => render(
  <MemoryRouter initialEntries={['/friends']}>
    <Routes>
      <Route path="/friends" element={<FeedPage />} />
      <Route path="/friends/crew" element={<p>Crew page</p>} />
    </Routes>
  </MemoryRouter>
);
const crewSection = () => screen.getByRole('region', { name: 'Crew' });
const later = () => {
  let answer;
  return [new Promise((resolve) => { answer = resolve; }), (value) => act(async () => answer(value))];
};
const feedShows = () => screen.findByText(/No workouts yet/);

beforeEach(() => {
  clearKept();
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 11, 16, 21, 0)); // late Wednesday the 16th, local time (UTC is the 17th west of UTC-3)
  api.getFeed.mockResolvedValue({ results: [], next: null, has_friends: true });
  api.getCrew.mockResolvedValue(overview());
});
afterEach(() => jest.useRealTimers());

const openWeek = async (week, extra) => {
  api.getCrew.mockResolvedValue(overview({ crew: { ...IRON, week, ...extra } }));
  open();
  return screen.findByRole('link', { name: /^Iron Crew/ });
};

test.each([
  ['a running week', WEEK, 'Iron Crew 6 of 9 days this week'],
  ['the target reached', { ...WEEK, trained_days: 9 }, 'Iron Crew Target reached, 9 of 9 days'],
  ['past the target', { ...WEEK, trained_days: 11 }, 'Iron Crew Target reached, 11 of 9 days'],
  ['before the first shared week', { ...WEEK, target: null, trained_days: 9 }, 'Iron Crew 9 days so far, shared week starts Monday'],
  ['one day before it', { ...WEEK, target: null, trained_days: 1 }, 'Iron Crew 1 day so far, shared week starts Monday'],
  ['an answer without a week', undefined, 'Iron Crew'],
])('%s', async (_, week, name) => {
  expect(await openWeek(week)).toHaveAccessibleName(name);
  expect(within(crewSection()).getAllByRole('link')).toHaveLength(1);
  expect(api.getCrew).toHaveBeenCalledWith('2026-12-16');
});

test('only the crew and its count: no member, no challenge; the ring is only for the eye', async () => {
  const challenge = { id: 9, kind: 'days', amount: 3, is_in: false, can_join: true, hidden: false, members: 3, progress: null };
  await openWeek(WEEK, { challenge });
  expect(crewSection()).toHaveTextContent(/^Iron Crew 6 of 9 days this week$/);
  expect(within(crewSection()).queryByRole('button')).not.toBeInTheDocument();
  expect(screen.getByTestId('crew-ring')).toHaveAttribute('aria-hidden', 'true');
});

test('the row opens the crew page', async () => {
  fireEvent.click(await openWeek(WEEK));
  expect(screen.getByText('Crew page')).toBeInTheDocument();
});

test('no crew: the start row opens the crew page', async () => {
  api.getCrew.mockResolvedValue(overview({ suggest_start: true }));
  open();
  fireEvent.click(await screen.findByRole('link', { name: 'Start a crew Train together with friends' }));
  expect(screen.getByText('Crew page')).toBeInTheDocument();
});

test('"Not now" puts the start row away on the server', async () => {
  api.getCrew.mockResolvedValue(overview({ suggest_start: true }));
  api.dismissCrewStart.mockResolvedValue(undefined);
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
  await waitFor(() => expect(screen.queryByRole('link', { name: /^Start a crew/ })).not.toBeInTheDocument());
  expect(api.dismissCrewStart).toHaveBeenCalledTimes(1);
  expect(crewSection()).toHaveFocus();
  expect(crewSection()).toBeEmptyDOMElement(); // put away by the user, so no space stays
});

test('a failed "Not now" keeps the start row', async () => {
  api.getCrew.mockResolvedValue(overview({ suggest_start: true }));
  api.dismissCrewStart.mockRejectedValue(new Error('offline'));
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
  await act(async () => {});
  expect(screen.getByRole('button', { name: 'Not now' })).toBeEnabled();
});

test('nobody to start a crew with: nothing', async () => {
  const [feed, answerFeed] = later();
  api.getFeed.mockReturnValue(feed);
  api.getCrew.mockResolvedValue(overview({ suggest_start: true }));
  open();
  await act(async () => {});
  expect(screen.queryByRole('link', { name: /^Start a crew/ })).not.toBeInTheDocument(); // not known yet
  await answerFeed({ results: [], next: null, has_friends: false });
  expect(await screen.findByText('No friends yet')).toBeInTheDocument();
  expect(crewSection()).toBeEmptyDOMElement();
});

test('invited: who and to what, opening the page with Join and Not now', async () => {
  api.getCrew.mockResolvedValue({ ...INVITED, suggest_start: true });
  open();
  const row = await screen.findByRole('link', { name: 'ging invited you to Iron Crew' });
  expect(screen.queryByRole('link', { name: /^Start a crew/ })).not.toBeInTheDocument(); // one question at a time
  fireEvent.click(row);
  expect(screen.getByText('Crew page')).toBeInTheDocument();
});

test('several invitations are one row', async () => {
  const more = { crew: { id: 6, name: 'Steel Crew' }, from: ging };
  api.getCrew.mockResolvedValue(overview({ invitations: [...INVITED.invitations, more] }));
  open();
  expect(await screen.findByRole('link', { name: 'ging invited you to Iron Crew and 1 more invitation' })).toBeInTheDocument();
  expect(within(crewSection()).getAllByRole('link')).toHaveLength(1);
});

test.each([
  ['without a crew or anything to ask', () => api.getCrew.mockResolvedValue(overview())],
  ['a failed load', () => api.getCrew.mockRejectedValue(new Error('offline'))],
])('%s: nothing is shown', async (_, answerCrew) => {
  const [feed, answerFeed] = later();
  api.getFeed.mockReturnValue(feed);
  answerCrew();
  open();
  await act(async () => {});
  await answerFeed({ results: [], next: null, has_friends: true });
  await feedShows();
  expect(crewSection()).toBeEmptyDOMElement();
});

test.each([
  ['a crew', () => overview({ crew: { ...IRON, week: WEEK } }), false],
  ['nothing', () => overview(), true],
])('the Feed does not wait for the crew; its place is kept, then: %s', async (_, answer, spaceStays) => {
  const [crew, answerCrew] = later();
  api.getCrew.mockReturnValue(crew);
  open();
  expect(await feedShows()).toBeInTheDocument();
  expect(screen.getByTestId('crew-space')).toBeInTheDocument();
  await answerCrew(answer());
  expect(!!screen.queryByTestId('crew-space')).toBe(spaceStays);
  expect(!!screen.queryByRole('link', { name: /^Iron Crew/ })).toBe(!spaceStays);
});

test('refreshes when the app comes back to the front', async () => {
  api.getCrew.mockResolvedValue(overview({ crew: IRON }));
  open();
  await screen.findByRole('link', { name: /^Iron Crew/ });
  api.getCrew.mockResolvedValue(overview({ crew: { ...IRON, name: 'Steel Crew' } }));
  fireEvent(document, new Event('visibilitychange'));
  expect(await screen.findByRole('link', { name: /^Steel Crew/ })).toBeInTheDocument();
});
