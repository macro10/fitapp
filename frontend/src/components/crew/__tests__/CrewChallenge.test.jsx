import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import CrewPage from '../CrewPage';
import FeedPage from '../../friends/FeedPage';
import { Toaster } from '../../ui/toaster';
import { clearFormMemory } from '../../../hooks/useFormMemory';
import { clearKept } from '../../../utils/keptPages';
import * as api from '../../../api';

jest.mock('../../../api', () => ({
  getFeed: jest.fn(), getCrew: jest.fn(), getFriends: jest.fn(), proposeChallenge: jest.fn(), joinChallenge: jest.fn(),
  leaveChallenge: jest.fn(), takeBackChallenge: jest.fn(), hideChallenge: jest.fn(),
}));

const TODAY = '2026-12-16';
const me = { id: 1, username: 'noah' };
const ging = { id: 2, username: 'ging' };
const IN = {
  id: 9, kind: 'days', amount: 3, muscle_group: null, starts_on: '2026-12-14', members: 4, is_in: true, hidden: false,
  can_join: false, can_leave: true, can_take_back: false, progress: { done: 2, of: 4 }, your_days: 2,
};
const OUT = { ...IN, members: 3, is_in: false, can_join: true, can_leave: false, progress: null, your_days: null };
const crewWith = (challenge, can_propose_for = null) => ({
  crew: {
    id: 5, name: 'Iron Crew', max_members: 8, week_starts_on: '2026-12-14', invited: [],
    members: [me, ging].map((user) => ({ user, trained_days: [] })), challenge, can_propose_for,
  },
  invitations: [], suggest_start: false,
});
const refusal = (status, code, message) => ({ response: { status, data: { error: { code, message } } } });

const open = (path) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/friends" element={<FeedPage />} />
      <Route path="/friends/crew" element={<CrewPage />} />
    </Routes>
    <Toaster />
  </MemoryRouter>
);
const openCard = async (challenge) => {
  api.getCrew.mockResolvedValue(crewWith(challenge));
  open('/friends');
  await screen.findByRole('link', { name: 'Iron Crew' });
  return screen.getByRole('region', { name: 'Crew' });
};
const openPage = async (challenge, canProposeFor) => {
  api.getCrew.mockResolvedValue(crewWith(challenge, canProposeFor));
  open('/friends/crew');
  await screen.findByRole('button', { name: 'Leave crew' });
};
const button = (name) => screen.getByRole('button', { name });
const press = (name) => fireEvent.click(button(name));
const pending = () => {
  let settle;
  const promise = new Promise((resolve, reject) => { settle = { resolve, reject }; });
  return { promise, ...settle };
};

beforeEach(() => {
  jest.resetAllMocks();
  clearKept();
  clearFormMemory();
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 11, 16, 12, 0)); // a Wednesday, local time
  api.getFeed.mockResolvedValue({ results: [], next: null, has_friends: true });
  api.getFriends.mockResolvedValue({ friends: [], incoming: [], outgoing: [] });
});
afterEach(() => {
  act(() => jest.runOnlyPendingTimers());
  jest.useRealTimers();
});

