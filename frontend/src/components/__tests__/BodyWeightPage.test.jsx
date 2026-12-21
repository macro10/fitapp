import { render, screen, fireEvent, within, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import BodyWeightPage from '../BodyWeightPage';
import WorkoutListPage from '../WorkoutListPage';
import { Toaster } from '../ui/toaster';
import { PreferencesProvider, usePreferences } from '../../contexts/PreferencesContext';
import { NavigationProvider } from '../../contexts/NavigationContext';
import {
  getProfile, updateProfile, getBodyWeightEntries, saveBodyWeightEntry, deleteBodyWeightEntry,
} from '../../api';

jest.mock('../../api', () => ({
  getProfile: jest.fn(),
  updateProfile: jest.fn(),
  getBodyWeightEntries: jest.fn(),
  saveBodyWeightEntry: jest.fn(),
  deleteBodyWeightEntry: jest.fn(),
}));
jest.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: 'tok', username: 'noah', isAuthenticated: true, logout: jest.fn() }),
}));
const mockWorkoutCtx = { workouts: [], loading: false, error: null, loadWorkouts: jest.fn(), deleteWorkout: jest.fn() };
jest.mock('../../contexts/WorkoutContext', () => ({ useWorkouts: () => mockWorkoutCtx }));

// jsdom has no ResizeObserver; Recharts' ResponsiveContainer needs one
beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});
afterAll(() => { delete global.ResizeObserver; });

const renderPage = (path = '/body-weight') =>
  render(
    <MemoryRouter initialEntries={[path]}><NavigationProvider seed={false}>
      <PreferencesProvider>
        <Routes>
          <Route path="/" element={<WorkoutListPage />} />
          <Route path="/body-weight" element={<BodyWeightPage />} />
        </Routes>
        <Toaster />
      </PreferencesProvider>
    </NavigationProvider></MemoryRouter>
  );

function UnitButtons() {
  const { setWeightUnit } = usePreferences();
  return ['lb', 'kg'].map((u) => <button key={u} onClick={() => setWeightUnit(u)}>use {u}</button>);
}

const weightInput = () => screen.getByLabelText(/^Weight \(/);
const dateInput = () => screen.getByLabelText('Date');
const rows = () => within(screen.getByRole('region', { name: 'Entries' })).getAllByRole('listitem');

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 11, 8, 12));
  getProfile.mockResolvedValue({ weight_unit: 'lb' });
  mockWorkoutCtx.loadWorkouts.mockResolvedValue();
  deleteBodyWeightEntry.mockResolvedValue();
});
afterEach(() => jest.useRealTimers());

test('the profile sheet "Body weight" row opens the page', async () => {
  getBodyWeightEntries.mockResolvedValue([]);
  renderPage('/');
  fireEvent.click(screen.getByRole('button', { name: 'Open profile' }));
  await act(async () => {
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Body weight' }));
  });
  expect(await screen.findByRole('heading', { name: 'Body weight' })).toBeInTheDocument();
  expect(await screen.findByText('No body weight entries yet')).toBeInTheDocument();
});

test('empty state invites a first entry; no change shown', async () => {
  getBodyWeightEntries.mockResolvedValue([]);
  renderPage();
  expect(await screen.findByText('No body weight entries yet')).toBeInTheDocument();
  expect(weightInput()).toHaveValue(160); // wheel start for lb
  expect(dateInput()).toHaveValue('2026-12-08');
  expect(screen.getByTestId('bw-date-label')).toHaveTextContent('Today');
  expect(screen.queryByText(/vs 30 days ago/)).not.toBeInTheDocument();
});

test('add: prefilled from the last entry converted to the preference, edited, sent in that unit', async () => {
  localStorage.setItem('weightUnit', 'kg');
  getProfile.mockResolvedValue({ weight_unit: 'kg' });
  getBodyWeightEntries.mockResolvedValue([{ id: 1, date: '2026-12-01', weight: 180, weight_unit: 'lb' }]);
  saveBodyWeightEntry.mockResolvedValue({ id: 2, date: '2026-12-08', weight: 81.7, weight_unit: 'kg' });
  renderPage();

  await waitFor(() => expect(weightInput()).toHaveValue(81.6)); // 180 lb → 81.65 kg
  expect(within(rows()[0]).getByText('81.6 kg')).toBeInTheDocument();
  fireEvent.change(weightInput(), { target: { value: '81.7' } });
  expect(weightInput()).toHaveValue(81.7);
  fireEvent.click(screen.getByRole('button', { name: 'Add entry' }));

  expect(saveBodyWeightEntry).toHaveBeenCalledWith({ date: '2026-12-08', weight: 81.7, weight_unit: 'kg' });
  await waitFor(() => expect(rows()).toHaveLength(2));
  expect(within(rows()[0]).getByText('Dec 8')).toBeInTheDocument();
  expect(within(rows()[0]).getByText('81.7 kg')).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Replace entry' })).toBeEnabled()); // today now has one
});

