import { act, render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import FeedPage from '../friends/FeedPage';
import { getFeed, setKudos } from '../../api';

jest.mock('../../api', () => ({ getFeed: jest.fn(), setKudos: jest.fn() }));

let mockUnit = 'lb';
jest.mock('../../contexts/PreferencesContext', () => ({ useWeightUnit: () => mockUnit }));

const noah = { id: 2, username: 'noah_b' };
const me = { id: 1, username: 'lifter' };
const item = (id, extra = {}) => ({
  workout_id: id, user: noah, date: '2026-12-08T15:00:00Z', workout_day: '2026-12-08', name: 'Chest Workout',
  exercise_count: 4, total_sets: 12, total_volume: 10000, cardio_duration_sec: 0,
  kudos_count: 0, kudoed_by_me: false, is_own: false, ...extra,
});
const page = (results, next = null, hasFriends = true) => ({ results, next, has_friends: hasFriends });

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/friends']}>
      <Routes>
        <Route path="/friends" element={<FeedPage />} />
        <Route path="/friends/manage" element={<div>manage page</div>} />
        <Route path="/friends/workouts/:id" element={<div>friend workout page</div>} />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  jest.resetAllMocks();
  mockUnit = 'lb';
  jest.useFakeTimers({ doNotFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'] });
  jest.setSystemTime(new Date(2026, 11, 8, 20));
});
afterEach(() => jest.useRealTimers());

test('card shows avatar, username, name, relative date, counts, volume and cardio chip', async () => {
  getFeed.mockResolvedValue(page([
    item(1),
    item(2, { user: me, name: 'Leg Workout', date: '2026-12-07T23:30:00Z', workout_day: '2026-12-07', exercise_count: 1, total_sets: 1,
      cardio_duration_sec: 1800 }),
  ]));
  renderPage();
  const cards = await screen.findAllByTestId('feed-item');
  expect(getFeed).toHaveBeenCalledWith(1);
  const first = within(cards[0]);
  expect(first.getByText('NB')).toBeInTheDocument();
  expect(first.getByText('noah_b')).toBeInTheDocument();
  expect(first.getByText('Chest Workout')).toBeInTheDocument();
  expect(first.getByTestId('feed-item-date')).toHaveTextContent('Today');
  expect(first.getByTestId('feed-item-stats')).toHaveTextContent('4 exercises · 12 sets · 10.0k lb');
  expect(first.queryByTestId('feed-item-cardio')).not.toBeInTheDocument();
  const second = within(cards[1]);
  expect(second.getByText('lifter')).toBeInTheDocument();
  expect(second.getByTestId('feed-item-date')).toHaveTextContent('Yesterday');
  expect(second.getByTestId('feed-item-stats')).toHaveTextContent('1 exercise · 1 set · 10.0k lb');
  expect(second.getByTestId('feed-item-cardio')).toHaveTextContent('+ 30 min cardio');
});

test('volume (lb from the API) is shown in the viewer’s kg', async () => {
  mockUnit = 'kg';
  getFeed.mockResolvedValue(page([item(1, { total_volume: 10000 })]));
  renderPage();
  expect(await screen.findByTestId('feed-item-stats')).toHaveTextContent('4 exercises · 12 sets · 4.5k kg');
});

test('cardio-only workout shows no volume', async () => {
  getFeed.mockResolvedValue(page([item(1, { total_volume: 0, total_sets: 0, exercise_count: 1, cardio_duration_sec: 600 })]));
  renderPage();
  expect(await screen.findByTestId('feed-item-stats')).toHaveTextContent(/^1 exercise · 0 sets$/);
  expect(screen.getByTestId('feed-item-cardio')).toHaveTextContent('+ 10 min cardio');
});

test('Load more appends the next page and disappears on the last one', async () => {
  getFeed
    .mockResolvedValueOnce(page([item(1), item(2)], 2))
    .mockResolvedValueOnce(page([item(2), item(3, { name: 'Back Workout' })], null));
  renderPage();
  expect(await screen.findAllByTestId('feed-item')).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
  await waitFor(() => expect(screen.getAllByTestId('feed-item')).toHaveLength(3));
  expect(getFeed).toHaveBeenLastCalledWith(2);
  expect(screen.getByText('Back Workout')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
});

test('Load more failure keeps the items and offers it again', async () => {
  getFeed.mockResolvedValueOnce(page([item(1)], 2)).mockRejectedValueOnce(new Error('x'));
  renderPage();
  await screen.findByTestId('feed-item');
  fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
  expect(await screen.findByText("Couldn't load more. Try again.")).toBeInTheDocument();
  expect(screen.getAllByTestId('feed-item')).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Load more' })).toBeEnabled();
});

test('no friends: empty state with Add friends going to the manage screen; own workouts still listed', async () => {
  getFeed.mockResolvedValue(page([item(1, { user: me })], null, false));
  renderPage();
  expect(await screen.findByText('No friends yet')).toBeInTheDocument();
  expect(screen.getAllByTestId('feed-item')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Add friends' }));
  expect(screen.getByText('manage page')).toBeInTheDocument();
});

test('header button opens the manage screen', async () => {
  getFeed.mockResolvedValue(page([], null, true));
  renderPage();
  expect(await screen.findByText(/No workouts yet/)).toBeInTheDocument();
  expect(screen.queryByText('No friends yet')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Manage friends' }));
  expect(screen.getByText('manage page')).toBeInTheDocument();
});

test('load error shows Retry', async () => {
  getFeed.mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce(page([item(1)]));
  renderPage();
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
  expect(await screen.findByTestId('feed-item')).toBeInTheDocument();
});

test('tapping a Feed Item opens its read-only workout', async () => {
  getFeed.mockResolvedValue(page([item(42)]));
  renderPage();
  fireEvent.click(await screen.findByText('Chest Workout'));
  expect(await screen.findByText('friend workout page')).toBeInTheDocument();
});

const pr = (exercise_id, exercise_name, kind, value, unit = 'lb') => ({ exercise_id, exercise_name, kind, value, unit });
const fivePrs = [
  pr(1, 'Bench Press', 'heaviest', 225),
  pr(1, 'Bench Press', 'e1rm', 262.5),
  pr(3, 'Pull Up', 'reps', 12, 'reps'),
  pr(3, 'Pull Up', 'e1rm', null),
  pr(4, 'Run', 'distance', 6, 'km'),
];

test('PR badges: first 3, then "+N more"', async () => {
  getFeed.mockResolvedValue(page([item(1, { prs: fivePrs }), item(2, { prs: [] })]));
  renderPage();
  const cards = await screen.findAllByTestId('feed-item');
  const badges = within(cards[0]).getAllByTestId('pr-badge');
  expect(badges.map((b) => b.textContent)).toEqual([
    'Bench Press · Heaviest 225 lb', 'Bench Press · Est. 1RM 262.5 lb', 'Pull Up · Most reps 12 reps',
  ]);
  expect(within(cards[0]).getByTestId('pr-badge-more')).toHaveTextContent('+2 more');
  expect(within(cards[1]).queryByTestId('pr-badge')).not.toBeInTheDocument();
  expect(within(cards[1]).queryByTestId('pr-badge-more')).not.toBeInTheDocument();
});

test('exactly 3 PRs show no overflow; a valueless (friend bodyweight e1rm) badge has no number', async () => {
  getFeed.mockResolvedValue(page([item(1, { prs: fivePrs.slice(2) })]));
  renderPage();
  const badges = await screen.findAllByTestId('pr-badge');
  expect(badges.map((b) => b.textContent)).toEqual([
    'Pull Up · Most reps 12 reps', 'Pull Up · Est. 1RM', 'Run · Longest distance 6 km',
  ]);
  expect(screen.queryByTestId('pr-badge-more')).not.toBeInTheDocument();
});

test('weight PR badges (lb from the API) are shown in the viewer’s kg', async () => {
  mockUnit = 'kg';
  getFeed.mockResolvedValue(page([item(1, { prs: [pr(1, 'Bench Press', 'heaviest', 220.46)] })]));
  renderPage();
  expect(await screen.findByTestId('pr-badge')).toHaveTextContent('Bench Press · Heaviest 100 kg');
});

test('Kudos toggle on a friend\'s card: give then take back, count follows the server', async () => {
  getFeed.mockResolvedValue(page([item(5, { kudos_count: 2 })]));
  // someone else gave Kudos meanwhile: the server's count wins over the optimistic one
  setKudos.mockResolvedValueOnce({ kudos_count: 4, kudoed_by_me: true, kudos: [] });
  setKudos.mockResolvedValueOnce({ kudos_count: 1, kudoed_by_me: false, kudos: [] });
  renderPage();
  const give = await screen.findByRole('button', { name: /^Give Kudos/ });
  expect(give).toHaveAttribute('aria-pressed', 'false');
  expect(within(give).getByTestId('kudos-count')).toHaveTextContent('2');
  fireEvent.click(give);
  const takeBack = screen.getByRole('button', { name: /^Take back Kudos/ });
  expect(takeBack).toHaveAttribute('aria-pressed', 'true');
  await waitFor(() => expect(within(takeBack).getByTestId('kudos-count')).toHaveTextContent('4'));
  expect(setKudos).toHaveBeenLastCalledWith(5, true);
  fireEvent.click(takeBack);
  const again = screen.getByRole('button', { name: /^Give Kudos/ });
  await waitFor(() => expect(within(again).getByTestId('kudos-count')).toHaveTextContent('1'));
  expect(setKudos).toHaveBeenLastCalledWith(5, false);
  // tapping Kudos doesn't open the workout
  expect(screen.queryByText('friend workout page')).not.toBeInTheDocument();
});

test('already-given Kudos shows pressed; a failed toggle reverts', async () => {
  getFeed.mockResolvedValue(page([item(5, { kudos_count: 1, kudoed_by_me: true })]));
  setKudos.mockRejectedValue(new Error('network'));
  renderPage();
  const btn = await screen.findByRole('button', { name: /^Take back Kudos/ });
  fireEvent.click(btn);
  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't update Kudos");
  const reverted = screen.getByRole('button', { name: /^Take back Kudos/ });
  expect(within(reverted).getByTestId('kudos-count')).toHaveTextContent('1');
});

test('own card has no Kudos button, just the count', async () => {
  getFeed.mockResolvedValue(page([
    item(6, { user: me, is_own: true, kudos_count: 3 }),
    item(7, { user: me, is_own: true, kudos_count: 0 }),
  ]));
  renderPage();
  const cards = await screen.findAllByTestId('feed-item');
  expect(screen.queryByRole('button', { name: /Kudos/ })).not.toBeInTheDocument();
  expect(within(cards[0]).getByTestId('kudos-count')).toHaveTextContent('3 Kudos');
  expect(within(cards[1]).queryByTestId('kudos-count')).not.toBeInTheDocument();
});

test('Kudos count is part of the button name for screen readers', async () => {
  getFeed.mockResolvedValue(page([item(5, { kudos_count: 2 })]));
  renderPage();
  expect(await screen.findByRole('button', { name: 'Give Kudos (2 Kudos)' })).toBeInTheDocument();
});

test('rapid taps that both fail roll back to the server state, not an optimistic one', async () => {
  getFeed.mockResolvedValue(page([item(5, { kudos_count: 2 })]));
  let rejectFirst;
  setKudos.mockImplementationOnce(() => new Promise((_, reject) => { rejectFirst = reject; }));
  setKudos.mockRejectedValueOnce(new Error('network'));
  renderPage();
  fireEvent.click(await screen.findByRole('button', { name: /^Give Kudos/ }));
  fireEvent.click(screen.getByRole('button', { name: /^Take back Kudos/ }));
  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't update Kudos");
  await act(async () => rejectFirst(new Error('network')));
  const btn = screen.getByRole('button', { name: /^Give Kudos/ });
  expect(btn).toHaveAttribute('aria-pressed', 'false');
  expect(within(btn).getByTestId('kudos-count')).toHaveTextContent('2');
});

test('a superseded failure then a failed latest tap keep the confirmed (given) state', async () => {
  getFeed.mockResolvedValue(page([item(5, { kudos_count: 2 })]));
  let resolveFirst;
  setKudos.mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }));
  setKudos.mockRejectedValueOnce(new Error('network'));
  renderPage();
  fireEvent.click(await screen.findByRole('button', { name: /^Give Kudos/ }));
  fireEvent.click(screen.getByRole('button', { name: /^Take back Kudos/ }));
  await act(async () => resolveFirst({ kudos_count: 3, kudoed_by_me: true, kudos: [] }));
  // the take-back failed: still given, as the server confirmed
  await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
  const btn = screen.getByRole('button', { name: /^Take back Kudos/ });
  expect(within(btn).getByTestId('kudos-count')).toHaveTextContent('3');
});
