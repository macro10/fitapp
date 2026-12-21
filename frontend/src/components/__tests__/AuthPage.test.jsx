import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import AuthPage, { registerErrors } from '../AuthPage';
import { useAuth } from '../../contexts/AuthContext';

import { NavigationProvider } from '../../contexts/NavigationContext';
jest.mock('../../contexts/AuthContext', () => ({ useAuth: jest.fn() }));

let login;
let register;

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/auth']}><NavigationProvider seed={false}>
      <Routes>
        <Route path="/auth" element={<AuthPage />} />
        <Route path="/" element={<div>home page</div>} />
      </Routes>
    </NavigationProvider></MemoryRouter>
  );

const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = (name) => fireEvent.click(screen.getByRole('button', { name }));
const choose = (gender) => fireEvent.click(screen.getByRole('radio', { name: gender }));
const toRegister = () => fireEvent.click(screen.getByRole('tab', { name: 'Register' }));
const apiError = (status, data) => Object.assign(new Error('fail'), { response: { status, data } });

beforeEach(() => {
  login = jest.fn().mockResolvedValue();
  register = jest.fn().mockResolvedValue();
  useAuth.mockReturnValue({ login, register, isAuthenticated: false });
});

test('shows branding', () => {
  renderPage();
  expect(screen.getByRole('heading', { name: 'FitApp' })).toBeInTheDocument();
  expect(screen.getByText('Log every set. See every gain.')).toBeInTheDocument();
});

test('empty login submit shows per-field errors and makes no API call', () => {
  renderPage();
  submit('Sign in');
  expect(screen.getByText('Enter a username.')).toBeInTheDocument();
  expect(screen.getByText('Enter a password.')).toBeInTheDocument();
  expect(screen.getByLabelText('Username')).toHaveAttribute('aria-invalid', 'true');
  expect(login).not.toHaveBeenCalled();
});

test('editing a field clears its error', () => {
  renderPage();
  submit('Sign in');
  type('Username', 'sam');
  expect(screen.queryByText('Enter a username.')).not.toBeInTheDocument();
  expect(screen.getByText('Enter a password.')).toBeInTheDocument();
});

test('successful login navigates home', async () => {
  renderPage();
  type('Username', ' sam ');
  type('Password', 'secret');
  submit('Sign in');
  expect(await screen.findByText('home page')).toBeInTheDocument();
  expect(login).toHaveBeenCalledWith('sam', 'secret');
});

test('wrong credentials show a credentials message', async () => {
  login.mockRejectedValue(apiError(401, { error: { code: 'authentication_failed', status: 401 } }));
  renderPage();
  type('Username', 'sam');
  type('Password', 'nope');
  submit('Sign in');
  expect(await screen.findByText('Incorrect username or password.')).toBeInTheDocument();
});