test('a date that already has an entry is replaced, not duplicated', async () => {
  getBodyWeightEntries.mockResolvedValue([
    { id: 2, date: '2026-12-05', weight: 181, weight_unit: 'lb' },
    { id: 1, date: '2026-12-01', weight: 182, weight_unit: 'lb' },
  ]);
  saveBodyWeightEntry.mockResolvedValue({ id: 1, date: '2026-12-01', weight: 179.5, weight_unit: 'lb' });
  renderPage();
  await waitFor(() => expect(weightInput()).toHaveValue(181));

  fireEvent.change(dateInput(), { target: { value: '2026-12-01' } });
  fireEvent.change(weightInput(), { target: { value: '179.5' } });
  fireEvent.click(screen.getByRole('button', { name: 'Replace entry' }));

  expect(saveBodyWeightEntry).toHaveBeenCalledWith({ date: '2026-12-01', weight: 179.5, weight_unit: 'lb' });
  await waitFor(() => expect(within(rows()[1]).getByText('179.5 lb')).toBeInTheDocument());
  expect(rows()).toHaveLength(2);
  expect(screen.queryByText('182 lb')).not.toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Replace entry' })).toBeEnabled());
});

test('an invalid weight is not sent', async () => {
  getBodyWeightEntries.mockResolvedValue([]);
  renderPage();
  await screen.findByText('No body weight entries yet');
  fireEvent.change(weightInput(), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add entry' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Enter a weight');
  expect(saveBodyWeightEntry).not.toHaveBeenCalled();
});

test('delete removes the entry; Undo restores it as entered', async () => {
  jest.useRealTimers(); // Radix toasts don't render under Jest 27's modern fake timers
  const entry = { id: 1, date: '2026-12-01', weight: 82.5, weight_unit: 'kg' };
  getBodyWeightEntries.mockResolvedValue([entry]);
  saveBodyWeightEntry.mockResolvedValue({ ...entry, id: 7 });
  renderPage();
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(within(rows()[0]).getByText('181.9 lb')).toBeInTheDocument(); // shown in the preference

  fireEvent.click(screen.getByRole('button', { name: /^Delete Dec 1(, 2026)? entry$/ }));
  expect(await screen.findByText('No body weight entries yet')).toBeInTheDocument();
  expect(deleteBodyWeightEntry).toHaveBeenCalledWith(1);

  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
  expect(saveBodyWeightEntry).toHaveBeenCalledWith({ date: '2026-12-01', weight: 82.5, weight_unit: 'kg' });
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(within(rows()[0]).getByText('181.9 lb')).toBeInTheDocument();
});

test('change vs 30 days ago: latest minus the most recent entry on or before 30 days earlier', async () => {
  getBodyWeightEntries.mockResolvedValue([
    { id: 4, date: '2026-12-08', weight: 178, weight_unit: 'lb' },
    { id: 3, date: '2026-11-20', weight: 170, weight_unit: 'lb' }, // inside the 30 days: ignored
    { id: 2, date: '2026-11-08', weight: 80, weight_unit: 'kg' }, // exactly 30 days earlier: used (176.4 lb)
    { id: 1, date: '2026-10-01', weight: 190, weight_unit: 'lb' },
  ]);
  renderPage();
  const card = await screen.findByTestId('change-30d');
  expect(card).toHaveTextContent('Change vs 30 days ago');
  expect(card).toHaveTextContent('+1.6 lb');
});

test('change vs 30 days ago is hidden without an entry 30+ days earlier', async () => {
  getBodyWeightEntries.mockResolvedValue([
    { id: 2, date: '2026-12-08', weight: 178, weight_unit: 'lb' },
    { id: 1, date: '2026-11-10', weight: 180, weight_unit: 'lb' },
  ]);
  renderPage();
  await waitFor(() => expect(rows()).toHaveLength(2));
  expect(screen.queryByText(/vs 30 days ago/)).not.toBeInTheDocument();
});

test('a preference that arrives after the prefill re-converts the input, so it is saved in the right unit', async () => {
  let resolveProfile;
  getProfile.mockReturnValue(new Promise((r) => { resolveProfile = r; }));
  getBodyWeightEntries.mockResolvedValue([{ id: 1, date: '2026-12-01', weight: 180, weight_unit: 'lb' }]);
  saveBodyWeightEntry.mockResolvedValue({ id: 2, date: '2026-12-08', weight: 81.6, weight_unit: 'kg' });
  renderPage();
  await waitFor(() => expect(weightInput()).toHaveValue(180));

  await act(async () => resolveProfile({ weight_unit: 'kg' }));
  expect(screen.getByLabelText('Weight (kg)')).toHaveValue(81.6);
  fireEvent.click(screen.getByRole('button', { name: 'Add entry' }));
  expect(saveBodyWeightEntry).toHaveBeenCalledWith({ date: '2026-12-08', weight: 81.6, weight_unit: 'kg' });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Replace entry' })).toBeEnabled());
});

