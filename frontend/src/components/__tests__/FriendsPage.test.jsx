import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import FriendsPage from '../friends/FriendsPage';
import { Toaster } from '../ui/toaster';
import {
  getFriends, sendFriendRequest, acceptFriendRequest, declineFriendRequest, cancelFriendRequest, unfriend,
  getInviteLink, resetInviteLink,
} from '../../api';

jest.mock('../../api', () => ({
  getFriends: jest.fn(),
  getCrew: jest.fn(),
  sendFriendRequest: jest.fn(),
  acceptFriendRequest: jest.fn(),
  declineFriendRequest: jest.fn(),
  cancelFriendRequest: jest.fn(),
  unfriend: jest.fn(),
  getInviteLink: jest.fn(),
  resetInviteLink: jest.fn(),
}));

const noah = { id: 2, username: 'Noah' };
const sam = { id: 3, username: 'sam' };
const alex = { id: 4, username: 'alex_b' };
const empty = { friends: [], incoming: [], outgoing: [] };
const apiError = (status, message) =>
  Object.assign(new Error(message), { response: { status, data: { error: { message } } } });

const renderPage = () =>
  render(
    <MemoryRouter>
      <FriendsPage />
      <Toaster />
    </MemoryRouter>
  );

const section = (name) => screen.getByRole('region', { name });
const typeUsername = (v) => fireEvent.change(screen.getByLabelText('Add a friend'), { target: { value: v } });
const submit = () => fireEvent.click(screen.getByRole('button', { name: /Send request/ }));

beforeEach(() => {
  jest.clearAllMocks();
  getFriends.mockResolvedValue(empty);
  getInviteLink.mockResolvedValue({ token: 'tok-old' });
});

test('empty state shows the add form and a no-friends hint', async () => {
  renderPage();
  expect(await screen.findByText(/No friends yet/)).toBeInTheDocument();
  expect(screen.getByLabelText('Add a friend')).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Requests' })).not.toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Sent' })).not.toBeInTheDocument();
});

test('lists incoming, sent and friends with initials avatars', async () => {
  getFriends.mockResolvedValue({
    friends: [alex],
    incoming: [{ id: 10, from: noah, created_at: '2026-12-08T10:00:00Z' }],
    outgoing: [{ id: 11, to: sam, created_at: '2026-12-08T09:00:00Z' }],
  });
  renderPage();
  const incoming = await screen.findByRole('region', { name: 'Requests' });
  expect(within(incoming).getByText('Noah')).toBeInTheDocument();
  expect(within(incoming).getByText('NO')).toBeInTheDocument();
  expect(within(section('Sent')).getByText('sam')).toBeInTheDocument();
  expect(within(section('Sent')).getByText('Pending')).toBeInTheDocument();
  expect(within(section('Friends')).getByText('alex_b')).toBeInTheDocument();
  expect(within(section('Friends')).getByText('AB')).toBeInTheDocument();
});

test('sending a request trims the username, confirms and refreshes the list', async () => {
  sendFriendRequest.mockResolvedValue({ status: 'requested', request: { id: 11, to: noah, created_at: 'x' } });
  renderPage();
  await screen.findByText(/No friends yet/);
  getFriends.mockResolvedValue({ ...empty, outgoing: [{ id: 11, to: noah, created_at: 'x' }] });
  typeUsername('  noah ');
  submit();
  expect(await screen.findByRole('status')).toHaveTextContent('Request sent to Noah');
  expect(sendFriendRequest).toHaveBeenCalledWith('noah');
  expect(screen.getByLabelText('Add a friend')).toHaveValue('');
  expect(await screen.findByRole('region', { name: 'Sent' })).toHaveTextContent('Noah');
});

test('send button is disabled for a blank username', async () => {
  renderPage();
  await screen.findByText(/No friends yet/);
  expect(screen.getByRole('button', { name: /Send request/ })).toBeDisabled();
  typeUsername('   ');
  expect(screen.getByRole('button', { name: /Send request/ })).toBeDisabled();
});

