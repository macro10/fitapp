import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import CrewPage from '../CrewPage';
import { clearFormMemory } from '../../../hooks/useFormMemory';
import { clearKept } from '../../../utils/keptPages';
import { toDateKey } from '../../../utils/bodyWeight';
import * as api from '../../../api';

jest.mock('../../../api', () => ({
  getCrew: jest.fn(), startCrew: jest.fn(), renameCrew: jest.fn(), leaveCrew: jest.fn(), getFriends: jest.fn(),
  inviteToCrew: jest.fn(), withdrawCrewInvitation: jest.fn(), acceptCrewInvitation: jest.fn(), declineCrewInvitation: jest.fn(),
}));

const me = { id: 1, username: 'noah' };
const ging = { id: 2, username: 'ging' };
const sam = { id: 3, username: 'sam' };
const kim = { id: 4, username: 'kim' };
const crewWith = (members, invited = [], name = 'Iron Crew') => ({
  crew: {
    id: 5, name, max_members: 8, week_starts_on: '2026-12-14', invited,
    members: members.map((user) => ({ user, trained_days: [] })),
  },
  invitations: [], suggest_start: false,
});
const NO_CREW = { crew: null, invitations: [], suggest_start: false };

const open = () => render(
  <MemoryRouter initialEntries={['/friends/crew']}>
    <Routes>
      <Route path="/friends/crew" element={<CrewPage />} />
      <Route path="/friends" element={<p>Feed</p>} />
    </Routes>
  </MemoryRouter>
);
const invite = (name) => screen.findByRole('button', { name: `Invite ${name}` });

beforeEach(() => {
  clearKept();
  clearFormMemory();
  api.getCrew.mockResolvedValue(crewWith([me, ging]));
  api.getFriends.mockResolvedValue({ friends: [ging, sam, kim], incoming: [], outgoing: [] });
});

test('starting a crew turns the page into that crew', async () => {
  api.getCrew.mockResolvedValue(NO_CREW);
  api.startCrew.mockResolvedValue(crewWith([me]));
  open();
  const name = await screen.findByLabelText('Crew name');
  expect(screen.getByRole('button', { name: 'Start crew' })).toBeDisabled();
  fireEvent.change(name, { target: { value: '  Iron Crew ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Start crew' }));
  expect(await screen.findByRole('heading', { name: 'Iron Crew' })).toBeInTheDocument();
  expect(api.startCrew).toHaveBeenCalledWith('Iron Crew', toDateKey());
});

test("a failed start keeps the name and shows the server's words", async () => {
  api.getCrew.mockResolvedValue(NO_CREW);
  api.startCrew.mockRejectedValue({ response: { status: 400, data: { error: { message: "You're already in a crew" } } } });
  open();
  fireEvent.change(await screen.findByLabelText('Crew name'), { target: { value: 'Iron' } });
  fireEvent.click(screen.getByRole('button', { name: 'Start crew' }));
  expect(await screen.findByRole('alert')).toHaveTextContent("You're already in a crew");
  expect(screen.getByLabelText('Crew name')).toHaveValue('Iron');
});

test('friends outside the crew can be invited, and tapping again withdraws', async () => {
  api.inviteToCrew.mockResolvedValue(crewWith([me, ging], [sam]));
  api.withdrawCrewInvitation.mockResolvedValue(crewWith([me, ging]));
  open();
  const button = await invite('sam');
  expect(screen.queryByRole('button', { name: 'Invite ging' })).not.toBeInTheDocument();
  expect(button).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(button);
  await waitFor(() => expect(button).toHaveAttribute('aria-pressed', 'true'));
  expect(button).toHaveTextContent('Invited');
  expect(api.inviteToCrew).toHaveBeenCalledWith(3, toDateKey());
  fireEvent.click(button);
  await waitFor(() => expect(button).toHaveAttribute('aria-pressed', 'false'));
  expect(api.withdrawCrewInvitation).toHaveBeenCalledWith(3, toDateKey());
});

test('two quick invitations go one after the other, so both stay shown', async () => {
  let answerFirst;
  api.inviteToCrew.mockReturnValueOnce(new Promise((resolve) => { answerFirst = resolve; }));
  api.inviteToCrew.mockResolvedValueOnce(crewWith([me, ging], [sam, kim]));
  open();
  fireEvent.click(await invite('sam'));
  fireEvent.click(await invite('kim'));
  await act(async () => {});
  expect(api.inviteToCrew).toHaveBeenCalledTimes(1);
  await act(async () => answerFirst(crewWith([me, ging], [sam])));
  expect(await invite('kim')).toHaveAttribute('aria-pressed', 'true');
  expect(await invite('sam')).toHaveAttribute('aria-pressed', 'true');
});

test('without friends it points to adding some', async () => {
  api.getFriends.mockResolvedValue({ friends: [], incoming: [], outgoing: [] });
  open();
  expect(await screen.findByRole('link', { name: 'Add friends' })).toHaveAttribute('href', '/friends/manage');
});

test('friends that fail to load can be retried; the rest still works', async () => {
  api.getFriends.mockRejectedValueOnce(new Error('offline'));
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
  expect(screen.getByRole('button', { name: 'Leave crew' })).toBeInTheDocument();
  expect(await invite('sam')).toBeInTheDocument();
});

