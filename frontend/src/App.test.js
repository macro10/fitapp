import { render, screen } from '@testing-library/react';
import App from './App';

beforeEach(() => {
  localStorage.clear();
  window.history.pushState({}, '', '/');
});

test('unauthenticated user is redirected to the auth page', async () => {
  render(<App />);
  expect(await screen.findByText(/welcome to fitapp/i)).toBeInTheDocument();
  expect(window.location.pathname).toBe('/auth');
});
