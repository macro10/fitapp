import { act, render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import FeedPage from '../friends/FeedPage';
import { getComments, getFeed, setReaction } from '../../api';
import { trayButton } from '../../testUtils/reactionTray';
import { FEED_KEY } from '../../utils/keptFriends';
import { setKept } from '../../utils/keptPages';

jest.mock('../../api', () => ({ getCrew: () => Promise.resolve({ crew: null, invitations: [], suggest_start: false }), getFeed: jest.fn(), setReaction: jest.fn(), getComments: jest.fn() }));

let mockUnit = 'lb';
let mockGender = 'female';
jest.mock('../../contexts/PreferencesContext', () => ({
  useWeightUnit: () => mockUnit, usePreferences: () => ({ gender: mockGender }),
}));

const noah = { id: 2, username: 'noah_b' };
const me = { id: 1, username: 'lifter' };
const item = (id, extra = {}) => ({
  workout_id: id, user: noah, date: '2026-12-08T15:00:00Z', workout_day: '2026-12-08', name: 'Chest Workout',
  exercise_count: 4, total_sets: 12, total_volume: 10000, cardio_duration_sec: 0,
  kudos_count: 0, kudoed_by_me: false, is_own: false, ...extra,
});
const reacted = (counts, mine = null) => ({
  reactions: { kudos: 0, strong: 0, fire: 0, ...counts }, my_reaction: mine,
  kudos_count: Object.values(counts).reduce((a, b) => a + b, 0), kudoed_by_me: mine !== null,
});
const reaction = (name) => screen.getByRole('button', { name });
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
  mockGender = 'female';
  jest.useFakeTimers({ doNotFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'] });
  jest.setSystemTime(new Date(2026, 11, 8, 20));
});
afterEach(() => jest.useRealTimers());

const bench = {
  exercise_id: 1, exercise_name: 'Bench Press', kind: 'heaviest', value: 325, unit: 'lb', gain: 10, set: null, more_records: 5, more_lifts: 3,
};

test('a workout with a record is a full post: who, the short title, the record panel with the large value, its gain and the lift once', async () => {
  getFeed.mockResolvedValue(page([item(1, { headline: bench, cardio_duration_sec: 1800 })]));
  renderPage();
  const post = within(await screen.findByTestId('feed-item'));
  expect(getFeed).toHaveBeenCalledWith(1);
  expect(post.getByText('NB')).toBeInTheDocument();
  expect(post.getByText('noah_b')).toBeInTheDocument();
  expect(post.getByText('Chest')).toBeInTheDocument();
  expect(post.getByTestId('record-value')).toHaveTextContent(/^325$/);
  const line = within(post.getByTestId('record-panel'));
  expect(line.getByText('lb')).toBeInTheDocument();
  expect(line.getByTestId('record-gain')).toHaveTextContent(/^up 10 lb$/);
  expect(line.getByTestId('pr-trophy')).toBeInTheDocument();
  expect(line.getByTestId('record-lift')).toHaveTextContent(/^Bench Press$/);
  expect(line.getByTestId('more-records')).toHaveTextContent(/^\+3 more$/);
  // the kind of record and the sizes are read out, not shown
  expect(post.getByRole('link', {
    name: 'noah_b Chest Workout today Bench Press, heaviest yet, 325 lb, 10 lb more than before, records on 3 more lifts 12 sets · 10.0k lb · 30 min cardio',
  })).toHaveAttribute('href', '/friends/workouts/1');
  for (const hidden of [/heaviest yet/, /12 sets/]) expect(post.getByText(hidden)).toHaveClass('sr-only');
  expect(post.queryByText(/exercises/)).not.toBeInTheDocument();
  expect(post.queryByTestId('pr-line')).not.toBeInTheDocument();
  expect(post.getByRole('button', { name: /^React to/ })).toBeInTheDocument();
  expect(post.queryByText('0')).not.toBeInTheDocument();
});

test('the chip counts the other lifts with a record, not the records; one is singular for screen readers, none has no chip', async () => {
  getFeed.mockResolvedValue(page([
    item(1, { headline: { ...bench, more_records: 4, more_lifts: 1 } }), item(2, { headline: { ...bench, more_records: 2, more_lifts: 0 } }),
  ]));
  renderPage();
  const [one, none] = await screen.findAllByTestId('record-panel');
  expect(within(one).getByTestId('more-records')).toHaveTextContent(/^\+1 more$/);
  expect(one.firstChild).toHaveTextContent(/10 lb more than before, records on 1 more lift$/);
  expect(within(none).queryByTestId('more-records')).not.toBeInTheDocument();
  expect(none.firstChild).toHaveTextContent(/10 lb more than before$/);
});

test('the record panel shows the short lift name, the full name is read out; gold only on the trophy', async () => {
  const headline = { ...bench, exercise_name: 'Barbell Bench Press - Medium Grip' };
  const prs = [{ exercise_id: 1, exercise_name: headline.exercise_name, kind: 'heaviest', value: 325, unit: 'lb' },
    { exercise_id: 2, exercise_name: 'Squat', kind: 'heaviest', value: 100, unit: 'lb' }];
  getFeed.mockResolvedValue(page([item(1, { headline, prs })]));
  renderPage();
  const line = await screen.findByTestId('record-panel');
  const lift = within(line).getByTestId('record-lift');
  expect(lift).toHaveTextContent(/^Bench Press$/);
  expect(lift.className).not.toMatch(/text-pr/);
  expect(within(line).getByTestId('more-records').className).not.toMatch(/text-pr\b/);
  expect(screen.queryByText(/Squat/)).not.toBeInTheDocument(); // no second list of lifts
  expect(screen.getByRole('link', { name: /Barbell Bench Press - Medium Grip, heaviest yet, 325 lb/ })).toBeInTheDocument();
});

test('a pace record reads its gain as it is', async () => {
  getFeed.mockResolvedValue(page([item(1, {
    headline: { ...bench, exercise_name: 'Running', kind: 'pace', value: 300, unit: 'km', gain: 20, more_records: 0, more_lifts: 0 },
  })]));
  renderPage();
  expect((await screen.findByTestId('record-panel')).firstChild).toHaveTextContent(/, 20 sec\/km faster$/);
});

test('a friend\'s bodyweight estimate names the exercise without any number', async () => {
  getFeed.mockResolvedValue(page([item(1, {
    headline: { ...bench, exercise_name: 'Pull Up', kind: 'e1rm', value: null, gain: null, more_records: 0, more_lifts: 0 },
  })]));
  renderPage();
  const line = await screen.findByTestId('record-panel');
  expect(within(line).getByTestId('record-lift')).toHaveTextContent(/^Pull Up$/);
  expect(screen.queryByTestId('record-value')).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: /^noah_b Chest Workout today Pull Up, strongest yet 12 sets/ })).toBeInTheDocument();
});

