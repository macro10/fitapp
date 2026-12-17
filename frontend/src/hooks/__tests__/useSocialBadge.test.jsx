import { act, renderHook, waitFor } from '@testing-library/react';
import { useSocialBadge } from '../useSocialBadge';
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
