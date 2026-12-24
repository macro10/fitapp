import { act, render, screen, fireEvent, within, waitFor } from '@testing-library/react';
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
const typeUsername = (v) => fireEvent.change(screen.getByLabelText('Add by username'), { target: { value: v } });
const loaded = () => waitFor(() => expect(screen.queryByLabelText('Loading friends')).not.toBeInTheDocument());
const submit = () => fireEvent.click(screen.getByRole('button', { name: /Send request/ }));

beforeEach(() => {
  jest.clearAllMocks();
  getFriends.mockResolvedValue(empty);
  getInviteLink.mockResolvedValue({ token: 'tok-old' });
});

test('without friends or requests only inviting and adding show', async () => {
  renderPage();
  await loaded();
  expect(screen.getByLabelText('Add by username')).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Requests' })).not.toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Sent' })).not.toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Friends' })).not.toBeInTheDocument();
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
  await loaded();
  getFriends.mockResolvedValue({ ...empty, outgoing: [{ id: 11, to: noah, created_at: 'x' }] });
  typeUsername('  noah ');
  submit();
  expect(await screen.findByRole('status')).toHaveTextContent('Request sent to Noah');
  expect(sendFriendRequest).toHaveBeenCalledWith('noah');
  expect(screen.getByLabelText('Add by username')).toHaveValue('');
  expect(await screen.findByRole('region', { name: 'Sent' })).toHaveTextContent('Noah');
});