test('a workout without a record or a reaction is one line that opens it, without reaction buttons', async () => {
  getFeed.mockResolvedValue(page([item(1, { headline: null }), item(2, { name: ' ', total_sets: 0, cardio_duration_sec: 600 })]));
  renderPage();
  const lines = await screen.findAllByTestId('feed-item');
  expect(within(lines[0]).getByRole('link', { name: 'noah_b Chest Workout 12 sets today' })).toHaveAttribute('href', '/friends/workouts/1');
  expect(within(lines[1]).getByRole('link', { name: 'noah_b Untitled Workout 10 min today' })).toBeInTheDocument();
  expect(screen.queryByTestId('headline')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Kudos|Strong|Fire/ })).not.toBeInTheDocument();
});

test('an answer without `headline` (older server) reads as a line', async () => {
  getFeed.mockResolvedValue(page([item(1, { prs: [{ exercise_id: 1, exercise_name: 'Bench Press', kind: 'heaviest', value: 225, unit: 'lb' }] })]));
  renderPage();
  expect(within(await screen.findByTestId('feed-item')).getByRole('link', { name: 'noah_b Chest Workout 12 sets today' })).toBeInTheDocument();
});

test('a friend\'s name opens their page, in a post and in a line; your own opens nothing', async () => {
  getFeed.mockResolvedValue(page([
    item(1, { headline: bench }), item(2),
    item(3, { user: me, is_own: true, headline: bench }), item(4, { user: me, is_own: true }),
  ]));
  renderPage();
  const items = await screen.findAllByTestId('feed-item');
  items.slice(0, 2).forEach((i) => {
    const links = within(i).getAllByRole('link');
    expect(links).toHaveLength(2); // the person and the workout, side by side
    expect(within(i).getByRole('link', { name: 'noah_b' })).toHaveAttribute('href', '/friends/people/2');
    links.forEach((link) => expect(link.querySelector('a')).toBeNull());
  });
  items.slice(2).forEach((i) => {
    expect(within(i).getByRole('link')).toHaveAccessibleName(/^You Chest /);
  });
});

