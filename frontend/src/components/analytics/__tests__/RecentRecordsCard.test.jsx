// Recent records on Progress: the newest PRs across exercises, each opening its exercise.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import RecentRecordsCard from '../cards/RecentRecordsCard';
import { getRecentRecords } from '../../../api';
import { useWeightUnit } from '../../../contexts/PreferencesContext';

jest.mock('../../../api', () => ({ getRecentRecords: jest.fn() }));
jest.mock('../../../contexts/PreferencesContext', () => ({ useWeightUnit: jest.fn() }));

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 11, 16, 9));
  useWeightUnit.mockReturnValue('lb');
});
afterEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
});

const set = (weight, reps) => ({ weight, reps, weight_unit: 'lb' });
const pr = (exercise_id, exercise_name, kind, value, previous_best, unit, workout_day, logged = null) =>
  ({ exercise_id, exercise_name, kind, value, previous_best, unit, workout_day, workout_id: 100 + exercise_id, set: logged });
const RECORDS = [
  pr(1, 'Squat', 'heaviest', 285, 275, 'lb', '2026-12-15', set(285, 5)),
  pr(2, 'Pull-up', 'added', 35, 30, 'lb', '2026-12-04', set(35, 5)),
  pr(3, 'Push-up', 'reps', 22, 20, 'reps', '2026-12-03', set(0, 22)),
  pr(4, 'Row', 'e1rm', 234.33, 228, 'lb', '2026-12-02', set(185, 8)),
  pr(5, 'Run', 'distance', 3.5, 3, 'mi', '2026-12-01'),
  pr(6, 'Bike', 'pace', 450, 462, 'mi', '2025-11-30'),
];
const mockRecords = (records) => getRecentRecords.mockResolvedValue({ records });
const show = () => render(<MemoryRouter><RecentRecordsCard /></MemoryRouter>);
const rows = async () => (await screen.findAllByRole('link')).map((row) => row.textContent);

test('three rows first, "Show more" reveals the rest; each kind in its own words', async () => {
  mockRecords(RECORDS);
  show();
  expect(await rows()).toEqual([
    'Squat Yesterday · Heaviest 285 lb × 5 +10 lb',
    'Pull-up Dec 4 · Heaviest added +35 lb × 5 +5 lb',
    'Push-up Dec 3 · Most reps 22 reps +2 reps',
  ]);
  fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
  expect((await rows()).slice(3)).toEqual([
    'Row Dec 2 · Est. 1RM 234.3 lb +6.3 lb',
    'Run Dec 1 · Longest distance 3.5 mi +0.5 mi',
    'Bike Nov 30, 2025 · Fastest pace 7:30/mi 0:12 faster',
  ]);
  fireEvent.click(screen.getByRole('button', { name: 'Show less' }));
  expect(await rows()).toHaveLength(3);
});

test('a row opens its exercise; three or fewer need no button', async () => {
  mockRecords(RECORDS.slice(0, 3));
  show();
  expect(await screen.findByRole('link', { name: /Squat/ })).toHaveAttribute('href', '/exercises/1');
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

test("weights show in the user's Weight Unit", async () => {
  useWeightUnit.mockReturnValue('kg');
  mockRecords([pr(1, 'Squat', 'heaviest', 220.46, 209.44, 'lb', '2026-12-15', { weight: 100, reps: 5, weight_unit: 'kg' })]);
  show();
  expect(await rows()).toEqual(['Squat Yesterday · Heaviest 100 kg × 5 +5 kg']);
});

test('no records yet: one friendly line', async () => {
  mockRecords([]);
  show();
  expect(await screen.findByText('Beat one of your earlier bests and it shows up here.')).toBeInTheDocument();
});

test('loading, then an error with Retry', async () => {
  getRecentRecords.mockRejectedValueOnce(new Error('offline'));
  show();
  expect(screen.getByRole('status', { name: 'Loading recent records' })).toBeInTheDocument();
  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your records.");
  mockRecords(RECORDS);
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await rows()).toHaveLength(3);
});

test('coming back to the page refreshes quietly, and a failed refresh keeps the rows', async () => {
  mockRecords(RECORDS.slice(1, 2));
  show();
  await rows();
  mockRecords(RECORDS.slice(0, 2));
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(await rows()).toHaveLength(2);
  getRecentRecords.mockRejectedValueOnce(new Error('offline'));
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(await rows()).toHaveLength(2);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});