test('Undo keeps an entry saved for the same date after the delete', async () => {
  jest.useRealTimers(); // Radix toasts don't render under Jest 27's modern fake timers
  const entry = { id: 1, date: '2026-12-01', weight: 180, weight_unit: 'lb' };
  getBodyWeightEntries.mockResolvedValue([entry]);
  saveBodyWeightEntry.mockResolvedValue({ id: 2, date: '2026-12-01', weight: 178, weight_unit: 'lb' });
  renderPage();
  await waitFor(() => expect(rows()).toHaveLength(1));

  fireEvent.click(screen.getByRole('button', { name: /^Delete Dec 1(, 2026)? entry$/ }));
  const undo = await screen.findByRole('button', { name: 'Undo' });
  fireEvent.change(dateInput(), { target: { value: '2026-12-01' } });
  fireEvent.change(weightInput(), { target: { value: '178' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add entry' }));
  await waitFor(() => expect(within(rows()[0]).getByText('178 lb')).toBeInTheDocument());

  fireEvent.click(undo);
  expect(saveBodyWeightEntry).toHaveBeenCalledTimes(1);
  expect(rows()).toHaveLength(1);
  expect(within(rows()[0]).getByText('178 lb')).toBeInTheDocument();
});

test('switching unit back and forth does not drift the input', async () => {
  getBodyWeightEntries.mockResolvedValue([{ id: 1, date: '2026-12-01', weight: 180, weight_unit: 'lb' }]);
  updateProfile.mockImplementation(async (p) => p);
  render(
    <MemoryRouter initialEntries={['/body-weight']}><NavigationProvider seed={false}>
      <PreferencesProvider>
        <UnitButtons />
        <Routes><Route path="/body-weight" element={<BodyWeightPage />} /></Routes>
      </PreferencesProvider>
    </NavigationProvider></MemoryRouter>
  );
  await waitFor(() => expect(weightInput()).toHaveValue(180));
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'use kg' })));
  expect(screen.getByLabelText('Weight (kg)')).toHaveValue(81.6);
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'use lb' })));
  expect(screen.getByLabelText('Weight (lb)')).toHaveValue(180);
});

test('a cleared date asks for one instead of saving on today', async () => {
  getBodyWeightEntries.mockResolvedValue([{ id: 1, date: '2026-12-01', weight: 180, weight_unit: 'lb' }]);
  renderPage();
  await waitFor(() => expect(weightInput()).toHaveValue(180));
  fireEvent.change(dateInput(), { target: { value: '' } });
  expect(dateInput()).toHaveValue('');
  fireEvent.click(screen.getByRole('button', { name: 'Add entry' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Pick a date');
  expect(saveBodyWeightEntry).not.toHaveBeenCalled();
});

test('the date pill names the picked day', async () => {
  getBodyWeightEntries.mockResolvedValue([]);
  renderPage();
  await screen.findByText('No body weight entries yet');
  fireEvent.change(dateInput(), { target: { value: '2026-12-07' } });
  expect(screen.getByTestId('bw-date-label')).toHaveTextContent('Yesterday');
  fireEvent.change(dateInput(), { target: { value: '2026-12-01' } });
  expect(screen.getByTestId('bw-date-label')).toHaveTextContent('Tue, Dec 1');
});

test('readout always shows one decimal (prefill and save)', async () => {
  getBodyWeightEntries.mockResolvedValue([{ id: 1, date: '2026-12-01', weight: 195, weight_unit: 'lb' }]);
  saveBodyWeightEntry.mockResolvedValue({ id: 2, date: '2026-12-08', weight: 196, weight_unit: 'lb' });
  renderPage();
  await waitFor(() => expect(weightInput().value).toBe('195.0'));
  fireEvent.change(weightInput(), { target: { value: '196' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add entry' }));
  await waitFor(() => expect(weightInput().value).toBe('196.0'));
});

test('one entry: a trend hint stands in for the chart; two entries: no hint', async () => {
  getBodyWeightEntries.mockResolvedValue([{ id: 1, date: '2026-12-08', weight: 195, weight_unit: 'lb' }]);
  saveBodyWeightEntry.mockResolvedValue({ id: 2, date: '2026-12-07', weight: 196, weight_unit: 'lb' });
  renderPage();
  expect(await screen.findByTestId('bw-trend-hint')).toHaveTextContent('Log another weigh-in to see your trend chart.');
  fireEvent.change(dateInput(), { target: { value: '2026-12-07' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add entry' }));
  await waitFor(() => expect(rows()).toHaveLength(2));
  expect(screen.queryByTestId('bw-trend-hint')).not.toBeInTheDocument();
});

test('empty state shows no trend hint', async () => {
  getBodyWeightEntries.mockResolvedValue([]);
  renderPage();
  await screen.findByText('No body weight entries yet');
  expect(screen.queryByTestId('bw-trend-hint')).not.toBeInTheDocument();
});
