import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import FriendPage from '../friends/FriendPage';
import { Toaster } from '../ui/toaster';
import { FEED_KEY, FRIENDS_KEY, friendFeedKey, friendPageKey, keepReactions } from '../../utils/keptFriends';
import { clearKept, getKept, setKept } from '../../utils/keptPages';
import * as api from '../../api';

jest.mock('../../api', () => ({
  getFriendPage: jest.fn(), getFriendFeed: jest.fn(), unfriend: jest.fn(), setReaction: jest.fn(),
}));
jest.mock('../../contexts/PreferencesContext', () => ({ useWeightUnit: () => 'lb', usePreferences: () => ({ gender: null }) }));

const noah = { id: 2, username: 'Noah' };
const item = (id, name, extra = {}) => ({
  workout_id: id, user: noah, date: '2026-12-08T15:00:00Z', workout_day: '2026-12-08', name, exercise_count: 4,
  total_sets: 12, total_volume: 0, cardio_duration_sec: 0, kudos_count: 0, kudoed_by_me: false, is_own: false, ...extra,
});
const friendPage = {
  user: noah,
  lifts: { items: [], more: false },
  weeks: [
    { starts_on: '2026-11-16', trained_days: [] },
    { starts_on: '2026-11-23', trained_days: ['2026-11-29'] },
    { starts_on: '2026-11-30', trained_days: ['2026-11-30', '2026-12-02'] },
    { starts_on: '2026-12-07', trained_days: [] },
  ],
};
const set = (weight, reps, extra = {}) => ({ weight, reps, weight_unit: weight === null ? null : 'lb', added: false, ...extra });
const lift = (id, name, yours = set(225, 5), theirs = set(245, 3)) => ({ exercise: { id, name }, yours, theirs });
const withLifts = (items, more = false) => api.getFriendPage.mockResolvedValue({ ...friendPage, lifts: { items, more } });
const answer = (results, next = null) => ({ results, next, has_friends: true });
const notFound = () => Object.assign(new Error('404'), { response: { status: 404 } });

const open = () => render(
  <MemoryRouter initialEntries={['/friends', '/friends/people/2']}>
    <Routes>
      <Route path="/friends" element={<div>feed page</div>} />
      <Route path="/friends/people/:id" element={<FriendPage />} />
    </Routes>
    <Toaster />
  </MemoryRouter>
);
const askToUnfriend = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'More actions' }));
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Unfriend' }));
  return within(await screen.findByRole('alertdialog'));
};