describe('on the Crew card', () => {
  test('in it: progress and your own part, nothing to press', async () => {
    const card = await openCard(IN);
    expect(card).toHaveTextContent('Everyone trains 3 days');
    expect(card).toHaveTextContent('2 of 4 made it');
    expect(card).toHaveTextContent('You: 2 of 3 days');
    expect(screen.getByTestId('challenge-bar')).toHaveAttribute('aria-hidden', 'true');
    expect(within(card).queryByRole('button')).not.toBeInTheDocument();
  });

  test('not in it: the line, how many are in, and buttons above the link, not in it', async () => {
    const card = await openCard(OUT);
    expect(card).toHaveTextContent('3 are in');
    expect(screen.queryByTestId('challenge-bar')).not.toBeInTheDocument();
    for (const name of ['Join challenge', 'Not now, challenge']) {
      expect(button(name).closest('a')).toBeNull();
      expect(button(name).closest('.z-10')).not.toBeNull();
    }
    expect(within(card).getAllByRole('link')).toHaveLength(1);
  });

  test.each([['hidden', { ...OUT, hidden: true }], ['none', null], ['an older answer', undefined]])('%s: nothing', async (_, challenge) => {
    const card = await openCard(challenge);
    expect(card).not.toHaveTextContent(/Everyone trains|are in/);
    expect(within(card).queryByRole('button')).not.toBeInTheDocument();
  });

  test('two taps on Join join once; then the focus is on the crew', async () => {
    const answer = pending();
    api.joinChallenge.mockReturnValue(answer.promise);
    const card = await openCard(OUT);
    press('Join challenge');
    press('Join challenge');
    press('Not now, challenge');
    await act(async () => answer.resolve(crewWith(IN)));
    expect(api.joinChallenge).toHaveBeenCalledTimes(1);
    expect(api.joinChallenge).toHaveBeenCalledWith(9, TODAY);
    expect(api.hideChallenge).not.toHaveBeenCalled();
    expect(card).toHaveTextContent('2 of 4 made it');
    expect(card).toHaveFocus();
  });

  test('Not now takes it off the card', async () => {
    api.hideChallenge.mockResolvedValue(crewWith({ ...OUT, hidden: true }));
    const card = await openCard(OUT);
    press('Not now, challenge');
    await waitFor(() => expect(card).not.toHaveTextContent('Everyone trains'));
    expect(api.hideChallenge).toHaveBeenCalledWith(9, TODAY);
    expect(card).toHaveFocus();
  });

  test('a failure leaves it as it was, with the focus and a message', async () => {
    api.joinChallenge.mockRejectedValue(new Error('offline'));
    const card = await openCard(OUT);
    button('Join challenge').focus();
    press('Join challenge');
    expect(await screen.findByText("Couldn't join. Try again.")).toBeInTheDocument();
    expect(card).toHaveTextContent('3 are in');
    expect(button('Join challenge')).toHaveFocus();
    api.joinChallenge.mockResolvedValue(crewWith(IN));
    press('Join challenge');
    await waitFor(() => expect(card).toHaveTextContent('2 of 4 made it'));
  });

  test('one that is gone: says so and loads the crew again', async () => {
    api.joinChallenge.mockRejectedValue(refusal(404, 'not_found', 'Not found.'));
    const card = await openCard(OUT);
    api.getCrew.mockResolvedValue(crewWith(null));
    press('Join challenge');
    expect(await screen.findByText('This challenge is no longer there')).toBeInTheDocument();
    await waitFor(() => expect(card).not.toHaveTextContent('Everyone trains'));
    expect(card).toHaveFocus();
  });

  test("too late: the server's words, and the crew as it is now", async () => {
    api.joinChallenge.mockRejectedValue(refusal(400, 'too_late', 'Joining was open until Thursday'));
    const card = await openCard(OUT);
    api.getCrew.mockResolvedValue(crewWith({ ...OUT, can_join: false }));
    press('Join challenge');
    expect(await screen.findByText('Joining was open until Thursday')).toBeInTheDocument();
    await waitFor(() => expect(card).not.toHaveTextContent('Everyone trains'));
  });
});

