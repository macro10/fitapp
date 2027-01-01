import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import FeedPage from '../friends/FeedPage';
import StoriesRow from '../friends/StoriesRow';
import { getFeed, getStories } from '../../api';
import { forgetFriend } from '../../utils/keptFriends';
import { clearKept } from '../../utils/keptPages';

jest.mock('../../api', () => ({
  getCrew: () => Promise.resolve({ crew: null, invitations: [], suggest_start: false }), getFeed: jest.fn(), getStories: jest.fn(),
}));
jest.mock('../../contexts/PreferencesContext', () => ({
  useWeightUnit: () => 'lb', usePreferences: () => ({ gender: 'female' }),
}));
jest.mock('../../contexts/AuthContext', () => ({ useUsername: () => 'lifter' }));

const person = (id, username, latest_id, latest_day, extra = {}) => ({
  user: { id, username }, is_self: false, latest_id, latest_day, items: latest_id ? [{ workout_id: latest_id }] : [], ...extra,
});
const you = person(1, 'lifter', null, '2026-12-09', { is_self: true });
const maya = person(2, 'Maya', 91, '2026-12-10');
const noah = person(3, 'Noah', 80, '2026-12-10');
const kim = person(4, 'Kim', null, '2026-12-07');
const zoe = person(5, 'Zoe', null, null);
const feed = (hasFriends = true) => ({ results: [], next: null, has_friends: hasFriends });
const later = () => {
  let settle;
  const promise = new Promise((resolve, reject) => { settle = { resolve, reject }; });
  return { promise, ...settle };
};

const renderPage = () => render(
  <MemoryRouter initialEntries={['/friends']}>
    <Routes>
      <Route path="/friends" element={<FeedPage />} />
      <Route path="/friends/people/:id" element={<div>profile page</div>} />
    </Routes>
  </MemoryRouter>
);
const row = () => screen.findByRole('list', { name: 'Who trained' });
const names = (list) => within(list).getAllByRole('listitem').map((li) => li.textContent.replace(/^[A-Z]{2}/, ''));
const feedShown = () => screen.findByText(/^No workouts yet/);

