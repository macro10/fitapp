import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { getFeedWorkout, setReaction } from '../../api';
import { trayButton } from '../../testUtils/reactionTray';
import { PostActions } from '../friends/PostActions';
import { useReactions } from '../friends/Reactions';
import { FEED_KEY } from '../../utils/keptFriends';
import { getKept, setKept } from '../../utils/keptPages';

jest.mock('../../contexts/AuthContext', () => ({ useUsername: () => 'lifter' }));
jest.mock('../../api', () => ({ setReaction: jest.fn(), getFeedWorkout: jest.fn() }));

const row = (id, username, kind, is_friend = true) => ({ user: { id, username }, kind, is_friend });
const noah = row(7, 'noah', 'fire');
const me = (kind) => row(1, 'lifter', kind, false);
let nextId = 100; // kept workouts live on between tests
const item = (over) => ({
  workout_id: nextId++, user: { id: 2, username: 'maya' }, name: 'Legs Workout', is_own: false, comment_count: 0, latest_comment: null,
  kudos_count: 0, reactions: {}, my_reaction: null, reacted_by: [], ...over,
});
const answer = (rows, mine) => ({
  kudos_count: rows.length, my_reaction: mine, kudoed_by_me: !!mine, kudos: rows.map((r) => r.user), reacted_by: rows,
  reactions: rows.reduce((all, { kind }) => ({ ...all, [kind]: (all[kind] || 0) + 1 }), {}),
});

function Actions({ item: shown }) {
  return <PostActions item={shown} reactions={useReactions(shown.workout_id, shown)} />;
}
const show = (shown) => render(<MemoryRouter><Actions item={shown} /></MemoryRouter>);
const flame = () => screen.getByRole('button', { name: /^(React|.+, your reaction) to maya's Legs Workout$/ });
const tray = () => screen.queryByRole('dialog', { name: 'Choose a reaction' });
// jsdom has no PointerEvent
const pointer = (type, x = 0, y = 0) => fireEvent(flame(), new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }));
const wait = (ms) => act(async () => { jest.advanceTimersByTime(ms); });
const hold = async () => { pointer('pointerdown'); await wait(400); pointer('pointerup'); };

beforeEach(() => { jest.resetAllMocks(); jest.useFakeTimers(); });
afterEach(() => jest.useRealTimers());

test('a tap gives Fire and shows you at once; another takes it back', async () => {
  let arrive;
  setReaction.mockImplementationOnce(() => new Promise((resolve) => { arrive = resolve; }));
  const shown = item({ kudos_count: 1, reactions: { fire: 1 }, reacted_by: [noah] });
  show(shown);
  expect(flame()).toHaveTextContent(/^React$/);
  fireEvent.click(flame());
  expect(flame()).toHaveTextContent(/^Fire$/);
  expect(flame()).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByTestId('people-line')).toHaveTextContent('You and noah');
  expect(within(screen.getByTestId('people-line')).getByText('L')).toBeInTheDocument(); // the viewer's own initials
  await act(async () => {}); // the tap is sent
  await act(async () => arrive(answer([row(8, 'kim', 'strong'), noah, me('fire')], 'fire')));
  expect(setReaction).toHaveBeenLastCalledWith(shown.workout_id, 'fire');
  expect(screen.getByTestId('people-line')).toHaveTextContent('You, noah and kim'); // as the server says

  setReaction.mockResolvedValueOnce(answer([noah], null));
  await act(async () => { fireEvent.click(flame()); });
  expect(setReaction).toHaveBeenLastCalledWith(shown.workout_id, null);
  expect(flame()).toHaveTextContent(/^React$/);
  expect(screen.getByTestId('people-line')).toHaveTextContent(/noah$/);
});

test('a tap takes back any own reaction; kind kudos reads "Nice"', async () => {
  setReaction.mockResolvedValue(answer([], null));
  show(item({ kudos_count: 1, reactions: { kudos: 1 }, my_reaction: 'kudos' }));
  expect(flame()).toHaveTextContent(/^Nice$/);
  await act(async () => { fireEvent.click(flame()); });
  expect(setReaction).toHaveBeenLastCalledWith(expect.any(Number), null);
  expect(screen.queryByTestId('people-line')).toBeNull();
});

test('holding opens the tray; the click after it is no tap; a pick is sent and closes it', async () => {
  setReaction.mockResolvedValue(answer([me('strong')], 'strong'));
  show(item());
  await hold();
  fireEvent.click(flame(), { detail: 1 });
  expect(setReaction).not.toHaveBeenCalled();
  expect(within(tray()).getAllByRole('button').map((b) => b.textContent)).toEqual(['Nice', 'Strong', 'Fire']);
  await act(async () => { fireEvent.click(within(tray()).getByRole('button', { name: 'Strong' })); });
  expect(tray()).toBeNull();
  expect(setReaction.mock.calls).toEqual([[expect.any(Number), 'strong']]);
  expect(flame()).toHaveTextContent(/^Strong$/);
});