describe('on the crew page', () => {
  const propose = async (week = '2026-12-14') => {
    await openPage(null, week);
    press('Propose a challenge');
    return screen.findByRole('dialog', { name: 'Propose a challenge' });
  };

  test('days: proposed once for this week, then the focus is on the page', async () => {
    const answer = pending();
    api.proposeChallenge.mockReturnValue(answer.promise);
    const sheet = await propose();
    expect(sheet).toHaveTextContent('For this week');
    expect(within(sheet).queryByRole('radio', { name: 'legs' })).not.toBeInTheDocument();
    press('More days');
    press('Propose');
    press('Propose');
    await act(async () => answer.resolve(crewWith({ ...IN, amount: 4, members: 1, can_leave: false, can_take_back: true })));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.proposeChallenge).toHaveBeenCalledTimes(1);
    expect(api.proposeChallenge).toHaveBeenCalledWith({ kind: 'days', amount: 4, muscle_group: null }, TODAY);
    expect(screen.getByText('Everyone trains 4 days')).toBeInTheDocument();
    expect(screen.getByText('Challenge set for this week')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Propose a challenge' })).not.toBeInTheDocument();
    act(() => jest.advanceTimersByTime(50));
    expect(screen.getByRole('main')).toHaveFocus();
  });

  test("sets of a muscle group, for next week while this week's runs", async () => {
    api.proposeChallenge.mockResolvedValue(crewWith(IN));
    await openPage(IN, '2026-12-21');
    press('Propose a challenge');
    const sheet = await screen.findByRole('dialog');
    expect(sheet).toHaveTextContent('For next week, from Monday, Dec 21');
    fireEvent.click(screen.getByRole('radio', { name: /^Sets together/ }));
    fireEvent.click(screen.getByRole('radio', { name: 'back' }));
    press('Fewer sets');
    expect(sheet).toHaveTextContent('90');
    press('Propose');
    expect(await screen.findByText('Challenge set for next week')).toBeInTheDocument();
    expect(api.proposeChallenge).toHaveBeenCalledWith({ kind: 'sets', amount: 90, muscle_group: 'back' }, TODAY);
  });

  test('at the end of the range the button keeps the focus and does nothing', async () => {
    await propose();
    button('More days').focus();
    for (let i = 0; i < 9; i += 1) press('More days');
    expect(screen.getByRole('status', { name: 'Amount' })).toHaveTextContent('7 days');
    expect(button('More days')).toHaveFocus();
    expect(button('More days')).toHaveAttribute('aria-disabled', 'true');
  });

  test('a failed proposal keeps the sheet and what was chosen', async () => {
    api.proposeChallenge.mockRejectedValue(new Error('offline'));
    const sheet = await propose();
    press('More days');
    press('Propose');
    expect(await within(sheet).findByRole('alert')).toHaveTextContent("Couldn't propose it. Try again.");
    expect(sheet).toHaveTextContent('4 days');
  });

  test('someone else was first: the sheet says so and the crew is loaded again', async () => {
    api.proposeChallenge.mockRejectedValue(refusal(400, 'already_one', 'Your crew already has a challenge for that week'));
    const sheet = await propose();
    api.getCrew.mockResolvedValue(crewWith(OUT));
    press('Propose');
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('Your crew already has a challenge for that week');
    await waitFor(() => expect(api.getCrew).toHaveBeenCalledTimes(2));
    expect(sheet).toHaveTextContent('For this week');
  });

  test('a hidden one can still be joined here', async () => {
    api.joinChallenge.mockResolvedValue(crewWith(IN));
    await openPage({ ...OUT, hidden: true });
    expect(screen.queryByRole('button', { name: /Not now/ })).not.toBeInTheDocument();
    press('Join challenge');
    expect(await screen.findByText('2 of 4 made it')).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveFocus();
  });

  test('too late to join: the line without a button', async () => {
    await openPage({ ...OUT, can_join: false });
    expect(screen.getByText('Everyone trains 3 days')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Join challenge' })).not.toBeInTheDocument();
  });

  test.each([
    ['Leave challenge', IN, 'leaveChallenge', OUT],
    ['Take it back', { ...IN, members: 1, can_leave: false, can_take_back: true }, 'takeBackChallenge', null],
  ])('%s asks first, acts once, and the focus is on the page', async (name, challenge, request, after) => {
    const answer = pending();
    api[request].mockReturnValue(answer.promise);
    await openPage(challenge);
    press(name);
    const confirm = within(await screen.findByRole('alertdialog'));
    expect(api[request]).not.toHaveBeenCalled();
    const yes = confirm.getByRole('button', { name });
    fireEvent.click(yes);
    fireEvent.click(yes);
    await act(async () => answer.resolve(crewWith(after)));
    expect(api[request]).toHaveBeenCalledTimes(1);
    expect(api[request]).toHaveBeenCalledWith(9, TODAY);
    act(() => jest.advanceTimersByTime(50));
    expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveFocus();
  });

  test('a failed leave changes nothing and says so', async () => {
    api.leaveChallenge.mockRejectedValue(new Error('offline'));
    await openPage(IN);
    press('Leave challenge');
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Leave challenge' }));
    expect(await screen.findByText("Couldn't leave the challenge. Try again.")).toBeInTheDocument();
    expect(screen.getByText('2 of 4 made it')).toBeInTheDocument();
    expect(button('Leave challenge')).toBeInTheDocument();
  });
});