test('send button is disabled for a blank username', async () => {
  renderPage();
  await loaded();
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
  await loaded();
  typeUsername(name);
  submit();
  expect(await screen.findByRole('alert')).toHaveTextContent(message);
  expect(screen.getByLabelText('Add by username')).toHaveValue(name);
  typeUsername(name + 'x');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('repeat and crossing requests get their own confirmations', async () => {
  renderPage();
  await loaded();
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

test('cancelling a confirmation gives the focus back; after an unfriend it stays on the page', async () => {
  getFriends.mockResolvedValue({ ...empty, friends: [noah] });
  unfriend.mockResolvedValue();
  renderPage();
  const button = await screen.findByRole('button', { name: 'Unfriend Noah' });
  button.focus();
  fireEvent.click(button);
  fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(button).toHaveFocus());
  fireEvent.click(button);
  getFriends.mockResolvedValue(empty);
  fireEvent.click(await screen.findByRole('button', { name: 'Unfriend' }));
  await waitFor(() => expect(button).not.toBeInTheDocument());
  await waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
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
  await loaded();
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

test('inviting comes first, Sent last', async () => {
  getFriends.mockResolvedValue({
    friends: [alex], incoming: [{ id: 10, from: noah, created_at: 'x' }], outgoing: [{ id: 11, to: sam, created_at: 'x' }],
  });
  renderPage();
  await screen.findByRole('region', { name: 'Requests' });
  const inOrder = [
    section('Invite a friend'), screen.getByLabelText('Add by username'), section('Requests'), section('Friends'), section('Sent'),
  ];
  inOrder.slice(1).forEach((el, i) =>
    expect(inOrder[i].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy());
});

describe('invite link', () => {
  const URL_OLD = 'http://localhost/invite/tok-old';
  const named = (name) => Object.assign(new Error(name), { name });
  const ready = async () => {
    renderPage();
    const share = screen.getByRole('button', { name: 'Share invite link' });
    await waitFor(() => expect(share).toBeEnabled());
    return share;
  };
  let writeText;
  beforeEach(() => {
    writeText = jest.fn().mockResolvedValue();
    Object.assign(navigator, { clipboard: { writeText } });
  });
  afterEach(() => { delete navigator.share; });

  test('the button is there but off until the link is loaded', async () => {
    getInviteLink.mockReturnValue(new Promise(() => {}));
    renderPage();
    expect(screen.getByRole('button', { name: 'Share invite link' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeDisabled();
    await act(async () => {});
  });

  test('opens the share sheet right in the tap, and says nothing itself', async () => {
    navigator.share = jest.fn().mockResolvedValue();
    fireEvent.click(await ready());
    expect(navigator.share).toHaveBeenCalledWith({ text: expect.any(String), url: URL_OLD });
    await act(async () => {});
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.queryByText('Link copied')).not.toBeInTheDocument();
  });

  test('a second tap while the sheet is open does nothing', async () => {
    navigator.share = jest.fn(() => new Promise(() => {}));
    const share = await ready();
    fireEvent.click(share);
    fireEvent.click(share);
    expect(navigator.share).toHaveBeenCalledTimes(1);
  });

  test('closing the share sheet says nothing', async () => {
    navigator.share = jest.fn().mockRejectedValue(named('AbortError'));
    fireEvent.click(await ready());
    await act(async () => {});
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.queryByText(/cop/i, { selector: '[role=status] *' })).not.toBeInTheDocument();
  });

  test.each([
    ['without a share sheet', undefined],
    ['when sharing fails', () => Promise.reject(named('NotAllowedError'))],
  ])('%s the link is copied', async (_name, shareFn) => {
    if (shareFn) navigator.share = shareFn;
    fireEvent.click(await ready());
    expect(await screen.findByText('Link copied')).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(URL_OLD);
  });

  test('"Copy link" copies also where there is a share sheet', async () => {
    navigator.share = jest.fn();
    await ready();
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(await screen.findByText('Link copied')).toBeInTheDocument();
    expect(navigator.share).not.toHaveBeenCalled();
  });

  test('when copying fails too, the link shows to copy by hand', async () => {
    writeText.mockRejectedValue(new Error('denied'));
    await ready();
    expect(screen.queryByLabelText('Your invite link')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(await screen.findByLabelText('Your invite link')).toHaveValue(URL_OLD);
  });

  test('reset asks first, then the new link is shared', async () => {
    resetInviteLink.mockResolvedValue({ token: 'tok-new' });
    const share = await ready();
    // the card itself no longer explains or resets: both sit behind its "About invite links" row
    expect(screen.queryByText(/becomes your friend/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reset link' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'About invite links' }));
    const about = await screen.findByRole('dialog', { name: 'About invite links' });
    expect(about).toHaveTextContent('Anyone who opens your link becomes your friend.');
    fireEvent.click(within(about).getByRole('button', { name: 'Reset link' }));
    expect(resetInviteLink).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(/old link stops working/);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reset link' }));
    // said in the sheet, which is still open over the card
    // the status line is always there (a live region), so wait for its text
    await waitFor(() => expect(within(about).getByRole('status')).toHaveTextContent('New link ready. The old one no longer works.'));
    expect(resetInviteLink).toHaveBeenCalledTimes(1);
    fireEvent.click(share);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('http://localhost/invite/tok-new'));
  });

  test('load failure offers Retry', async () => {
    getInviteLink.mockRejectedValueOnce(new Error('offline'));
    renderPage();
    const card = section('Invite a friend');
    fireEvent.click(await within(card).findByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Share invite link' })).toBeEnabled());
  });

  test('load failure: the explanation stays reachable, Reset link waits for a link', async () => {
    getInviteLink.mockRejectedValueOnce(new Error('offline'));
    renderPage();
    await within(section('Invite a friend')).findByRole('button', { name: 'Retry' });
    fireEvent.click(screen.getByRole('button', { name: 'About invite links' }));
    const about = await screen.findByRole('dialog', { name: 'About invite links' });
    expect(about).toHaveTextContent('Anyone who opens your link becomes your friend.');
    expect(within(about).getByRole('button', { name: 'Reset link' })).toBeDisabled();
  });
});

test('friends\' names open their pages; requests, not yet friends, open nothing', async () => {
  getFriends.mockResolvedValue({
    friends: [alex],
    incoming: [{ id: 10, from: noah, created_at: '2026-12-08T10:00:00Z' }],
    outgoing: [{ id: 11, to: sam, created_at: '2026-12-08T09:00:00Z' }],
  });
  renderPage();
  expect(await screen.findByRole('link', { name: 'alex_b' })).toHaveAttribute('href', '/friends/people/4');
  expect(within(section('Requests')).queryByRole('link')).not.toBeInTheDocument();
  expect(within(section('Sent')).queryByRole('link')).not.toBeInTheDocument();
});
