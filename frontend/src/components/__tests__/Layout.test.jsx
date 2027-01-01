import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useParams } from 'react-router-dom';
import Layout from '../Layout';
import { START_WORKOUT_PATH } from '../ui/BottomNav';
import { newDraft, saveDraft, deleteDraft } from '../../utils/workoutDrafts';
import { getSocialBadge, markSocialSeen } from '../../api';

jest.mock('../../api', () => ({
  getSocialBadge: jest.fn(),
  markSocialSeen: jest.fn(),
}));

const pe = (id) => ({ id, exercise: 1, sets: 1, reps_per_set: [10], weights_per_set: [100] });

function Logger() {
  const { draftId } = useParams();
  return <div>logger:{draftId}</div>;
}

const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<div>home page</div>} />
          <Route path="analytics" element={<div>progress page</div>} />
          <Route path="friends" element={<div>friends page</div>} />
        </Route>
        <Route path="/log/:draftId" element={<Logger />} />
        <Route path={START_WORKOUT_PATH} element={<div>exercise selector</div>} />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  getSocialBadge.mockReset().mockResolvedValue({ incoming_requests: 0, new_kudos: 0 });
  markSocialSeen.mockReset().mockResolvedValue(undefined);
  localStorage.clear();
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-12-05T12:00:00Z'));
});
afterEach(() => jest.useRealTimers());

const startedAgo = (id, ms, extra = {}) =>
  saveDraft({ ...newDraft(id, new Date(Date.now() - ms)), exercises: [pe('x')], ...extra });

test('no resume bar without drafts, or with only empty drafts', () => {
  saveDraft(newDraft('empty'));
  renderAt('/');
  expect(screen.getByText('home page')).toBeInTheDocument();
  expect(screen.queryByTestId('resume-bar')).not.toBeInTheDocument();
});

test('no resume bar on Home (its draft list is the Resume entry)', () => {
  startedAgo('d1', 60000);
  renderAt('/');
  expect(screen.getByText('home page')).toBeInTheDocument();
  expect(screen.queryByTestId('resume-bar')).not.toBeInTheDocument();
});

test.each([['/analytics', 'progress page'], ['/friends', 'friends page']])(
  'resume bar on %s shows the draft name and live elapsed time',
  (path, page) => {
    startedAgo('d1', 23 * 60 * 1000 + 14 * 1000, { name: 'Chest Workout', isCustomName: true });
    renderAt(path);
    expect(screen.getByText(page)).toBeInTheDocument();
    const bar = screen.getByTestId('resume-bar');
    expect(bar).toHaveTextContent('Chest Workout');
    expect(bar).toHaveTextContent('23:14');
    expect(bar).toHaveTextContent('Resume');
    act(() => { jest.advanceTimersByTime(2000); });
    expect(bar).toHaveTextContent('23:16');
  }
);

test('shows the most recently updated draft and resumes into it', () => {
  saveDraft(
    { ...newDraft('older', new Date('2026-12-05T10:00:00Z')), name: 'Leg Day', isCustomName: true, exercises: [pe('a')] },
    new Date('2026-12-05T11:59:00Z')
  );
  saveDraft(
    { ...newDraft('newer', new Date('2026-12-05T11:00:00Z')), name: 'Arm Day', isCustomName: true, exercises: [pe('b')] },
    new Date('2026-12-05T11:30:00Z')
  );
  renderAt('/analytics');
  const bar = screen.getByRole('button', { name: 'Resume Leg Day' });
  fireEvent.click(bar);
  expect(screen.getByText('logger:older')).toBeInTheDocument();
});

test('bar disappears as soon as the draft is deleted', () => {
  startedAgo('d1', 60000);
  renderAt('/analytics');
  expect(screen.getByTestId('resume-bar')).toBeInTheDocument();
  act(() => { deleteDraft('d1'); });
  expect(screen.queryByTestId('resume-bar')).not.toBeInTheDocument();
});

test('a draft left for over a day shows its age instead of a huge clock', () => {
  startedAgo('d1', 2 * 24 * 60 * 60 * 1000 + 5000, { name: 'Old', isCustomName: true });
  renderAt('/analytics');
  expect(screen.getByTestId('resume-bar')).toHaveTextContent('2d');
});