beforeEach(() => {
  jest.resetAllMocks();
  localStorage.clear();
  clearKept();
  jest.useFakeTimers({ doNotFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'] });
  jest.setSystemTime(new Date(2026, 11, 10, 20)); // a Thursday
  getFeed.mockResolvedValue(feed());
  getStories.mockResolvedValue([you, maya, noah, kim, zoe]);
});
afterEach(() => jest.useRealTimers());

test('you first, then unseen, seen and the others; each says when they trained', async () => {
  localStorage.setItem('storiesSeen:lifter', JSON.stringify({ 2: 91 }));
  renderPage();
  const list = await row();
  expect(names(list)).toEqual(['You', 'Noah', 'Maya', 'Kim', 'Zoe']);
  const unseen = within(list).getByRole('button', { name: 'Noah, trained today, new' });
  const seen = within(list).getByRole('button', { name: 'Maya, trained today' });
  expect(within(unseen).getByTestId('story-picture')).toHaveClass('border-primary');
  expect(within(seen).getByTestId('story-picture')).not.toHaveClass('border-primary');
  const dimmed = within(list).getByRole('link', { name: 'Kim, last trained Monday' });
  expect(within(dimmed).getByTestId('story-picture')).toHaveClass('border-transparent');
  expect(within(list).getByRole('link', { name: "Zoe, hasn't trained yet" })).toBeInTheDocument();
  expect(within(list).getAllByRole('button')).toHaveLength(2); // you have nothing to open
  fireEvent.click(dimmed);
  expect(screen.getByText('profile page')).toBeInTheDocument();
});

test('a fresh workout of yesterday does not say today; a friend already in tomorrow does', () => {
  const people = [{ ...maya, latest_day: '2026-12-09', fresh: true, unseen: true }, { ...noah, latest_day: '2026-12-11', fresh: true, unseen: false }];
  render(<MemoryRouter><StoriesRow stories={{ status: 'ready', people }} onOpen={() => {}} /></MemoryRouter>);
  expect(screen.getByRole('button', { name: 'Maya, trained yesterday, new' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Noah, trained today' })).toBeInTheDocument();
});

test('a fresh person opens their story, you too', () => {
  const onOpen = jest.fn();
  const people = [{ ...you, latest_id: 7, latest_day: '2026-12-10', fresh: true, unseen: true }, { ...maya, fresh: true, unseen: true }];
  render(<MemoryRouter><StoriesRow stories={{ status: 'ready', people }} onOpen={onOpen} /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'You, trained today' }));
  fireEvent.click(screen.getByRole('button', { name: /^Maya/ }));
  expect(onOpen.mock.calls).toEqual([[1], [2]]);
});

test('the Feed does not wait for the row; failing late leaves the space, and the next visit tries again', async () => {
  const slow = later();
  getStories.mockReturnValueOnce(slow.promise);
  const { unmount } = renderPage();
  await feedShown();
  expect(screen.getByTestId('stories-space')).toBeInTheDocument();
  await act(async () => slow.reject(new Error('down')));
  expect(screen.getByTestId('stories-space')).toHaveClass('invisible');
  unmount();
  renderPage();
  expect(names(await row())).toHaveLength(5);
});

test('failing before the Feed is there leaves no space', async () => {
  const slow = later();
  getFeed.mockReturnValue(slow.promise);
  getStories.mockRejectedValue(new Error('down'));
  renderPage();
  await waitFor(() => expect(screen.queryByTestId('stories-space')).not.toBeInTheDocument());
  await act(async () => slow.resolve(feed()));
  await feedShown();
  expect(screen.queryByTestId('stories-space')).not.toBeInTheDocument();
});

test('without friends there is no row, also while it loads and on the next visit', async () => {
  const slow = later();
  getFeed.mockResolvedValue(feed(false));
  getStories.mockReturnValueOnce(slow.promise).mockResolvedValue([you]);
  const { unmount } = renderPage();
  await screen.findByText('No friends yet');
  expect(screen.queryByTestId('stories-space')).not.toBeInTheDocument();
  await act(async () => slow.resolve([you]));
  expect(screen.queryByRole('list', { name: 'Who trained' })).not.toBeInTheDocument();
  unmount();
  renderPage();
  expect(screen.queryByTestId('stories-space')).not.toBeInTheDocument();
  await act(async () => {});
  expect(screen.queryByTestId('stories-space')).not.toBeInTheDocument();
});

test('without friends the row does not come later, whatever the stories answer', async () => {
  const slow = later();
  getFeed.mockResolvedValue(feed(false));
  getStories.mockReturnValueOnce(slow.promise);
  renderPage();
  await screen.findByText('No friends yet');
  await act(async () => slow.resolve([you, maya]));
  expect(screen.queryByRole('list', { name: 'Who trained' })).not.toBeInTheDocument();
  expect(screen.queryByTestId('stories-space')).not.toBeInTheDocument();
});

test('kept for the next visit: shown at once, without someone unfriended meanwhile', async () => {
  const { unmount } = renderPage();
  await row();
  unmount();
  act(() => forgetFriend(3));
  getStories.mockReturnValue(new Promise(() => {}));
  renderPage();
  expect(names(screen.getByRole('list', { name: 'Who trained' }))).toEqual(['You', 'Maya', 'Kim', 'Zoe']);
});

test('the row says while it is touched or scrolled, until shortly after', () => {
  jest.useFakeTimers();
  const hold = jest.fn();
  render(<MemoryRouter><StoriesRow stories={{ status: 'ready', people: [you, maya], hold }} onOpen={() => {}} /></MemoryRouter>);
  const list = screen.getByRole('list', { name: 'Who trained' });
  fireEvent.touchStart(list);
  fireEvent.scroll(list);
  act(() => jest.advanceTimersByTime(2000)); // the finger is still down
  expect(hold.mock.calls).toEqual([[true], [true]]);
  fireEvent.touchEnd(list);
  act(() => jest.advanceTimersByTime(300));
  fireEvent.scroll(list); // rolls on
  act(() => jest.advanceTimersByTime(300));
  expect(hold).not.toHaveBeenCalledWith(false);
  act(() => jest.advanceTimersByTime(300));
  expect(hold).toHaveBeenLastCalledWith(false);
});