test.each([
  ['nobody', apiError(404, 'No user with that username'), 'No user with that username'],
  ['me', apiError(400, "That's you"), "That's you"],
  ['noah', apiError(400, "You're already friends with Noah"), "You're already friends with Noah"],
  ['noah', new Error('Network Error'), "Couldn't send the request. Try again."],
])('send error for %s is shown inline and the input is kept', async (name, err, message) => {
  sendFriendRequest.mockRejectedValue(err);
  renderPage();
  await screen.findByText(/No friends yet/);
  typeUsername(name);
  submit();
  expect(await screen.findByRole('alert')).toHaveTextContent(message);
  expect(screen.getByLabelText('Add a friend')).toHaveValue(name);
  typeUsername(name + 'x');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('repeat and crossing requests get their own confirmations', async () => {
  renderPage();
  await screen.findByText(/No friends yet/);
  sendFriendRequest.mockResolvedValueOnce({ status: 'pending', request: { id: 11, to: noah, created_at: 'x' } });
  typeUsername('noah');
  submit();
  expect(await screen.findByRole('status')).toHaveTextContent('You already sent Noah a request');
  sendFriendRequest.mockResolvedValueOnce({ status: 'friends', user: sam });
  typeUsername('sam');
  submit();
  expect(await screen.findByRole('status')).toHaveTextContent('You and sam are now friends');
});

test('accept moves the request into friends', async () => {
  getFriends.mockResolvedValue({ ...empty, incoming: [{ id: 10, from: noah, created_at: 'x' }] });
  acceptFriendRequest.mockResolvedValue({ status: 'friends', user: noah });
  renderPage();
  const incoming = await screen.findByRole('region', { name: 'Requests' });
  getFriends.mockResolvedValue({ ...empty, friends: [noah] });
  fireEvent.click(within(incoming).getByRole('button', { name: 'Accept Noah' }));
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Requests' })).not.toBeInTheDocument());
  expect(acceptFriendRequest).toHaveBeenCalledWith(10);
  expect(within(section('Friends')).getByText('Noah')).toBeInTheDocument();
});

test('decline removes the request', async () => {
  getFriends.mockResolvedValue({ ...empty, incoming: [{ id: 10, from: noah, created_at: 'x' }] });
  declineFriendRequest.mockResolvedValue();
  renderPage();
  const incoming = await screen.findByRole('region', { name: 'Requests' });
  getFriends.mockResolvedValue(empty);
  fireEvent.click(within(incoming).getByRole('button', { name: 'Decline Noah' }));
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Requests' })).not.toBeInTheDocument());
  expect(declineFriendRequest).toHaveBeenCalledWith(10);
  expect(screen.getByText(/No friends yet/)).toBeInTheDocument();
});

test('cancel removes a sent request', async () => {
  getFriends.mockResolvedValue({ ...empty, outgoing: [{ id: 11, to: sam, created_at: 'x' }] });
  cancelFriendRequest.mockResolvedValue();
  renderPage();
  const sent = await screen.findByRole('region', { name: 'Sent' });
  getFriends.mockResolvedValue(empty);
  fireEvent.click(within(sent).getByRole('button', { name: 'Cancel request to sam' }));
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Sent' })).not.toBeInTheDocument());
  expect(cancelFriendRequest).toHaveBeenCalledWith(11);
});

test('unfriend asks to confirm, then removes the friend', async () => {
  getFriends.mockResolvedValue({ ...empty, friends: [noah, sam] });
  unfriend.mockResolvedValue();
  renderPage();
  const friends = await screen.findByRole('region', { name: 'Friends' });
  fireEvent.click(within(friends).getByRole('button', { name: 'Unfriend Noah' }));
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog).toHaveTextContent('Unfriend Noah?');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  expect(unfriend).not.toHaveBeenCalled();

  fireEvent.click(within(friends).getByRole('button', { name: 'Unfriend Noah' }));
  getFriends.mockResolvedValue({ ...empty, friends: [sam] });
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Unfriend' }));
  await waitFor(() => expect(within(section('Friends')).queryByText('Noah')).not.toBeInTheDocument());
  expect(unfriend).toHaveBeenCalledWith(2);
  expect(within(section('Friends')).getByText('sam')).toBeInTheDocument();
});

test('a failed action shows a toast and keeps the list', async () => {
  getFriends.mockResolvedValue({ ...empty, incoming: [{ id: 10, from: noah, created_at: 'x' }] });
  acceptFriendRequest.mockRejectedValue(new Error('boom'));
  renderPage();
  const incoming = await screen.findByRole('region', { name: 'Requests' });
  fireEvent.click(within(incoming).getByRole('button', { name: 'Accept Noah' }));
  expect(await screen.findByText("Couldn't accept the request")).toBeInTheDocument();
  expect(section('Requests')).toHaveTextContent('Noah');
});

test('load error offers Retry', async () => {
  getFriends.mockRejectedValueOnce(new Error('down'));
  renderPage();
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
  expect(await screen.findByText(/No friends yet/)).toBeInTheDocument();
});

test('a failed refresh after an action says so', async () => {
  getFriends.mockResolvedValue({ ...empty, outgoing: [{ id: 11, to: sam, created_at: 'x' }] });
  cancelFriendRequest.mockResolvedValue();
  renderPage();
  const sent = await screen.findByRole('region', { name: 'Sent' });
  getFriends.mockRejectedValue(new Error('down'));
  fireEvent.click(within(sent).getByRole('button', { name: 'Cancel request to sam' }));
  expect(await screen.findByText("Couldn't refresh your friends")).toBeInTheDocument();
});

test('the send message clears once a row action changes the list', async () => {
  getFriends.mockResolvedValue({ ...empty, outgoing: [{ id: 11, to: noah, created_at: 'x' }] });
  sendFriendRequest.mockResolvedValue({ status: 'pending', request: { id: 11, to: noah, created_at: 'x' } });
  cancelFriendRequest.mockResolvedValue();
  renderPage();
  const sent = await screen.findByRole('region', { name: 'Sent' });
  typeUsername('noah');
  submit();
  expect(await screen.findByText('You already sent Noah a request')).toBeInTheDocument();
  getFriends.mockResolvedValue(empty);
  fireEvent.click(within(sent).getByRole('button', { name: 'Cancel request to Noah' }));
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Sent' })).not.toBeInTheDocument());
  expect(screen.queryByText('You already sent Noah a request')).not.toBeInTheDocument();
});

test('manage screen back button returns to the Feed when opened directly', async () => {
  const { Routes, Route } = jest.requireActual('react-router-dom');
  getFriends.mockResolvedValue(empty);
  render(
    <MemoryRouter initialEntries={['/friends/manage']}>
      <Routes>
        <Route path="/friends" element={<div>feed page</div>} />
        <Route path="/friends/manage" element={<FriendsPage />} />
      </Routes>
    </MemoryRouter>
  );
  expect(await screen.findByRole('heading', { name: 'Manage friends' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('feed page')).toBeInTheDocument();
});

describe('invite link', () => {
  const link = (t) => `${window.location.origin}/invite/${t}`;

  test('shows the link and copies it', async () => {
    const writeText = jest.fn().mockResolvedValue();
    Object.assign(navigator, { clipboard: { writeText } });
    renderPage();
    const box = await screen.findByLabelText('Your invite link');
    expect(box).toHaveValue(link('tok-old'));
    fireEvent.click(screen.getByRole('button', { name: /Copy link/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(link('tok-old')));
    expect(await screen.findByText('Invite link copied')).toBeInTheDocument();
  });

  test('copy failure tells the user to copy by hand', async () => {
    Object.assign(navigator, { clipboard: { writeText: jest.fn().mockRejectedValue(new Error('denied')) } });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /Copy link/ }));
    expect(await screen.findByText(/Couldn't copy/)).toBeInTheDocument();
  });

  test('reset asks first, then shows the new link', async () => {
    resetInviteLink.mockResolvedValue({ token: 'tok-new' });
    renderPage();
    await screen.findByLabelText('Your invite link');
    fireEvent.click(screen.getByRole('button', { name: /Reset link/ }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/old link stops working/)).toBeInTheDocument();
    expect(resetInviteLink).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reset link' }));
    await waitFor(() => expect(screen.getByLabelText('Your invite link')).toHaveValue(link('tok-new')));
    expect(resetInviteLink).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('New invite link ready')).toBeInTheDocument();
  });

  test('load failure offers retry', async () => {
    getInviteLink.mockRejectedValueOnce(new Error('down'));
    renderPage();
    const region = await screen.findByRole('region', { name: 'Invite link' });
    fireEvent.click(await within(region).findByRole('button', { name: 'Retry' }));
    expect(await screen.findByLabelText('Your invite link')).toHaveValue(link('tok-old'));
  });
});
