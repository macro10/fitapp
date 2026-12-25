// Weekly volume (`/analytics/volume`): no link on Progress any more, the address still works.
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import WeeklyVolumePage from '../WeeklyVolumePage';
import { getWeeklyVolumeAnalytics } from '../../../api';

jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ username: 'noah' }) }));
jest.mock('../../../api', () => ({ getWeeklyVolumeAnalytics: jest.fn() }));

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 11, 16, 1));
  getWeeklyVolumeAnalytics.mockResolvedValue({ weekly_volumes: [] });
});
afterEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
});

test('Weekly Volume opened by its address goes back to Progress; a failed load can be retried', async () => {
  getWeeklyVolumeAnalytics.mockRejectedValueOnce(new Error('offline'));
  render(
    <MemoryRouter initialEntries={['/analytics/volume']}>
      <Routes>
        <Route path="/analytics" element={<p>Progress page</p>} />
        <Route path="/analytics/volume" element={<WeeklyVolumePage />} />
      </Routes>
    </MemoryRouter>
  );
  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your volume.");
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('Your volume shows here after your first full week.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('Progress page')).toBeInTheDocument();
});