test('renaming', async () => {
  api.renameCrew.mockResolvedValue(crewWith([me, ging], [], 'Steel Crew'));
  open();
  const name = await screen.findByLabelText('Crew name');
  expect(name).toHaveValue('Iron Crew');
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  fireEvent.change(name, { target: { value: 'Steel Crew' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByRole('heading', { name: 'Steel Crew' })).toBeInTheDocument();
  expect(api.renameCrew).toHaveBeenCalledWith('Steel Crew', toDateKey());
  expect(screen.getByRole('main')).toHaveFocus();
});

test.each([
  ['with others in it', [me, ging], /new invitation/],
  ['as the last one', [me], /ends/],
])('leaving %s says what happens, and only then leaves', async (_, members, words) => {
  api.getCrew.mockResolvedValue(crewWith(members));
  api.leaveCrew.mockResolvedValue(NO_CREW);
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Leave crew' }));
  const prompt = screen.getByRole('alertdialog', { name: 'Leave Iron Crew?' });
  expect(prompt).toHaveTextContent(words);
  expect(api.leaveCrew).not.toHaveBeenCalled();
  fireEvent.click(within(prompt).getByRole('button', { name: 'Leave crew' }));
  await waitFor(() => expect(screen.queryByRole('heading', { name: 'Iron Crew' })).not.toBeInTheDocument());
  expect(api.leaveCrew).toHaveBeenCalledWith(toDateKey());
});

test('a crew that fails to load can be retried', async () => {
  api.getCrew.mockRejectedValueOnce(new Error('offline'));
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
  expect(await screen.findByRole('heading', { name: 'Iron Crew' })).toBeInTheDocument();
});

describe('the week', () => {
  const week = { trained_days: 9, target: 12, streak: 6, counts_you: true };
  const openWeek = async (extra, members = [me, ging]) => {
    const overview = crewWith(members);
    api.getCrew.mockResolvedValue({ ...overview, crew: { ...overview.crew, ...extra } });
    open();
    return screen.findByRole('list', { name: 'Days trained this week' });
  };
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 11, 16, 21, 0)); // late Wednesday the 16th, local time
  });
  afterEach(() => jest.useRealTimers());

  test("each member's days, You first: only names and trained days", async () => {
    const list = await openWeek({
      members: [{ user: me, trained_days: ['2026-12-14', '2026-12-16'] }, { user: ging, trained_days: [] }],
    });
    const rows = [...list.children];
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('You');
    expect(rows[0]).toHaveTextContent('trained Monday and Wednesday');
    expect(rows[1]).toHaveTextContent('ging');
    expect(rows[1]).toHaveTextContent('no days yet');
    expect(api.getCrew).toHaveBeenCalledWith('2026-12-16');
    expect(screen.queryByText(/Invite friends to see their days/)).not.toBeInTheDocument();
  });

  test('the shared target once, the ring only for the eye', async () => {
    await openWeek({ week });
    expect(screen.getAllByText(/9 of 12 days/)).toHaveLength(1);
    expect(screen.getByText('6-week streak')).toBeInTheDocument();
    expect(screen.getByTestId('crew-ring')).toHaveAttribute('aria-hidden', 'true');
  });

  test('the first week has no target, so no ring', async () => {
    await openWeek({ week: { trained_days: 3, target: null, streak: 0, counts_you: false } });
    expect(screen.getByText('3 days this week')).toBeInTheDocument();
    expect(screen.getByText('Your first shared week starts Monday')).toBeInTheDocument();
    expect(screen.queryByTestId('crew-ring')).not.toBeInTheDocument();
  });

  test('joined in the middle of a week', async () => {
    await openWeek({ week: { ...week, counts_you: false } });
    expect(screen.getByText('Your days count from Monday')).toBeInTheDocument();
  });

  test('alone in the crew: one line about inviting friends', async () => {
    await openWeek({}, [me]);
    expect(screen.getByText(/Invite friends to see their days/)).toBeInTheDocument();
  });
});

describe('an invitation', () => {
  const INVITED = { ...NO_CREW, invitations: [{ crew: { id: 5, name: 'Iron Crew' }, from: ging }] };
  const refusal = (status, message) => ({ response: { status, data: { error: { message } } } });
  beforeEach(() => api.getCrew.mockResolvedValue(INVITED));

  test('joining shows the crew', async () => {
    api.acceptCrewInvitation.mockResolvedValue(crewWith([me, ging]));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Join Iron Crew' }));
    expect(await screen.findByRole('button', { name: 'Leave crew' })).toBeInTheDocument();
    expect(screen.queryByText(/invited you/)).not.toBeInTheDocument();
    expect(api.acceptCrewInvitation).toHaveBeenCalledWith(5, toDateKey());
  });

  test('"Not now" declines it', async () => {
    api.declineCrewInvitation.mockResolvedValue(NO_CREW);
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Not now, Iron Crew' }));
    await waitFor(() => expect(screen.queryByText(/invited you/)).not.toBeInTheDocument());
    expect(api.declineCrewInvitation).toHaveBeenCalledWith(5, toDateKey());
  });

  test("a full crew: the server's words, and the invitation stays", async () => {
    api.acceptCrewInvitation.mockRejectedValue(refusal(400, 'Iron Crew is full right now'));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Join Iron Crew' }));
    expect(await screen.findByText('Iron Crew is full right now')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Join Iron Crew' })).toBeEnabled();
  });

  test('withdrawn meanwhile: it goes away', async () => {
    api.acceptCrewInvitation.mockRejectedValue(refusal(404, 'Not found.'));
    open();
    const join = await screen.findByRole('button', { name: 'Join Iron Crew' });
    api.getCrew.mockResolvedValue(NO_CREW);
    fireEvent.click(join);
    await waitFor(() => expect(screen.queryByText(/invited you/)).not.toBeInTheDocument());
    expect(screen.queryByText('Not found.')).not.toBeInTheDocument();
  });
});
