import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import * as api from '../../api';
import { NavigationProvider } from '../../contexts/NavigationContext';
import { ACTIVITY_KEY } from '../../utils/keptFriends';
import { clearKept, getKept, setKept } from '../../utils/keptPages';
import FriendsPage from '../friends/FriendsPage';

jest.mock('../../hooks/use-toast', () => ({ useToast: () => ({ toast: jest.fn() }) }));
jest.mock('../../api', () => ({
  getFriends: jest.fn(), sendFriendRequest: jest.fn(), acceptFriendRequest: jest.fn(), declineFriendRequest: jest.fn(),
  cancelFriendRequest: jest.fn(), unfriend: jest.fn(), resetInviteLink: jest.fn(), getInviteLink: jest.fn(), getCrew: jest.fn(),
}));

const SAM = { id: 7, username: 'Sam' };
const request = { id: 4, from: SAM, created_at: '2026-12-30T10:00:00Z' };
const other = { id: 5, from: { id: 8, username: 'Lee' }, created_at: '2026-12-30T10:00:00Z' };

beforeEach(() => {
  clearKept();
  setKept(ACTIVITY_KEY, { requests: [request, other], invitations: [], items: [], unseen: 0 });
  api.getFriends.mockResolvedValue({ friends: [], incoming: [request, other], outgoing: [] });
  api.getInviteLink.mockReturnValue(new Promise(() => {}));
  api.getCrew.mockResolvedValue({ crew: null, invitations: [] });
  render(<MemoryRouter><NavigationProvider><FriendsPage /></NavigationProvider></MemoryRouter>);
});

const left = () => getKept(ACTIVITY_KEY).requests.map((r) => r.id);

test.each([['Accept', 'acceptFriendRequest'], ['Decline', 'declineFriendRequest']])(
  '%s here: the request leaves the kept Activity', async (word, send) => {
    api[send].mockResolvedValue(undefined);
    fireEvent.click(await screen.findByRole('button', { name: `${word} Sam` }));
    await waitFor(() => expect(left()).toEqual([5]));
  }
);

test('one that is no longer open leaves too; after another failure it stays', async () => {
  api.acceptFriendRequest.mockRejectedValueOnce(new Error('offline'));
  const accept = await screen.findByRole('button', { name: 'Accept Sam' });
  fireEvent.click(accept);
  await waitFor(() => expect(api.getFriends).toHaveBeenCalledTimes(2));
  expect(left()).toEqual([4, 5]);
  await waitFor(() => expect(accept).toBeEnabled());
  api.acceptFriendRequest.mockRejectedValueOnce({ response: { status: 404 } });
  fireEvent.click(accept);
  await waitFor(() => expect(left()).toEqual([5]));
});

test('asking somebody who already asked answers their request', async () => {
  api.sendFriendRequest.mockResolvedValue({ status: 'friends', user: SAM });
  fireEvent.change(screen.getByLabelText('Add by username'), { target: { value: 'Sam' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
  await waitFor(() => expect(left()).toEqual([5]));
});
