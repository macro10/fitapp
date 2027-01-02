import { act, renderHook, waitFor } from '@testing-library/react';
import { getStories } from '../../api';
import { FEED_KEY } from '../../utils/keptFriends';
import { clearKept, dropKept } from '../../utils/keptPages';
import { useStories } from '../useStories';

jest.mock('../../api', () => ({ getStories: jest.fn() }));
let mockUser;
jest.mock('../../contexts/AuthContext', () => ({ useUsername: () => mockUser }));

const person = (id, latest_id, is_self = false) => ({ user: { id, username: `u${id}` }, is_self, latest_id, latest_day: null, items: [] });
const ids = (result) => result.current.people.map((p) => p.user.id);
const unseen = (result) => result.current.people.filter((p) => p.unseen).map((p) => p.user.id);
const open = async () => {
  const hook = renderHook(() => useStories());
  await waitFor(() => expect(hook.result.current.status).toBe('ready'));
  await act(async () => {});
  return hook;
};

beforeEach(() => {
  jest.resetAllMocks();
  localStorage.clear();
  clearKept();
  mockUser = 'lifter';
  getStories.mockResolvedValue([person(1, null, true), person(2, 20), person(3, 30), person(4, null)]);
});
afterEach(() => jest.restoreAllMocks());

test('seen: the ring changes, the order only on the next visit; something newer is new again', async () => {
  const { result, unmount } = await open();
  expect(unseen(result)).toEqual([2, 3]);
  act(() => result.current.markSeen(2, 20));
  expect(unseen(result)).toEqual([3]);
  expect(ids(result)).toEqual([1, 2, 3, 4]);
  unmount();
  const next = await open();
  expect(ids(next.result)).toEqual([1, 3, 2, 4]);
  next.unmount();
  getStories.mockResolvedValue([person(1, null, true), person(2, 21), person(3, 30), person(4, null)]);
  const last = await open();
  await waitFor(() => expect(unseen(last.result)).toEqual([2, 3]));
});

test('an older workout left after a delete is not new, and seeing an older one does not undo a newer', async () => {
  localStorage.setItem('storiesSeen:lifter', JSON.stringify({ 2: 25 }));
  const { result } = await open();
  expect(unseen(result)).toEqual([3]);
  act(() => result.current.markSeen(2, 20));
  expect(JSON.parse(localStorage.getItem('storiesSeen:lifter'))).toEqual({ 2: 25 });
});

test('kept per user on the device, without people no longer listed', async () => {
  localStorage.setItem('storiesSeen:lifter', JSON.stringify({ 9: 5, 4: 3 }));
  const { result, unmount } = await open();
  act(() => { result.current.markSeen(2, 20); result.current.markSeen(3, 30); });
  expect(JSON.parse(localStorage.getItem('storiesSeen:lifter'))).toEqual({ 2: 20, 3: 30, 4: 3 });
  unmount();
  mockUser = 'other';
  expect(unseen((await open()).result)).toEqual([2, 3]);
});

test.each(['not json', 'null', '[]', '7'])('a broken stored value (%s) counts as nothing seen', async (stored) => {
  localStorage.setItem('storiesSeen:lifter', stored);
  expect(unseen((await open()).result)).toEqual([2, 3]);
});

test('without storage it still works for this visit', async () => {
  jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
  jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
  const { result } = await open();
  act(() => result.current.markSeen(2, 20));
  expect(unseen(result)).toEqual([3]);
});

test('refreshed with the Feed; who is there keeps their place, new people come last', async () => {
  const { result } = await open();
  getStories.mockResolvedValue([person(1, null, true), person(5, 50), person(4, 40), person(3, 30)]);
  await act(async () => dropKept(FEED_KEY));
  await waitFor(() => expect(ids(result)).toEqual([1, 3, 4, 5]));
  expect(unseen(result)).toEqual([3, 4, 5]);
  expect(getStories).toHaveBeenCalledTimes(2);
});

describe('kept data first, then the answer of this visit', () => {
  const late = () => {
    let resolve;
    getStories.mockReturnValueOnce(new Promise((r) => { resolve = r; }));
    return (people) => act(async () => resolve(people));
  };
  const answer = [person(1, null, true), person(2, 20), person(3, 30), person(4, 40)];
  const visit = (viewing = false) => renderHook((props) => useStories(props), { initialProps: { viewing } });
  beforeEach(async () => {
    localStorage.setItem('storiesSeen:lifter', JSON.stringify({ 2: 20, 3: 30 }));
    (await open()).unmount();
  });

  test('a story since comes first, once; later answers move nobody', async () => {
    const settle = late();
    const { result } = visit();
    expect(ids(result)).toEqual([1, 2, 3, 4]);
    await settle(answer);
    expect(ids(result)).toEqual([1, 4, 2, 3]);
    getStories.mockResolvedValue([person(1, null, true), person(2, 20), person(3, 31), person(4, 40)]);
    await act(async () => dropKept(FEED_KEY));
    await waitFor(() => expect(unseen(result)).toEqual([4, 3]));
    expect(ids(result)).toEqual([1, 4, 2, 3]);
  });

  test('not while the row is held: after it', async () => {
    const settle = late();
    const { result } = visit();
    act(() => result.current.hold(true));
    await settle(answer);
    expect(ids(result)).toEqual([1, 2, 3, 4]);
    expect(unseen(result)).toEqual([4]);
    act(() => result.current.hold(false));
    expect(ids(result)).toEqual([1, 4, 2, 3]);
  });

  test('not while a story is open; what was seen in it moves nobody', async () => {
    const settle = late();
    const { result, rerender } = visit(true);
    await settle(answer);
    expect(ids(result)).toEqual([1, 2, 3, 4]);
    act(() => result.current.markSeen(4, 40));
    rerender({ viewing: false });
    expect(ids(result)).toEqual([1, 4, 2, 3]);
  });
});
