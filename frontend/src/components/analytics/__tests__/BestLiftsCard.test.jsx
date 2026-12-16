// Best lifts on Progress: each exercise's Heaviest Lift, then bodyweight and cardio, each row opening its exercise.
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import BestLiftsCard from '../cards/BestLiftsCard';
import { getBestLifts } from '../../../api';
import { useWeightUnit } from '../../../contexts/PreferencesContext';

jest.mock('../../../api', () => ({ getBestLifts: jest.fn() }));
jest.mock('../../../contexts/PreferencesContext', () => ({ useWeightUnit: jest.fn() }));

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 11, 16, 9));
  useWeightUnit.mockReturnValue('lb');
});
afterEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
});

const lift = (id, name, weight, reps, workout_day, more = {}) => ({
  exercise_id: id, exercise_name: name, set: { weight, reps, weight_unit: 'lb' }, workout_day, is_new: false, ...more,
});
const LIFTS = [
  lift(1, 'Deadlift', 315, 5, '2026-12-15', { is_new: true }),
  lift(2, 'Squat', 285, 5, '2026-12-04'),
  lift(3, 'Bench', 205, 3, '2025-11-30'),
  lift(4, 'Row', 185, 8, '2026-12-02'),
  lift(5, 'Press', 135, 1, '2026-12-01'),
  lift(6, 'Curl', 60, 10, '2026-11-30'),
];
const BODYWEIGHT = [
  lift(7, 'Pull-up', 35, 5, '2026-12-04', { kind: 'added' }),
  lift(8, 'Push-up', 0, 22, '2026-12-03', { kind: 'reps', is_new: true }),
];
const CARDIO = [{
  exercise_id: 9, exercise_name: 'Run', entry: { distance: 3.5, distance_unit: 'mi', duration_sec: 1575 },
  workout_day: '2026-12-01', is_new: false,
}];
const answer = (best) => ({ lifts: [], bodyweight: [], cardio: [], ...best });
const mockBest = (best) => getBestLifts.mockResolvedValue(answer(best));
const show = () => render(<MemoryRouter><BestLiftsCard /></MemoryRouter>);
const rows = async (name = 'Best lifts') =>
  within(await screen.findByRole('list', { name })).getAllByRole('link').map((row) => row.textContent);
const comeBack = () => act(async () => { document.dispatchEvent(new Event('visibilitychange')); });

test('five lifts first, "Show more" reveals the rest', async () => {
  mockBest({ lifts: LIFTS });
  show();
  expect(await rows()).toEqual([
    'Deadlift Yesterday New 315 lb × 5',
    'Squat Dec 4 285 lb × 5',
    'Bench Nov 30, 2025 205 lb × 3',
    'Row Dec 2 185 lb × 8',
    'Press Dec 1 135 lb × 1',
  ]);
  expect(getBestLifts).toHaveBeenCalledWith('2026-12-16');
  fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
  expect(await rows()).toHaveLength(6);
  fireEvent.click(screen.getByRole('button', { name: 'Show less' }));
  expect(await rows()).toHaveLength(5);
});

test('a row opens its exercise; five or fewer need no button, no other groups show', async () => {
  mockBest({ lifts: LIFTS.slice(0, 5) });
  show();
  expect(await screen.findByRole('link', { name: /Squat/ })).toHaveAttribute('href', '/exercises/2');
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  expect(screen.getAllByRole('list')).toHaveLength(1);
});

test('bodyweight and cardio have their own small groups, also without any lift', async () => {
  mockBest({ bodyweight: BODYWEIGHT, cardio: CARDIO });
  show();
  expect(await rows('Bodyweight')).toEqual(['Pull-up Dec 4 +35 lb × 5', 'Push-up Dec 3 New 22 reps']);
  expect(await rows('Cardio')).toEqual(['Run Dec 1 3.5 mi 7:30/mi']);
  expect(screen.queryByRole('list', { name: 'Best lifts' })).not.toBeInTheDocument();
});

test("weights show in the user's Weight Unit, reps as logged", async () => {
  useWeightUnit.mockReturnValue('kg');
  mockBest({ lifts: [lift(1, 'Squat', 225, 5, '2026-12-15')] });
  show();
  expect(await rows()).toEqual(['Squat Yesterday 102.1 kg × 5']);
});

test('nothing logged yet: one friendly line', async () => {
  mockBest({});
  show();
  expect(await screen.findByText('Log a workout and your heaviest lifts show up here.')).toBeInTheDocument();
});

test('loading, then an error with Retry', async () => {
  getBestLifts.mockRejectedValueOnce(new Error('offline'));
  show();
  expect(screen.getByRole('status', { name: 'Loading best lifts' })).toBeInTheDocument();
  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your best lifts.");
  mockBest({ lifts: LIFTS });
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await rows()).toHaveLength(5);
});

test('coming back to the page refreshes quietly, and a failed refresh keeps the rows', async () => {
  mockBest({ lifts: LIFTS.slice(0, 1) });
  show();
  await rows();
  mockBest({ lifts: LIFTS.slice(0, 2) });
  await comeBack();
  expect(await rows()).toHaveLength(2);
  getBestLifts.mockRejectedValueOnce(new Error('offline'));
  await comeBack();
  expect(await rows()).toHaveLength(2);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('an older answer never replaces a newer one', async () => {
  let answerFirst;
  getBestLifts.mockReturnValueOnce(new Promise((resolve) => { answerFirst = resolve; }));
  show();
  mockBest({ lifts: LIFTS.slice(0, 2) });
  await comeBack();
  expect(await rows()).toHaveLength(2);
  await act(async () => answerFirst(answer({ lifts: LIFTS.slice(0, 1) })));
  expect(await rows()).toHaveLength(2);
});

test('a milestone is one label in plain words, read out without symbols', async () => {
  mockBest({
    lifts: [
      lift(1, 'Deadlift', 315, 5, '2026-12-15', { is_new: true, milestone: { kind: 'body_weight', value: 1.5 } }),
      lift(2, 'Squat', 230, 3, '2026-12-04', { milestone: { kind: 'plates', value: 2 } }),
      lift(3, 'Bench', 135, 3, '2026-12-03', { milestone: { kind: 'plates', value: 1 } }),
      lift(4, 'Curl', 60, 3, '2026-12-02', { milestone: null }),
    ],
  });
  show();
  expect(await screen.findByText('1.5× body weight')).toBeInTheDocument();
  [
    'Deadlift Yesterday New 1.5 times body weight 315 lb × 5',
    'Squat Dec 4 2 plates a side 230 lb × 3',
    'Bench Dec 3 1 plate a side 135 lb × 3',
    'Curl Dec 2 60 lb × 3',
  ].forEach((name) => expect(screen.getByRole('link', { name })).toBeInTheDocument());
});