test('bottom nav has Home, Progress and Friends tabs; Friends opens the friends page', () => {
  renderAt('/');
  const nav = screen.getByRole('navigation');
  const links = Array.from(nav.querySelectorAll('a')).map((a) => a.textContent);
  expect(links).toEqual(['Home', 'Progress', 'Friends']);
  fireEvent.click(screen.getByRole('link', { name: 'Friends' }));
  expect(screen.getByText('friends page')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Friends' })).toHaveAttribute('aria-current', 'page');
  expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
});

test.each(['/', '/analytics', '/friends'])('the round + in the tab row of %s starts a workout, also with one in progress', (path) => {
  startedAgo('d1', 60000);
  renderAt(path);
  const start = screen.getByRole('button', { name: 'Start workout' });
  expect(screen.getByRole('navigation')).toContainElement(start);
  expect(start).toHaveTextContent(/^$/); // an icon only: the name is for screen readers
  fireEvent.click(start);
  expect(screen.getByText('exercise selector')).toBeInTheDocument();
});

describe('Friends tab badge', () => {
  beforeEach(() => jest.useRealTimers());

  test('shows incoming requests + new Kudos, without marking seen off the tab', async () => {
    getSocialBadge.mockResolvedValue({ incoming_requests: 2, new_kudos: 3 });
    renderAt('/');
    expect(await screen.findByTestId('friends-badge')).toHaveTextContent('5');
    expect(screen.getByRole('link', { name: 'Friends, 5 new' })).toBeInTheDocument();
    expect(markSocialSeen).not.toHaveBeenCalled();
  });

  test('no badge when nothing is new', async () => {
    renderAt('/');
    await waitFor(() => expect(getSocialBadge).toHaveBeenCalled());
    expect(screen.queryByTestId('friends-badge')).not.toBeInTheDocument();
  });

  test('caps at 9+', async () => {
    getSocialBadge.mockResolvedValue({ incoming_requests: 4, new_kudos: 8 });
    renderAt('/');
    expect(await screen.findByTestId('friends-badge')).toHaveTextContent('9+');
  });

  test('opening the tab marks seen and clears the Kudos part; requests keep counting', async () => {
    getSocialBadge.mockResolvedValue({ incoming_requests: 1, new_kudos: 3 });
    renderAt('/');
    expect(await screen.findByTestId('friends-badge')).toHaveTextContent('4');
    getSocialBadge.mockResolvedValue({ incoming_requests: 1, new_kudos: 0 });
    fireEvent.click(screen.getByRole('link', { name: /Friends/ }));
    expect(screen.getByText('friends page')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('friends-badge')).toHaveTextContent('1'));
    expect(markSocialSeen).toHaveBeenCalledTimes(1);
    expect(markSocialSeen.mock.invocationCallOrder[0])
      .toBeLessThan(getSocialBadge.mock.invocationCallOrder.at(-1));
  });

  test('clears entirely on open when only Kudos were new', async () => {
    getSocialBadge.mockResolvedValueOnce({ incoming_requests: 0, new_kudos: 2 })
      .mockResolvedValue({ incoming_requests: 0, new_kudos: 0 });
    renderAt('/');
    expect(await screen.findByTestId('friends-badge')).toHaveTextContent('2');
    fireEvent.click(screen.getByRole('link', { name: /Friends/ }));
    await waitFor(() => expect(screen.queryByTestId('friends-badge')).not.toBeInTheDocument());
  });

  test('refreshes on app focus', async () => {
    renderAt('/');
    await waitFor(() => expect(getSocialBadge).toHaveBeenCalledTimes(1));
    getSocialBadge.mockResolvedValue({ incoming_requests: 1, new_kudos: 0 });
    act(() => { window.dispatchEvent(new Event('focus')); });
    expect(await screen.findByTestId('friends-badge')).toHaveTextContent('1');
  });

  test('a failed refresh keeps the last count', async () => {
    getSocialBadge.mockResolvedValueOnce({ incoming_requests: 1, new_kudos: 0 })
      .mockRejectedValue(new Error('offline'));
    renderAt('/');
    expect(await screen.findByTestId('friends-badge')).toHaveTextContent('1');
    act(() => { window.dispatchEvent(new Event('focus')); });
    await waitFor(() => expect(getSocialBadge).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId('friends-badge')).toHaveTextContent('1');
  });

  test('leaving the tab before seen lands waits for it, so cleared Kudos stay cleared', async () => {
    getSocialBadge.mockResolvedValue({ incoming_requests: 0, new_kudos: 3 });
    renderAt('/');
    expect(await screen.findByTestId('friends-badge')).toHaveTextContent('3');
    let landSeen;
    markSocialSeen.mockReturnValue(new Promise((resolve) => { landSeen = resolve; }));
    const calls = getSocialBadge.mock.calls.length;
    fireEvent.click(screen.getByRole('link', { name: /Friends/ }));
    fireEvent.click(screen.getByRole('link', { name: 'Home' }));
    await act(async () => {});
    expect(getSocialBadge.mock.calls.length).toBe(calls); // no read before the seen POST lands
    getSocialBadge.mockResolvedValue({ incoming_requests: 0, new_kudos: 0 });
    await act(async () => { landSeen(); });
    await waitFor(() => expect(getSocialBadge.mock.calls.length).toBeGreaterThan(calls));
    expect(screen.queryByTestId('friends-badge')).not.toBeInTheDocument();
  });

  test('a failed seen restores the Kudos count', async () => {
    getSocialBadge.mockResolvedValue({ incoming_requests: 0, new_kudos: 2 });
    renderAt('/');
    expect(await screen.findByTestId('friends-badge')).toHaveTextContent('2');
    markSocialSeen.mockRejectedValue(new Error('offline'));
    fireEvent.click(screen.getByRole('link', { name: /Friends/ }));
    await waitFor(() => expect(markSocialSeen).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByTestId('friends-badge')).toHaveTextContent('2'));
    expect(getSocialBadge).toHaveBeenCalledTimes(1);
  });
});
