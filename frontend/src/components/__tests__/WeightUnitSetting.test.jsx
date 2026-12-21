import { render, screen, fireEvent, within, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import WorkoutListPage from '../WorkoutListPage';
import { PreferencesProvider } from '../../contexts/PreferencesContext';
import { getProfile, updateProfile } from '../../api';

import { NavigationProvider } from '../../contexts/NavigationContext';
const mockToast = jest.fn();
jest.mock('../../hooks/use-toast', () => ({ useToast: () => ({ toast: mockToast }) }));
jest.mock('../../api', () => ({ getProfile: jest.fn(), updateProfile: jest.fn() }));
jest.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: 'tok', username: 'noah', isAuthenticated: true, logout: jest.fn() }),
}));

const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).toISOString();
const day = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const mockWorkoutCtx = {
  workouts: [{ id: 1, name: 'Chest Workout', date: at(2026, 12, 5, 8), workout_day: day(2026, 12, 5), total_volume: 10000 }],
  loading: false,
  error: null,
  loadWorkouts: jest.fn(),
  deleteWorkout: jest.fn(),
};
jest.mock('../../contexts/WorkoutContext', () => ({ useWorkouts: () => mockWorkoutCtx }));

const renderHome = () =>
  render(
    <MemoryRouter><NavigationProvider seed={false}>
      <PreferencesProvider>
        <WorkoutListPage />
      </PreferencesProvider>
    </NavigationProvider></MemoryRouter>
  );

const openUnitControl = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Open profile' }));
  return within(screen.getByRole('dialog')).getByRole('radiogroup', { name: 'Weight unit' });
};
// Home shows volume in the hero (this week) and on each workout row.
const expectVolumes = (text) => {
  expect(screen.getByTestId('hero-volume')).toHaveTextContent(text);
  expect(screen.getByTestId('workout-row-stats')).toHaveTextContent(text);
};

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 11, 5, 12));
  localStorage.clear();
  jest.clearAllMocks();
  mockWorkoutCtx.loadWorkouts.mockResolvedValue();
  getProfile.mockResolvedValue({ weight_unit: 'lb' });
});
afterEach(() => jest.useRealTimers());

test('tapping kg PATCHes the profile and Home re-renders volumes in kg', async () => {
  updateProfile.mockResolvedValue({ weight_unit: 'kg' });
  renderHome();
  await waitFor(() => expect(getProfile).toHaveBeenCalled());
  expectVolumes('10.0k');

  const group = openUnitControl();
  expect(within(group).getByRole('radio', { name: 'lb' })).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(within(group).getByRole('radio', { name: 'kg' }));

  expect(updateProfile).toHaveBeenCalledWith({ weight_unit: 'kg' });
  await waitFor(() => expect(within(group).getByRole('radio', { name: 'kg' })).toHaveAttribute('aria-checked', 'true'));
  expectVolumes('4.5k'); // 10,000 lb → 4,535.9 kg
  expect(localStorage.getItem('weightUnit')).toBe('kg');
  expect(mockToast).not.toHaveBeenCalled();
});

test('a failed PATCH reverts to lb with a toast', async () => {
  updateProfile.mockRejectedValue(new Error('500'));
  renderHome();
  await waitFor(() => expect(getProfile).toHaveBeenCalled());

  const group = openUnitControl();
  fireEvent.click(within(group).getByRole('radio', { name: 'kg' }));

  await waitFor(() => expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'destructive' })));
  expect(within(group).getByRole('radio', { name: 'lb' })).toHaveAttribute('aria-checked', 'true');
  expectVolumes('10.0k');
  expect(localStorage.getItem('weightUnit')).toBe('lb');
});

test('the saved preference is loaded after login', async () => {
  getProfile.mockResolvedValue({ weight_unit: 'kg' });
  renderHome();
  await waitFor(() => expectVolumes('4.5k'));
});

test('a slow profile GET does not overwrite a toggle made meanwhile', async () => {
  let resolveGet;
  getProfile.mockReturnValue(new Promise((r) => { resolveGet = r; }));
  updateProfile.mockResolvedValue({ weight_unit: 'kg' });
  renderHome();
  const group = openUnitControl();
  fireEvent.click(within(group).getByRole('radio', { name: 'kg' }));
  await waitFor(() => expect(updateProfile).toHaveBeenCalled());
  await act(async () => { resolveGet({ weight_unit: 'lb' }); });
  expect(within(group).getByRole('radio', { name: 'kg' })).toHaveAttribute('aria-checked', 'true');
});

test('only the latest PATCH reply applies', async () => {
  const replies = [];
  updateProfile.mockImplementation(() => new Promise((r) => replies.push(r)));
  renderHome();
  await waitFor(() => expect(getProfile).toHaveBeenCalled());
  const group = openUnitControl();
  fireEvent.click(within(group).getByRole('radio', { name: 'kg' }));
  fireEvent.click(within(group).getByRole('radio', { name: 'lb' }));
  await act(async () => { replies[1]({ weight_unit: 'lb' }); });
  await act(async () => { replies[0]({ weight_unit: 'kg' }); });
  expect(within(group).getByRole('radio', { name: 'lb' })).toHaveAttribute('aria-checked', 'true');
  expect(localStorage.getItem('weightUnit')).toBe('lb');
});

describe('Gender, under Weight unit', () => {
  const openGenderControl = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Open profile' }));
    return within(screen.getByRole('dialog')).getByRole('radiogroup', { name: 'Gender' });
  };
  const radio = (group, name) => within(group).getByRole('radio', { name });

  test('shows the saved one; tapping the other saves it', async () => {
    getProfile.mockResolvedValue({ weight_unit: 'lb', gender: 'female' });
    updateProfile.mockResolvedValue({ weight_unit: 'lb', gender: 'male' });
    renderHome();
    const group = openGenderControl();
    await waitFor(() => expect(radio(group, 'Female')).toHaveAttribute('aria-checked', 'true'));
    fireEvent.click(radio(group, 'Male'));
    expect(updateProfile).toHaveBeenCalledWith({ gender: 'male' });
    await waitFor(() => expect(radio(group, 'Male')).toHaveAttribute('aria-checked', 'true'));
    expect(radio(group, 'Female')).toHaveAttribute('aria-checked', 'false');
    expect(mockToast).not.toHaveBeenCalled();
  });

  test('nothing is checked for a user who has not chosen; a failed save goes back to that', async () => {
    getProfile.mockResolvedValue({ weight_unit: 'lb', gender: null });
    updateProfile.mockRejectedValue(new Error('500'));
    renderHome();
    await act(async () => {});
    const group = openGenderControl();
    expect(within(group).queryByRole('radio', { checked: true })).not.toBeInTheDocument();
    fireEvent.click(radio(group, 'Female'));
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ title: "Couldn't save gender" })));
    expect(within(group).queryByRole('radio', { checked: true })).not.toBeInTheDocument();
  });
});
