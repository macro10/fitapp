import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import InviteRedeemPage from '../friends/InviteRedeemPage';
import AuthPage from '../AuthPage';
import { redeemInviteLink } from '../../api';
import { useAuth } from '../../contexts/AuthContext';
import { pendingInvite, keepPendingInvite } from '../../utils/inviteLink';

import { NavigationProvider } from '../../contexts/NavigationContext';
jest.mock('../../api', () => ({ redeemInviteLink: jest.fn() }));
jest.mock('../../contexts/AuthContext', () => ({ useAuth: jest.fn() }));

const noah = { id: 2, username: 'noah' };
let auth;

const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}><NavigationProvider seed={false}>
      <Routes>
        <Route path="/invite/:token" element={<InviteRedeemPage />} />
        <Route path="/auth" element={<AuthPage />} />
        <Route path="/friends" element={<div>friends page</div>} />
        <Route path="/" element={<div>home page</div>} />
      </Routes>
    </NavigationProvider></MemoryRouter>
  );

beforeEach(() => {
  jest.clearAllMocks();
  sessionStorage.clear();
  auth = { isAuthenticated: true, login: jest.fn(), register: jest.fn() };
  useAuth.mockImplementation(() => auth);
});

test.each([
  ['friends', noah, 'You and noah are now friends'],
  ['already_friends', noah, "You're already friends with noah"],
  ['own_link', { id: 1, username: 'me' }, 'This is your own invite link'],
  ['invalid', null, 'This invite link is no longer valid'],
])('redeem %s shows a friendly message', async (status, user, text) => {
  redeemInviteLink.mockResolvedValue({ status, user });
  renderAt('/invite/abc');
  expect(await screen.findByText(text)).toBeInTheDocument();
  expect(redeemInviteLink).toHaveBeenCalledTimes(1);
  expect(redeemInviteLink).toHaveBeenCalledWith('abc');
  expect(sessionStorage.getItem('pendingInviteToken')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Go to Friends' }));
  expect(screen.getByText('friends page')).toBeInTheDocument();
});

test('network failure keeps the token and offers retry', async () => {
  redeemInviteLink.mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce({ status: 'friends', user: noah });
  renderAt('/invite/abc');
  expect(await screen.findByText("Couldn't open the invite")).toBeInTheDocument();
  expect(pendingInvite()).toBe('abc');
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('You and noah are now friends')).toBeInTheDocument();
});

test.each([
  ['login', 'Sign in', () => {}],
  ['register', 'Create account', () => fireEvent.click(screen.getByRole('tab', { name: 'Register' }))],
])('logged out: token survives %s and is redeemed after', async (kind, button, switchTab) => {
  auth = { ...auth, isAuthenticated: false };
  auth.login.mockImplementation(async () => { auth = { ...auth, isAuthenticated: true }; });
  auth.register.mockImplementation(async () => { auth = { ...auth, isAuthenticated: true }; });
  redeemInviteLink.mockResolvedValue({ status: 'friends', user: noah });
  renderAt('/invite/abc');

  expect(await screen.findByText(/accept your friend's invite/)).toBeInTheDocument();
  expect(redeemInviteLink).not.toHaveBeenCalled();
  expect(pendingInvite()).toBe('abc');

  switchTab();
  fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'sam' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password1' } });
  if (kind === 'register') {
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'password1' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Female' }));
  }
  fireEvent.click(screen.getByRole('button', { name: button }));

  expect(await screen.findByText('You and noah are now friends')).toBeInTheDocument();
  expect(redeemInviteLink).toHaveBeenCalledWith('abc');
  expect(sessionStorage.getItem('pendingInviteToken')).toBeNull();
});

test('login without a pending invite still goes home', async () => {
  auth = { ...auth, isAuthenticated: false, login: jest.fn().mockResolvedValue() };
  renderAt('/auth');
  expect(screen.queryByText(/accept your friend's invite/)).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'sam' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  await waitFor(() => expect(screen.getByText('home page')).toBeInTheDocument());
});

test('giving up after a failed redeem drops the token', async () => {
  redeemInviteLink.mockRejectedValue(new Error('down'));
  renderAt('/invite/abc');
  fireEvent.click(await screen.findByRole('button', { name: 'Go to Friends' }));
  expect(pendingInvite()).toBeNull();
});

test('a stale (over an hour old) pending invite is ignored', async () => {
  const now = Date.now();
  keepPendingInvite('old');
  jest.spyOn(Date, 'now').mockReturnValue(now + 61 * 60 * 1000);
  auth = { ...auth, isAuthenticated: false, login: jest.fn().mockResolvedValue() };
  renderAt('/auth');
  expect(screen.queryByText(/accept your friend's invite/)).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'sam' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  await waitFor(() => expect(screen.getByText('home page')).toBeInTheDocument());
  expect(redeemInviteLink).not.toHaveBeenCalled();
  Date.now.mockRestore();
});