test("a friend's name takes taps on its own line and above, never on the title below it", async () => {
  // Layout rule only: that a tap on a short title ("Back") opens the workout is checked in the running app (UI atlas "Feed" tap).
  getFeed.mockResolvedValue(page([item(1, { headline: bench }), item(2)]));
  renderPage();
  const items = await screen.findAllByTestId('feed-item');
  items.forEach((i) => {
    const person = within(i).getByRole('link', { name: 'noah_b' });
    const edges = (side) => [...person.classList].filter((c) => new RegExp(`^after:-?${side}-`).test(c));
    expect(edges('top')).toEqual([expect.stringMatching(/^after:top-\[calc\(-/)]); // above its own line
    expect(edges('bottom')).toEqual(['after:bottom-0']); // ends at its own bottom, never below
  });
});

test('the item is read out with the full workout name, the title shown stays short', async () => {
  getFeed.mockResolvedValue(page([item(1, { headline: bench }), item(2)]));
  renderPage();
  const items = await screen.findAllByTestId('feed-item');
  items.forEach((i) => {
    expect(within(i).getByRole('link', { name: /^noah_b Chest Workout / })).toHaveAttribute('href', expect.stringMatching(/^\/friends\/workouts\//));
    expect(within(i).getByText('Chest')).toHaveAttribute('aria-hidden', 'true');
    expect(within(i).getByText('Chest Workout')).toHaveClass('sr-only');
  });
});

test('the words read out for an item point only at parts it has', async () => {
  const latest_comment = { user: { id: 3, username: 'Ging' }, text: 'Nice', created_at: '2026-12-08T16:00:00Z' };
  getFeed.mockResolvedValue(page([
    item(1, { headline: bench }), item(2), item(3, { comment_count: 1, latest_comment, muscles: null }), // record, line, post without record
    item(4, { comment_count: 1, latest_comment, total_sets: 0, total_volume: 0, exercise_count: 0, muscles: null }),
  ]));
  renderPage();
  await screen.findAllByTestId('feed-item');
  const named = [...document.querySelectorAll('[aria-labelledby]')];
  expect(named.length).toBeGreaterThanOrEqual(4);
  named.forEach((el) => el.getAttribute('aria-labelledby').split(' ').forEach((id) => {
    expect({ id, found: Boolean(document.getElementById(id)) }).toEqual({ id, found: true });
  }));
});

test('a custom exercise keeps its name as typed in the record line', async () => {
  const name = 'Barbell Bench Press - Medium Grip';
  getFeed.mockResolvedValue(page([item(1, { headline: { ...bench, exercise_name: name, is_custom: true } })]));
  renderPage();
  expect(await screen.findByTestId('record-lift')).toHaveTextContent(name);
});

test("the author header is its own way to their page, outside the card's link; others named in the card are text", async () => {
  const latest_comment = { user: { id: 3, username: 'Ging' }, text: 'Nice', created_at: '2026-12-08T16:00:00Z' };
  getFeed.mockResolvedValue(page([item(1, { headline: bench, comment_count: 1, latest_comment }), item(2)]));
  renderPage();
  const items = await screen.findAllByTestId('feed-item');
  items.forEach((i) => {
    const name = within(i).getByRole('link', { name: 'noah_b' });
    expect(name).not.toHaveAttribute('tabindex', '-1'); // its own tab stop
    expect(name.parentElement.closest('a')).toBeNull();
    expect(name.className).toMatch(/after:absolute/); // a tap area larger than the name
    // up and left only: below the name is the workout's title
    expect(name).toHaveClass('after:-left-3', 'after:top-[calc(-8px-min(1rem,5vw))]', 'after:bottom-0', 'after:right-0');
  });
  expect(within(items[0]).queryByRole('link', { name: 'Ging' })).toBeNull();
  expect(within(screen.getByTestId('latest-comment')).getByText('Ging').closest('button')).toBe(screen.getByTestId('latest-comment'));
});

test('own workouts are by "You"', async () => {
  getFeed.mockResolvedValue(page([
    item(1, { user: me, is_own: true, headline: bench }), item(2, { user: me, is_own: true }),
  ]));
  renderPage();
  const items = await screen.findAllByTestId('feed-item');
  items.forEach((i) => expect(within(i).getByText('You')).toBeInTheDocument());
  expect(screen.queryByText('lifter')).not.toBeInTheDocument();
});

test('no day headings: each workout says its own day, newest first, over two pages', async () => {
  const yesterday = { workout_day: '2026-12-07' };
  getFeed
    .mockResolvedValueOnce(page([item(1), item(2, yesterday)], 2))
    .mockResolvedValueOnce(page([item(3, yesterday), item(4, { workout_day: '2026-11-20' })]));
  renderPage();
  fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
  await waitFor(() => expect(screen.getAllByTestId('feed-item')).toHaveLength(4));
  expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
  expect(screen.getAllByTestId('feed-item').map((i) => i.textContent.split(', ').pop())).toEqual(['today', 'yesterday', 'yesterday', 'Nov 20']);
});

test('weights (lb from the API) are shown in the viewer’s kg', async () => {
  mockUnit = 'kg';
  getFeed.mockResolvedValue(page([item(1, { headline: { ...bench, value: 220.46, gain: 22.05, more_records: 0 } })]));
  renderPage();
  expect(await screen.findByTestId('record-value')).toHaveTextContent(/^100$/);
  expect(screen.getByTestId('record-gain')).toHaveTextContent(/^up 10 kg$/);
  expect(screen.getByTestId('feed-item-stats')).toHaveTextContent(/^12 sets · 4.5k kg$/);
});

test('a post without a record has one line of two facts at most: sets and volume, or the cardio time', async () => {
  getFeed.mockResolvedValue(page([
    item(1, { kudos_count: 1, total_volume: 0, total_sets: 0, exercise_count: 1, cardio_duration_sec: 600 }),
  ]));
  renderPage();
  expect(await screen.findByTestId('feed-item-stats')).toHaveTextContent(/^10 min$/);
});

test('a post without a record shows sets and volume; cardio time on top of them is only read out', async () => {
  getFeed.mockResolvedValue(page([item(2, { kudos_count: 1, cardio_duration_sec: 600 })]));
  renderPage();
  const stats = await screen.findByTestId('feed-item-stats');
  expect(stats).toHaveTextContent(/^12 sets · 10.0k lb · 10 min cardio$/);
  expect(within(stats).getByText(/10 min/)).toHaveClass('sr-only'); // read out, not shown
  expect(stats).not.toHaveClass('sr-only');
});

test('taking back the only reaction keeps the post open under the finger, without a 0', async () => {
  getFeed.mockResolvedValue(page([item(5, reacted({ fire: 1 }, 'fire'))]));
  setReaction.mockResolvedValue(reacted({}));
  renderPage();
  fireEvent.click(await screen.findByRole('button', { name: /^Fire, your reaction/ }));
  await act(async () => {});
  expect(setReaction).toHaveBeenCalledWith(5, null);
  expect(reaction(/^React to/)).toHaveAttribute('aria-pressed', 'false');
  expect(screen.queryByTestId('people-line')).not.toBeInTheDocument();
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
  expect(screen.getByText('Back')).toBeInTheDocument();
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

test('no friends: empty state with a quiet link going to the manage screen; own workouts still listed', async () => {
  getFeed.mockResolvedValue(page([item(1, { user: me })], null, false));
  renderPage();
  expect(await screen.findByText('No friends yet')).toBeInTheDocument();
  expect(screen.getAllByTestId('feed-item')).toHaveLength(1);
  fireEvent.click(screen.getByRole('link', { name: 'Add by username' }));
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
  fireEvent.click(await screen.findByText('Chest'));
  expect(await screen.findByText('friend workout page')).toBeInTheDocument();
});

test('reacting shows at once, then the count follows the server; the same one takes it back', async () => {
  getFeed.mockResolvedValue(page([item(5, reacted({ kudos: 2 }))]));
  // someone else reacted meanwhile: the server's counts win over the optimistic ones
  setReaction.mockResolvedValueOnce(reacted({ kudos: 4 }, 'kudos'));
  setReaction.mockResolvedValueOnce(reacted({ kudos: 1 }));
  renderPage();
  const kudos = await trayButton('Nice');
  expect(kudos).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(kudos);
  expect(reaction(/^Nice, your reaction/)).toHaveAttribute('aria-pressed', 'true');
  expect(await screen.findByRole('button', { name: 'Reactions: You and 3 others' })).toBeInTheDocument();
  expect(setReaction).toHaveBeenLastCalledWith(5, 'kudos');
  fireEvent.click(reaction(/^Nice, your reaction/));
  expect(await screen.findByRole('button', { name: 'Reactions: 1 person' })).toBeInTheDocument();
  expect(setReaction).toHaveBeenLastCalledWith(5, null);
  // reacting doesn't open the workout
  expect(screen.queryByText('friend workout page')).not.toBeInTheDocument();
});

test('another reaction replaces the first', async () => {
  getFeed.mockResolvedValue(page([item(5, reacted({ kudos: 2 }, 'kudos'))]));
  setReaction.mockResolvedValue(reacted({ kudos: 1, strong: 1 }, 'strong'));
  renderPage();
  fireEvent.click(await trayButton('Strong'));
  const check = () => {
    expect(screen.getByTestId('people-line')).toHaveTextContent('You and 1 other');
    expect(reaction(/^Strong, your reaction/)).toHaveAttribute('aria-pressed', 'true');
  };
  check();
  await act(async () => {});
  check();
  expect(setReaction.mock.calls).toEqual([[5, 'strong']]);
});

test('a failed change goes back to the earlier reaction', async () => {
  getFeed.mockResolvedValue(page([item(5, reacted({ kudos: 1 }, 'kudos'))]));
  setReaction.mockRejectedValue(new Error('network'));
  renderPage();
  fireEvent.click(await trayButton('Fire'));
  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't update your reaction");
  expect(reaction(/^Nice, your reaction/)).toHaveAttribute('aria-pressed', 'true');
});

test('own card has no reaction buttons, just the counts above 0', async () => {
  getFeed.mockResolvedValue(page([
    item(6, { user: me, is_own: true, ...reacted({ kudos: 3, fire: 1 }) }),
    item(7, { user: me, is_own: true, ...reacted({}) }),
  ]));
  renderPage();
  const cards = await screen.findAllByTestId('feed-item');
  expect(screen.queryByRole('button', { name: 'Choose a reaction' })).not.toBeInTheDocument();
  expect(within(cards[0]).getByTestId('people-line')).toHaveTextContent('4 people');
  expect(within(cards[1]).queryByTestId('people-line')).not.toBeInTheDocument();
});

test('an answer without `reactions` (older server) reads as Nice', async () => {
  getFeed.mockResolvedValue(page([item(5, { kudos_count: 2, kudoed_by_me: true })]));
  renderPage();
  expect(await screen.findByRole('button', { name: /^Nice, your reaction/ })).toHaveAttribute('aria-pressed', 'true');
});

test('rapid taps that both fail roll back to the server state, not an optimistic one', async () => {
  getFeed.mockResolvedValue(page([item(5, reacted({ kudos: 2 }))]));
  let rejectFirst;
  setReaction.mockImplementationOnce(() => new Promise((_, reject) => { rejectFirst = reject; }));
  setReaction.mockRejectedValueOnce(new Error('network'));
  renderPage();
  fireEvent.click(await trayButton('Nice'));
  fireEvent.click(await trayButton('Fire'));
  await act(async () => {}); // the first request starts just after the tap
  await act(async () => rejectFirst(new Error('network')));
  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't update your reaction");
  expect(reaction(/^React to/)).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByTestId('people-line')).toHaveTextContent('2 people');
});

test('a failed latest tap keeps what the server confirmed before it', async () => {
  getFeed.mockResolvedValue(page([item(5, reacted({ kudos: 2 }))]));
  let resolveFirst;
  setReaction.mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }));
  setReaction.mockRejectedValueOnce(new Error('network'));
  renderPage();
  fireEvent.click(await trayButton('Nice'));
  fireEvent.click(await trayButton('Nice'));
  await act(async () => {}); // the first request starts just after the tap
  await act(async () => resolveFirst(reacted({ kudos: 3 }, 'kudos')));
  // the take-back failed: still given, as the server confirmed
  await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
  expect(reaction(/^Nice, your reaction/)).toHaveAttribute('aria-pressed', 'true');
});

test('quick taps reach the server one by one, so the last one wins there too', async () => {
  getFeed.mockResolvedValue(page([item(5, reacted({ kudos: 1 }))]));
  let resolveFirst;
  setReaction.mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }));
  setReaction.mockResolvedValueOnce(reacted({ kudos: 1, strong: 1 }, 'strong'));
  renderPage();
  fireEvent.click(await trayButton('Fire'));
  await act(async () => {});
  fireEvent.click(await trayButton('Strong'));
  await act(async () => {});
  expect(setReaction.mock.calls).toEqual([[5, 'fire']]);
  expect(reaction(/^Strong, your reaction/)).toHaveAttribute('aria-pressed', 'true');
  await act(async () => resolveFirst(reacted({ kudos: 1, fire: 1 }, 'fire')));
  expect(setReaction.mock.calls).toEqual([[5, 'fire'], [5, 'strong']]);
  expect(reaction(/^Strong, your reaction/)).toHaveAttribute('aria-pressed', 'true');
});

