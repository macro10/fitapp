import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { NavigationProvider, useNav } from '../NavigationContext';
import AuthPage from '../../components/AuthPage';
import InviteRedeemPage from '../../components/friends/InviteRedeemPage';
import { redeemInviteLink } from '../../api';
import { useAuth } from '../AuthContext';

jest.mock('../../api', () => ({ redeemInviteLink: jest.fn() }));
jest.mock('../AuthContext', () => ({ useAuth: jest.fn() }));

// Per-site redirects: each leaves no back step to the screen it left
let nav;
function Where() {
  nav = useNav();
  return <p data-testid="where">{useLocation().pathname}</p>;
}
const where = () => screen.getByTestId('where').textContent;
const back = () => act(async () => { nav.back(); });

const open = (entries, { seed = false } = {}) => render(
  <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
    <NavigationProvider seed={seed}>
      <Where />
      <Routes>
        <Route path="/auth" element={<AuthPage />} />
        <Route path="/invite/:token" element={<InviteRedeemPage />} />
        <Route path="*" element={null} />
      </Routes>
    </NavigationProvider>
  </MemoryRouter>
);
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

let auth;
beforeEach(() => {
  sessionStorage.clear();
  window.scrollTo = jest.fn();
  auth = { isAuthenticated: false, login: jest.fn().mockResolvedValue(), register: jest.fn().mockResolvedValue() };
  useAuth.mockImplementation(() => auth);
});

test('login leaves no step back to the login screen', async () => {
  open(['/analytics', '/auth']);
  type('Username', 'sam');
  type('Password', 'longenough');
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(await screen.findByText('/')).toBeInTheDocument();
  await back();
  expect(where()).toBe('/analytics');
});

test('register leaves no step back to the register screen', async () => {
  open(['/analytics', '/auth']);
  fireEvent.click(screen.getByRole('tab', { name: 'Register' }));
  type('Username', 'sam');
  type('Password', 'longenough');
  type('Confirm password', 'longenough');
  fireEvent.click(screen.getByRole('radio', { name: 'Female' }));
  fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
  expect(await screen.findByText('/')).toBeInTheDocument();
  expect(auth.register).toHaveBeenCalled();
  await back();
  expect(where()).toBe('/analytics');
});

test('invite redeem leaves no step back to the invite screen', async () => {
  auth.isAuthenticated = true;
  redeemInviteLink.mockResolvedValue({ status: 'friends', user: { id: 2, username: 'noah' } });
  open(['/analytics', '/invite/abc']);
  fireEvent.click(await screen.findByRole('button', { name: 'Go to Friends' }));
  expect(where()).toBe('/friends');
  await back();
  expect(where()).toBe('/analytics');
});

test.each([
  ['/workouts/5/summary', '/'],
  ['/friends/workouts/3', '/friends'],
  ['/friends/manage', '/friends'],
])('deep link to %s: back goes to its parent and stays in the app', async (path, parent) => {
  open([path], { seed: true });
  expect(where()).toBe(path);
  await back();
  expect(where()).toBe(parent);
  await back();
  expect(where()).toBe(parent);
});
