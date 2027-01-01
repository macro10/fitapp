import { act, renderHook, waitFor } from '@testing-library/react';
import { markNewsSeen, useSocialBadge } from '../useSocialBadge';
import { CREW_KEY } from '../../utils/crew';
import { clearKept, setKept } from '../../utils/keptPages';
import { getSocialBadge, markSocialSeen } from '../../api';

jest.mock('../../api', () => ({ getSocialBadge: jest.fn(), markSocialSeen: jest.fn() }));

beforeEach(() => {
  clearKept();
  markSocialSeen.mockResolvedValue(undefined);
  getSocialBadge.mockResolvedValue({ incoming_requests: 1, new_kudos: 2, crew_invitations: 1 });
});

test('counts crew invitations', async () => {
  const { result } = renderHook(() => useSocialBadge('/'));
  await waitFor(() => expect(result.current).toBe(4));
});

test('an answered crew invitation stops counting without leaving the tab', async () => {
  getSocialBadge.mockResolvedValue({ incoming_requests: 0, new_kudos: 0, crew_invitations: 1 });
  const { result } = renderHook(() => useSocialBadge('/friends'));
  await waitFor(() => expect(result.current).toBe(1));
  act(() => setKept(CREW_KEY, { invitations: [{}] }));
  await act(async () => {});
  expect(getSocialBadge).toHaveBeenCalledTimes(1); // the first load alone asks nothing new

  getSocialBadge.mockResolvedValue({ incoming_requests: 0, new_kudos: 0, crew_invitations: 0 });
  act(() => setKept(CREW_KEY, { invitations: [] }));
  await waitFor(() => expect(result.current).toBe(0));
});

test('opening the Friends tab clears nothing', async () => {
  getSocialBadge.mockResolvedValue({ incoming_requests: 1, new_kudos: 2, new_comments: 3 });
  const { result, rerender } = renderHook(({ path }) => useSocialBadge(path), { initialProps: { path: '/' } });
  await waitFor(() => expect(result.current).toBe(6));
  rerender({ path: '/friends' });
  await waitFor(() => expect(getSocialBadge).toHaveBeenCalledTimes(2));
  expect(result.current).toBe(6);
  expect(markSocialSeen).not.toHaveBeenCalled();
});

test('a count asked for before the news was seen does not bring it back', async () => {
  let old;
  getSocialBadge.mockReturnValueOnce(new Promise((resolve) => { old = resolve; }));
  const { result } = renderHook(() => useSocialBadge('/friends'));
  getSocialBadge.mockResolvedValue({ incoming_requests: 1, new_kudos: 0 });
  await act(async () => { await markNewsSeen(); });
  await act(async () => old({ incoming_requests: 1, new_kudos: 2 }));
  await waitFor(() => expect(result.current).toBe(1));
  expect(getSocialBadge).toHaveBeenCalledTimes(2);
});

test('a failed refresh keeps the last count', async () => {
  const { result, rerender } = renderHook(({ path }) => useSocialBadge(path), { initialProps: { path: '/' } });
  await waitFor(() => expect(result.current).toBe(4));
  getSocialBadge.mockRejectedValue(new Error('offline'));
  rerender({ path: '/friends' });
  await act(async () => {});
  expect(result.current).toBe(4);
});