test('a comment makes a full post with the latest one, and how many when there are more', async () => {
  const latest_comment = { user: { id: 3, username: 'Ging' }, text: 'Nice\nwork', created_at: '2026-12-08T16:00:00Z' };
  getFeed.mockResolvedValue(page([
    item(1, { comment_count: 1, latest_comment }), item(2, { comment_count: 3, latest_comment, is_own: true }),
    item(3, { comment_count: 0, latest_comment: null }),
  ]));
  renderPage();
  const lines = await screen.findAllByTestId('latest-comment');
  expect(lines[0].textContent.trim()).toBe('Ging: Nice\nwork');
  expect(lines[1]).toHaveTextContent('Ging: Nice work View all 3 comments');
  expect(screen.getByRole('button', { name: /^Comment on noah_b's Chest Workout/ })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^Comment on your Chest Workout/ })).toBeInTheDocument();
  expect(within(screen.getAllByTestId('feed-item')[2]).getAllByRole('link')).toHaveLength(2); // still one line: who and which workout
  expect(within(screen.getAllByTestId('feed-item')[2]).queryByRole('button', { name: /^Comment on/ })).not.toBeInTheDocument();
  getComments.mockResolvedValue([]);
  expect(getComments).not.toHaveBeenCalled();
  await act(async () => { fireEvent.click(lines[1]); });
  expect(screen.getByRole('dialog', { name: 'Comments' })).toBeInTheDocument();
  expect(getComments).toHaveBeenCalledWith(2);
});

test('an older server without comments: no comment button', async () => {
  getFeed.mockResolvedValue(page([item(1, { headline: bench })]));
  renderPage();
  await screen.findByTestId('record-panel');
  expect(screen.queryByRole('button', { name: /^Comment on/ })).not.toBeInTheDocument();
});

describe('body map', () => {
  const muscles = { main: ['back', 'arms'], secondary: ['shoulders'] };
  const map = () => screen.queryByTestId('body-map');

  test('a full post shows what it trained: a hidden drawing, and the same once in words in the link\'s name', async () => {
    getFeed.mockResolvedValue(page([item(1, { headline: bench, muscles })]));
    renderPage();
    const post = await screen.findByTestId('feed-item');
    expect(screen.getAllByText('Trained back and arms, also shoulders')).toHaveLength(1);
    expect(map()).toHaveAttribute('aria-hidden', 'true');
    expect(within(post).getByRole('link', { name: /Trained back and arms, also shoulders$/ })).toBeInTheDocument();
    expect(map().querySelector('.fill-primary')).toBeInTheDocument();
    expect(map().querySelector('[data-level="secondary"]')).toBeInTheDocument();
  });

  test('the figure is the viewer\'s own, whoever posted', async () => {
    const drawings = [];
    for (const gender of ['female', 'male']) {
      mockGender = gender;
      getFeed.mockResolvedValue(page([item(1, { headline: bench, muscles }), item(2, { headline: bench, muscles, is_own: true, user: me })]));
      const { unmount } = renderPage();
      const [first, second] = await screen.findAllByTestId('body-map');
      expect(first.innerHTML).toBe(second.innerHTML);
      drawings.push(first.innerHTML);
      unmount();
    }
    expect(drawings[0]).not.toBe(drawings[1]);
  });

  test.each([
    ['cardio only', { muscles: { main: [], secondary: [] } }, 'female'],
    ['an older server', {}, 'female'],
    ['no figure chosen', { muscles }, null],
    ['preferences not loaded', { muscles }, undefined],
  ])('no map: %s', async (_, extra, gender) => {
    mockGender = gender;
    getFeed.mockResolvedValue(page([item(1, { headline: bench, ...extra })]));
    renderPage();
    await screen.findByTestId('feed-item-stats');
    expect(map()).not.toBeInTheDocument();
    expect(screen.queryAllByText(/^Trained/)).toHaveLength(gender ? 0 : 1);
  });

  test('a quiet line has no map and no extra words', async () => {
    getFeed.mockResolvedValue(page([item(1, { muscles })]));
    renderPage();
    await screen.findByTestId('feed-item');
    expect(map()).not.toBeInTheDocument();
    expect(screen.queryByText(/^Trained/)).not.toBeInTheDocument();
  });
});

describe('Crew moments', () => {
  const moment = (day, extra = {}) => ({ starts_on: '2026-12-07', day, crew_name: 'Iron Crew', trained_days: 12, target: 12, ...extra });
  const withMoments = (feedPage, ...moments) => ({ ...feedPage, crew_moments: moments });
  const moments = () => screen.queryAllByRole('link', { name: /reached its target/ });

  test('a reached target is one quiet card above the items of its day, going to the crew', async () => {
    getFeed.mockResolvedValue(withMoments(page([item(1), item(2, { workout_day: '2026-12-07' })]), moment('2026-12-07')));
    renderPage();
    await screen.findAllByTestId('feed-item');
    const [card, ...others] = moments();
    expect(others).toEqual([]);
    expect(card).toHaveTextContent(/^Iron Crew reached its target 12 of 12 days, yesterday$/);
    expect(card).toHaveAttribute('href', '/friends/crew');
    const [today, yesterday, ...rest] = screen.getAllByTestId('feed-item');
    expect(rest).toEqual([]);
    expect(today).toHaveTextContent(/today$/);
    expect(yesterday).toHaveTextContent(/yesterday$/);
    expect(today.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card.compareDocumentPosition(yesterday) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test('it stays with Load more, and older ones wait until their day is loaded', async () => {
    getFeed
      .mockResolvedValueOnce(withMoments(page([item(1)], 2), moment('2026-12-08'), moment('2026-11-18', { crew_name: 'Old Crew' })))
      .mockResolvedValueOnce(page([item(2, { workout_day: '2026-11-20' })]));
    renderPage();
    const more = await screen.findByRole('button', { name: 'Load more' });
    expect(moments()).toHaveLength(1);
    fireEvent.click(more);
    await waitFor(() => expect(moments()).toHaveLength(2)); // no next page: all of them, also below the last item
    const [first, old] = moments();
    expect(first).toHaveTextContent(/, today$/);
    expect(old).toHaveTextContent(/^Old Crew .*, Nov 18$/);
    expect(screen.getAllByTestId('feed-item')[1].compareDocumentPosition(old) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test('shown without any workouts too', async () => {
    getFeed.mockResolvedValue(withMoments(page([]), moment('2026-12-08')));
    renderPage();
    expect(await screen.findByRole('link', { name: /reached its target/ })).toBeInTheDocument();
    expect(screen.queryByText(/No workouts yet/)).not.toBeInTheDocument();
    expect(screen.queryAllByTestId('feed-item')).toEqual([]);
  });

  test('a reached challenge is the same quiet card, below the target reached that day', async () => {
    const challenge = { starts_on: '2026-12-07', crew_name: 'Iron Crew' };
    getFeed
      .mockResolvedValueOnce({
        ...withMoments(page([item(1), item(2, { workout_day: '2026-12-07' })], 2), moment('2026-12-07')),
        challenge_moments: [
          { ...challenge, day: '2026-12-07', kind: 'days', amount: 3, muscle_group: null },
          { ...challenge, day: '2026-11-28', starts_on: '2026-11-23', kind: 'sets', amount: 100, muscle_group: 'legs' },
        ],
      })
      .mockResolvedValueOnce(page([item(3, { workout_day: '2026-11-20' })]));
    renderPage();
    const card = await screen.findByRole('link', { name: 'Iron Crew: everyone trained 3 days Yesterday' });
    expect(card).toHaveAttribute('href', '/friends/crew');
    expect(moments()[0].compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card.compareDocumentPosition(screen.getAllByTestId('feed-item')[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole('link', { name: /leg sets/ })).not.toBeInTheDocument(); // its day isn't loaded yet
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByRole('link', { name: 'Iron Crew did 100 leg sets together Nov 28' })).toBeInTheDocument();
    expect(card).toBeInTheDocument();
  });

  test('a reached challenge is shown without any workouts too', async () => {
    getFeed.mockResolvedValue({
      ...page([]),
      challenge_moments: [{ starts_on: '2026-12-07', day: '2026-12-08', crew_name: 'Iron Crew', kind: 'days', amount: 1, muscle_group: null }],
    });
    renderPage();
    expect(await screen.findByRole('link', { name: 'Iron Crew: everyone trained 1 day Today' })).toBeInTheDocument();
    expect(screen.queryByText(/No workouts yet/)).not.toBeInTheDocument();
  });

  test('a Feed kept from before this field still opens', async () => {
    setKept(FEED_KEY, { items: [item(1)], next: null, hasFriends: true, pages: 1 });
    getFeed.mockReturnValue(new Promise(() => {}));
    renderPage();
    expect(await screen.findByTestId('feed-item')).toBeInTheDocument();
    expect(moments()).toEqual([]);
  });
});

test('a failed Feed says the server when it answered with an error', async () => {
  getFeed.mockRejectedValue({ response: { status: 500 } });
  const { unmount } = renderPage();
  expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong on our side.');
  unmount();
});