test('a short press or a finger that moves opens nothing; a small tremble still holds', async () => {
  show(item());
  pointer('pointerdown');
  await wait(300);
  pointer('pointerup');
  await wait(400);
  expect(tray()).toBeNull();
  pointer('pointerdown');
  pointer('pointermove', 0, 11);
  await wait(500);
  expect(tray()).toBeNull();
  pointer('pointerdown');
  pointer('pointermove', 6, 6);
  await wait(400);
  expect(tray()).toBeInTheDocument();
});

test('the phone\'s own menu does not open on the button', () => {
  show(item());
  expect(fireEvent.contextMenu(flame())).toBe(false); // prevented
});

test('Escape closes the tray without a reaction; the focus goes back to the held button', async () => {
  show(item());
  await hold();
  expect(tray()).toContainElement(document.activeElement);
  fireEvent.keyDown(document.activeElement, { key: 'Escape' });
  await wait(10);
  expect(tray()).toBeNull();
  expect(flame()).toHaveFocus();
  expect(setReaction).not.toHaveBeenCalled();
});

test('a tap on the button while the tray is open only closes it', async () => {
  show(item());
  await hold();
  pointer('pointerdown');
  pointer('pointerup');
  fireEvent.click(flame(), { detail: 1 });
  await wait(10);
  expect(tray()).toBeNull();
  expect(setReaction).not.toHaveBeenCalled();
});

test('without holding: a control opens the tray at the current one, and gets the focus back', async () => {
  show(item({ kudos_count: 1, reactions: { strong: 1 }, my_reaction: 'strong' }));
  const strong = await trayButton('Strong');
  await wait(10);
  expect(strong).toHaveAttribute('aria-pressed', 'true');
  expect(strong).toHaveFocus();
  fireEvent.keyDown(strong, { key: 'Escape' });
  await wait(10);
  expect(screen.getByRole('button', { name: 'Choose a reaction' })).toHaveFocus();
});

test('a failure goes back, people too, and says so', async () => {
  setReaction.mockRejectedValue(new Error('x'));
  show(item({ kudos_count: 1, reactions: { fire: 1 }, reacted_by: [noah] }));
  await act(async () => { fireEvent.click(flame()); });
  expect(flame()).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByTestId('people-line')).toHaveTextContent(/noah$/);
  expect(screen.getByRole('alert')).toHaveTextContent("Couldn't update your reaction");
});

test('an own post: who reacted, no reaction button; the sheet lists everyone, after a failure on Retry', async () => {
  getFeedWorkout.mockRejectedValueOnce(new Error('x'));
  const own = item({ is_own: true, kudos_count: 2, reactions: { fire: 1, kudos: 1 }, reacted_by: [noah, row(8, 'kim', 'kudos')] });
  show(own);
  expect(screen.queryByRole('button', { name: 'Choose a reaction' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Reactions: noah and kim' }));
  const sheet = screen.getByRole('dialog', { name: 'Reactions' });
  expect(within(sheet).getByRole('status', { name: 'Loading reactions' })).toBeInTheDocument();
  await wait(0);
  getFeedWorkout.mockResolvedValue({ ...own, reacted_by: [row(8, 'kim', 'kudos'), noah] });
  await act(async () => { fireEvent.click(within(sheet).getByRole('button', { name: /retry|try again/i })); });
  expect(getFeedWorkout).toHaveBeenLastCalledWith(own.workout_id);
  expect(within(sheet).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['KIkimNice', 'NOnoahFire']);
});

test('the kept Feed keeps the others after a change of kind, also a newer non-friend with the same one', async () => {
  const shown = item({ kudos_count: 2, reactions: { fire: 1, strong: 1 }, my_reaction: 'fire', reacted_by: [row(8, 'kim', 'strong', false)] });
  setKept(FEED_KEY, { items: [shown] });
  setReaction.mockResolvedValue(answer([me('strong'), row(8, 'kim', 'strong', false)], 'strong'));
  show(shown);
  fireEvent.click(screen.getByRole('button', { name: 'Choose a reaction' }));
  await act(async () => { fireEvent.click(within(tray()).getByRole('button', { name: 'Strong' })); });
  expect(setReaction).toHaveBeenLastCalledWith(shown.workout_id, 'strong');
  expect(getKept(FEED_KEY).items[0].reacted_by.map(({ user }) => user.username)).toEqual(['kim']);
  expect(screen.getByTestId('people-line')).toHaveTextContent('You and kim');
});

test('each name in the people line is set apart, so a right-to-left one leaves the sentence in order', () => {
  show(item({ kudos_count: 2, reactions: { fire: 1, strong: 1 }, reacted_by: [noah, row(8, 'kim', 'strong')] }));
  const names = [...screen.getByTestId('people-line').querySelectorAll('bdi')].map((name) => name.textContent);
  expect(names).toEqual(['noah', 'kim']);
});