beforeEach(() => {
  jest.resetAllMocks();
  clearKept();
  jest.useFakeTimers({ doNotFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'] });
  jest.setSystemTime(new Date(2026, 11, 8, 20));
  api.getFriendPage.mockResolvedValue(friendPage);
  api.getFriendFeed.mockResolvedValue(answer([item(1, 'Chest Workout')]));
});
afterEach(() => jest.useRealTimers());

test('four weeks, one sentence each, and the workouts by day', async () => {
  open();
  const weeks = await screen.findByRole('list', { name: 'Days trained' });
  expect(within(weeks).getAllByTestId('week-text').map((w) => w.textContent)).toEqual([
    'Nov 16–22: no days', 'Nov 23–29: trained Sunday', 'Last week: trained Monday and Wednesday', 'This week: no days yet',
  ]);
  expect(api.getFriendPage).toHaveBeenCalledWith(2, '2026-12-08');
  expect(api.getFriendFeed).toHaveBeenCalledWith(2, 1);
  expect(screen.getByRole('heading', { level: 1, name: 'Noah' })).toBeInTheDocument();
  expect(within(screen.getByTestId('feed-item')).getByRole('link', { name: /Chest Workout.*\btoday\b/ }))
    .toHaveAttribute('href', '/friends/workouts/1');
  expect(screen.queryByRole('link', { name: 'Noah' })).not.toBeInTheDocument(); // this page already
});

test('Load more adds the next page', async () => {
  api.getFriendFeed.mockImplementation(async (id, page) =>
    page === 1 ? answer([item(1, 'Chest Workout')], 2) : answer([item(2, 'Leg Workout')]));
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
  expect(await screen.findByText('Leg')).toBeInTheDocument();
  expect(screen.getByText('Chest')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
});

test('no workouts yet', async () => {
  api.getFriendFeed.mockResolvedValue(answer([]));
  open();
  expect(await screen.findByText('No workouts yet.')).toBeInTheDocument();
});

test('a 404 reads "Not available", without a menu', async () => {
  api.getFriendPage.mockRejectedValue(notFound());
  api.getFriendFeed.mockRejectedValue(notFound());
  open();
  expect(await screen.findByRole('heading', { name: 'Not available' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'More actions' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Back to Feed' }));
  expect(await screen.findByText('feed page')).toBeInTheDocument();
});

test.each(['getFriendPage', 'getFriendFeed'])('%s failing offers Retry', async (name) => {
  api[name].mockRejectedValueOnce(new Error('offline'));
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('Chest')).toBeInTheDocument();
});

test('shows at once when opened again', () => {
  setKept(friendPageKey(2), { ...friendPage, today: '2026-12-08' });
  setKept(friendFeedKey(2), { items: [item(1, 'Chest Workout')], next: null, pages: 1 });
  api.getFriendPage.mockReturnValue(new Promise(() => {}));
  api.getFriendFeed.mockReturnValue(new Promise(() => {}));
  open();
  expect(screen.getByText('Chest')).toBeInTheDocument();
});

test('a reaction reaches the Feed and every kept friend page', () => {
  setKept(FEED_KEY, { items: [item(1, 'Chest Workout')] });
  setKept(friendFeedKey(2), { items: [item(1, 'Chest Workout'), item(2, 'Leg Workout')] });
  keepReactions(1, { kudos_count: 1, my_reaction: 'fire' });
  expect(getKept(FEED_KEY).items[0].my_reaction).toBe('fire');
  expect(getKept(friendFeedKey(2)).items.map((i) => i.my_reaction)).toEqual(['fire', undefined]);
});

test('unfriend asks, then goes back and forgets the friend', async () => {
  setKept(FEED_KEY, { items: [item(1, 'Chest Workout'), item(9, 'Mine', { user: { id: 1, username: 'me' }, is_own: true })] });
  setKept(FRIENDS_KEY, { friends: [noah, { id: 3, username: 'sam' }], incoming: [], outgoing: [] });
  api.unfriend.mockResolvedValue();
  open();
  fireEvent.click((await askToUnfriend()).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  expect(api.unfriend).not.toHaveBeenCalled();

  fireEvent.click((await askToUnfriend()).getByRole('button', { name: 'Unfriend' }));
  expect(await screen.findByText('feed page')).toBeInTheDocument();
  expect(api.unfriend).toHaveBeenCalledWith(2);
  expect(screen.queryByText('Not available')).not.toBeInTheDocument();
  expect(getKept(friendPageKey(2))).toBeUndefined();
  expect(getKept(friendFeedKey(2))).toBeUndefined();
  expect(getKept(FEED_KEY).items.map((i) => i.name)).toEqual(['Mine']);
  expect(getKept(FRIENDS_KEY).friends.map((f) => f.username)).toEqual(['sam']);
});

test('a failed unfriend stays on the page and says so', async () => {
  api.unfriend.mockRejectedValue(new Error('offline'));
  open();
  fireEvent.click((await askToUnfriend()).getByRole('button', { name: 'Unfriend' }));
  expect(await screen.findByText("Couldn't unfriend Noah")).toBeInTheDocument();
  expect(screen.getByText('Chest')).toBeInTheDocument();
});

test('an unfriend answered after logout changes nothing for the next user', async () => {
  let done;
  api.unfriend.mockReturnValue(new Promise((resolve) => { done = resolve; }));
  const { unmount } = open();
  fireEvent.click((await askToUnfriend()).getByRole('button', { name: 'Unfriend' }));
  unmount();
  clearKept();
  setKept(FEED_KEY, { items: [item(1, 'Chest Workout')] });
  await act(async () => done());
  expect(getKept(FEED_KEY).items).toHaveLength(1);
});

describe('Lifts you both do', () => {
  const table = () => screen.findByRole('table', { name: 'Lifts you both do' });
  const rows = async () => within(await table()).getAllByRole('link');
  // what a row shows: the full name, when it differs, is only for screen readers
  const shown = (link) => (link.querySelector('[aria-hidden="true"]') || link).textContent;
  const cells = (row) => within(row).getAllByRole('cell').map((cell) => cell.textContent);

  test('hidden when there are none', async () => {
    open();
    await screen.findByText('Chest');
    expect(screen.queryByText('Lifts you both do')).not.toBeInTheDocument();
  });

  test('a table: You and the friend as column headers, the unit once, values without it', async () => {
    withLifts([
      lift(7, 'Barbell Bench Press - Medium Grip', set(225, 5), set(100, 1, { weight_unit: 'kg' })),
      lift(8, 'Pull-up', set(0, 12, { added: true }), set(25, 5, { added: true })),
      lift(9, 'Push-up', set(null, 30), set(null, 1)),
    ]);
    open();
    const lifts = await table();
    const headers = within(lifts).getAllByRole('columnheader');
    expect(headers.map((th) => th.textContent)).toEqual(['Lift', 'You', 'Noah']);
    headers.forEach((th) => expect(th).toHaveAttribute('scope', 'col'));
    expect(lifts).toHaveAccessibleDescription('lb × reps');

    const [, bench, pullUp, pushUp] = within(lifts).getAllByRole('row');
    const name = within(bench).getByRole('rowheader');
    expect(name).toHaveAttribute('scope', 'row');
    expect(within(name).getByText('Bench Press')).toHaveAttribute('aria-hidden', 'true');
    expect(name).toHaveClass('truncate');
    expect(bench).toHaveClass('min-h-[48px]');
    expect(within(name).getByRole('link', { name: 'Barbell Bench Press - Medium Grip' })).toHaveAttribute('href', '/exercises/7');
    expect(cells(bench)).toEqual(['225 × 5', '220.5 × 1']);
    expect(cells(pullUp)).toEqual(['BW × 12', 'BW + 25 × 5']);
    expect(cells(pushUp)).toEqual(['30 reps', '1 rep']);
  });

  test('two lifts that would share a short name keep their equipment word', async () => {
    withLifts([lift(7, 'Barbell Bench Press - Medium Grip'), lift(8, 'Dumbbell Bench Press')]);
    open();
    expect((await rows()).map(shown)).toEqual(['Barbell Bench Press', 'Dumbbell Bench Press']);
  });

  test('without a weight in any row there is no unit', async () => {
    withLifts([lift(9, 'Push-up', set(null, 30), set(null, 1))]);
    open();
    expect(await table()).not.toHaveAttribute('aria-describedby');
    expect(screen.queryByText('lb × reps')).not.toBeInTheDocument();
  });

  test('a long value widens both columns alike, so it stays under its header', async () => {
    withLifts([lift(7, 'Squat', set(265, 5), set(245, 5)), lift(8, 'Pull-up', set(0, 12, { added: true }), set(25, 5, { added: true }))]);
    open();
    const lifts = await table();
    expect(lifts.style.getPropertyValue('--value-column')).toBe('6.60rem');
    const [, you, friend] = within(lifts).getAllByRole('columnheader');
    const [yours, theirs] = within(within(lifts).getAllByRole('row')[1]).getAllByRole('cell');
    [you, friend, yours, theirs].forEach((part) => expect(part).toHaveClass('basis-[var(--value-column)]', 'shrink-0'));
    expect(yours).not.toHaveClass('min-w-max');
  });

  test('a missing value is a dash that reads "no value"; both values look the same', async () => {
    withLifts([lift(7, 'Squat', set(265, 5), null)]);
    open();
    const [yours, theirs] = within(within(await table()).getAllByRole('row')[1]).getAllByRole('cell');
    expect(theirs).toHaveTextContent(/^–no value$/);
    expect(within(theirs).getByText('–')).toHaveAttribute('aria-hidden', 'true');
    expect(within(theirs).getByText('no value')).toHaveClass('sr-only');
    expect(yours.className).toBe(theirs.className);
    expect(yours).toHaveClass('whitespace-nowrap');
  });

  test('a long friend name is cut off in its column, whole in its title', async () => {
    const long = { id: 2, username: 'NoahTheBossOfAllBossesEver' };
    api.getFriendPage.mockResolvedValue({ ...friendPage, user: long, lifts: { items: [lift(7, 'Squat')], more: false } });
    open();
    const theirs = within(await table()).getAllByRole('columnheader')[2];
    expect(theirs).toHaveTextContent('NoahTheBossOfAllBossesEver');
    expect(theirs).toHaveClass('truncate');
    expect(theirs).toHaveAttribute('title', 'NoahTheBossOfAllBossesEver');
  });

  test('the first five, then all; still all after coming back', async () => {
    withLifts(Array.from({ length: 20 }, (_, i) => lift(i + 1, `Lift ${i + 1}`)), true);
    const { unmount } = open();
    expect(await rows()).toHaveLength(5);
    expect(screen.queryByText('The 20 you trained most recently.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
    expect(await rows()).toHaveLength(20);
    expect(screen.getByText('The 20 you trained most recently.')).toBeInTheDocument();
    unmount();
    open();
    expect(await rows()).toHaveLength(20);
    fireEvent.click(screen.getByRole('button', { name: 'Show fewer' }));
    expect(await rows()).toHaveLength(5);
  });

  test('five need no button', async () => {
    withLifts(Array.from({ length: 5 }, (_, i) => lift(i + 1, `Lift ${i + 1}`)));
    open();
    expect(await rows()).toHaveLength(5);
    expect(screen.queryByRole('button', { name: 'Show all' })).not.toBeInTheDocument();
  });
});
