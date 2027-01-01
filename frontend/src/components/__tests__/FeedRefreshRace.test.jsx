// Answers that arrive at an awkward moment on the kept Feed.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import FeedPage from '../friends/FeedPage';
import { getFeed, setReaction } from '../../api';
import { clearKept, getKept, setKept } from '../../utils/keptPages';
jest.mock('../../api', () => ({ getCrew: () => Promise.resolve({ crew: null, invitations: [], suggest_start: false }), getFeed: jest.fn(), setReaction: jest.fn() }));
const later = () => { let done; const p = new Promise((r) => { done = r; }); return [p, done]; };
const headline = { exercise_id: 1, exercise_name: 'Squat', kind: 'heaviest', value: 225, unit: 'lb', gain: 10, set: null, more_records: 0 }; // a full post, so with a reaction button
const item = (id, more) => ({ workout_id: id, user: { id: 2, username: 'bob' }, date: '2026-12-10', name: `W${id}`, exercise_count: 1, total_sets: 1, total_volume: 1, cardio_duration_sec: 0, prs: [], headline, kudos_count: 0, kudoed_by_me: false, is_own: false, ...more });
const page = (...results) => ({ results, next: null, has_friends: true });
const kudosButton = () => screen.getByRole('button', { name: "React to bob's W1" });
const feedOf = (...items) => ({ items, next: null, hasFriends: true, pages: 1 });

test('a feed refresh under way survives a Kudos tap', async () => {
  setKept('feed', feedOf(item(1)));
  const [answer, arrive] = later();
  getFeed.mockReturnValue(answer);
  setReaction.mockResolvedValue({ kudos_count: 1, kudoed_by_me: true, kudos: [] });
  render(<MemoryRouter><FeedPage /></MemoryRouter>);
  await act(async () => { fireEvent.click(kudosButton()); });
  getFeed.mockResolvedValue(page(item(2), item(1, { kudos_count: 1, kudoed_by_me: true })));
  await act(async () => { arrive(page(item(2), item(1, { kudos_count: 1, kudoed_by_me: true }))); });
  expect(screen.getByText('W2')).toBeInTheDocument();
});

test('a late Kudos answer of the previous user stays out of the next user feed', async () => {
  setKept('feed', feedOf(item(1)));
  const [answer, arrive] = later();
  getFeed.mockReturnValue(new Promise(() => {}));
  setReaction.mockReturnValue(answer);
  const view = render(<MemoryRouter><FeedPage /></MemoryRouter>);
  await act(async () => { fireEvent.click(kudosButton()); });
  expect(setReaction).toHaveBeenCalled();
  view.unmount(); clearKept(); clearKept(); // logout, login
  setKept('feed', feedOf(item(1)));
  await act(async () => { arrive({ kudos_count: 1, kudoed_by_me: true, kudos: [] }); });
  expect(getKept('feed').items[0].kudoed_by_me).toBe(false);
});
