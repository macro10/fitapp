import { render, screen } from '@testing-library/react';
import { Toast, ToastClose, ToastProvider, ToastViewport } from '../toast';

test('an error toast is neutral: no red', () => {
  render(
    <ToastProvider>
      <Toast open variant="destructive">Couldn't save<ToastClose /></Toast>
      <ToastViewport />
    </ToastProvider>,
  );
  const toast = screen.getByText("Couldn't save").closest('.destructive');
  expect(toast.className).not.toMatch(/destructive-|bg-destructive|red-/);
  expect(toast.innerHTML).not.toMatch(/destructive:|red-/);
});