test('network failure shows a connection message', async () => {
  login.mockRejectedValue(new Error('Network Error'));
  renderPage();
  type('Username', 'sam');
  type('Password', 'nope');
  submit('Sign in');
  expect(await screen.findByText(/Can't reach the server/)).toBeInTheDocument();
});

test('show/hide toggles password visibility', () => {
  renderPage();
  const pw = screen.getByLabelText('Password');
  expect(pw).toHaveAttribute('type', 'password');
  fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
  expect(pw).toHaveAttribute('type', 'text');
  fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
  expect(pw).toHaveAttribute('type', 'password');
});

test('register shows confirm field and password-rules hint', () => {
  renderPage();
  expect(screen.queryByLabelText('Confirm password')).not.toBeInTheDocument();
  toRegister();
  expect(screen.getByLabelText('Confirm password')).toBeInTheDocument();
  expect(screen.getByText('At least 8 characters.')).toBeInTheDocument();
});

test('empty register submit shows per-field errors, no API call', () => {
  renderPage();
  toRegister();
  submit('Create account');
  expect(screen.getByText('Enter a username.')).toBeInTheDocument();
  expect(screen.getByText('Enter a password.')).toBeInTheDocument();
  expect(screen.getByText('Confirm your password.')).toBeInTheDocument();
  expect(register).not.toHaveBeenCalled();
});

test('confirm-password mismatch blocks register', () => {
  renderPage();
  toRegister();
  type('Username', 'sam');
  type('Password', 'longenough');
  type('Confirm password', 'different1');
  submit('Create account');
  expect(screen.getByText("Passwords don't match.")).toBeInTheDocument();
  expect(register).not.toHaveBeenCalled();
});

test('too-short register password is blocked', () => {
  renderPage();
  toRegister();
  type('Username', 'sam');
  type('Password', 'short');
  type('Confirm password', 'short');
  submit('Create account');
  expect(screen.getByText('Use at least 8 characters.')).toBeInTheDocument();
  expect(register).not.toHaveBeenCalled();
});

test('username taken shows a distinct message under the username field', async () => {
  register.mockRejectedValue(apiError(400, { error: { code: 'invalid', status: 400, fields: { username: ['A user with that username already exists.'] } } }));
  renderPage();
  toRegister();
  type('Username', 'sam');
  type('Password', 'longenough');
  type('Confirm password', 'longenough');
  choose('Female');
  submit('Create account');
  expect(await screen.findByText('That username is taken. Try another.')).toBeInTheDocument();
  expect(screen.queryByText('Incorrect username or password.')).not.toBeInTheDocument();
  expect(register).toHaveBeenCalledWith('sam', 'longenough', 'female');
});

test('loading state disables submit and prevents double submit', async () => {
  let resolve;
  login.mockImplementation(() => new Promise((r) => { resolve = r; }));
  renderPage();
  type('Username', 'sam');
  type('Password', 'secret');
  submit('Sign in');
  const btn = screen.getByRole('button', { name: 'Signing in…' });
  expect(btn).toBeDisabled();
  fireEvent.submit(btn.closest('form'));
  expect(login).toHaveBeenCalledTimes(1);
  resolve();
  expect(await screen.findByText('home page')).toBeInTheDocument();
});

test('errors clear when switching between Login and Register', async () => {
  login.mockRejectedValue(apiError(401, {}));
  renderPage();
  type('Username', 'sam');
  type('Password', 'nope');
  submit('Sign in');
  expect(await screen.findByText('Incorrect username or password.')).toBeInTheDocument();
  toRegister();
  expect(screen.queryByText('Incorrect username or password.')).not.toBeInTheDocument();
  submit('Create account');
  expect(screen.getByText('Confirm your password.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: 'Login' }));
  expect(screen.queryByText('Confirm your password.')).not.toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
});

test('fixing the password clears a stale mismatch error', () => {
  renderPage();
  toRegister();
  type('Username', 'sam');
  type('Password', 'longenough1');
  type('Confirm password', 'longenough');
  submit('Create account');
  expect(screen.getByText("Passwords don't match.")).toBeInTheDocument();
  type('Password', 'longenough');
  expect(screen.queryByText("Passwords don't match.")).not.toBeInTheDocument();
});

test('account created but auto-login failed sends the user to Login, not a register error', async () => {
  register.mockRejectedValue(Object.assign(new Error('Network Error'), { accountCreated: true }));
  renderPage();
  toRegister();
  type('Username', 'sam');
  type('Password', 'longenough');
  type('Confirm password', 'longenough');
  choose('Female');
  submit('Create account');
  expect(await screen.findByText('Account created. Please sign in.')).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'Login' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByLabelText('Username')).toHaveValue('sam');
  expect(screen.queryByText(/Couldn't create/)).not.toBeInTheDocument();
});

test('Register asks for a gender with nothing preselected; Login does not', () => {
  renderPage();
  expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
  toRegister();
  expect(screen.getByRole('radiogroup', { name: 'Gender' })).toBeInTheDocument();
  expect(screen.getByRole('radio', { name: 'Female' })).not.toBeChecked();
  expect(screen.getByRole('radio', { name: 'Male' })).not.toBeChecked();
});

test('a missing gender blocks sign-up with an inline error that choosing clears', async () => {
  renderPage();
  toRegister();
  type('Username', 'sam');
  type('Password', 'longenough');
  type('Confirm password', 'longenough');
  submit('Create account');
  expect(screen.getByRole('alert')).toHaveTextContent('Choose female or male.');
  expect(screen.getByRole('radiogroup', { name: 'Gender' })).toHaveAccessibleDescription('Choose female or male.');
  expect(register).not.toHaveBeenCalled();
  choose('Male');
  expect(screen.queryByText('Choose female or male.')).not.toBeInTheDocument();
  submit('Create account');
  expect(await screen.findByText('home page')).toBeInTheDocument();
  expect(register).toHaveBeenCalledWith('sam', 'longenough', 'male');
});

test("the server's gender error shows on the gender, without the reload message meant for older pages", () => {
  const fields = { gender: ['Choose female or male.'], username: ['Sign-up has changed. Reload the page and try again.'] };
  expect(registerErrors(apiError(400, { error: { fields } }))).toEqual({ gender: 'Choose female or male.' });
});
