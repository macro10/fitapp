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
    'Deadlift Yesterday 315 × 5',
    'Squat Dec 4 285 × 5',
    'Bench Nov 30, 2025 205 × 3',
    'Row Dec 2 185 × 8',
    'Press Dec 1 135 × 1',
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
  expect(await rows('Bodyweight')).toEqual(['Pull-up Dec 4 +35 × 5', 'Push-up Dec 3 22 reps']);
  expect(await rows('Cardio')).toEqual(['Run Dec 1 3.5 mi 7:30/mi']);
  expect(screen.queryByRole('list', { name: 'Best lifts' })).not.toBeInTheDocument();
});

test("weights show in the user's Weight Unit, reps as logged", async () => {
  useWeightUnit.mockReturnValue('kg');
  mockBest({ lifts: [lift(1, 'Squat', 225, 5, '2026-12-15')] });
  show();
  expect(await rows()).toEqual(['Squat Yesterday 102.1 × 5']);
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

test('the unit shows once, in the header; not at all when no row has a weight', async () => {
  useWeightUnit.mockReturnValue('kg');
  mockBest({ lifts: LIFTS.slice(0, 2) });
  const { unmount } = show();
  await rows();
  expect(screen.getAllByText(/\bkg\b/)).toHaveLength(1);
  expect(screen.getByText('kg × reps')).toBeInTheDocument();
  unmount();
  mockBest({ bodyweight: BODYWEIGHT.slice(1), cardio: CARDIO });
  show();
  await rows('Cardio');
  expect(screen.queryByText(/× reps/)).not.toBeInTheDocument();
});

test('"New this week" is a dot with that name, part of the row\'s accessible name', async () => {
  mockBest({ lifts: LIFTS.slice(0, 2), bodyweight: BODYWEIGHT });
  show();
  await rows();
  expect(screen.getAllByRole('img', { name: 'New this week' })).toHaveLength(2);
  expect(screen.getByRole('link', { name: 'New this week Deadlift Yesterday 315 × 5' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'New this week Push-up Dec 3 22 reps' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Squat Dec 4 285 × 5' })).toBeInTheDocument();
  expect(screen.queryByText('New')).not.toBeInTheDocument();
});

test('a long name shows short, the full name stays in the accessible name', async () => {
  mockBest({ lifts: [lift(1, 'Barbell Bench Press - Medium Grip', 205, 3, '2026-12-15')] });
  show();
  const row = await screen.findByRole('link', { name: 'Barbell Bench Press - Medium Grip Yesterday 205 × 3' });
  expect(within(row).getByText('Bench Press')).toHaveAttribute('aria-hidden', 'true');
});

test('two lifts that would share a short name keep their full names, across the groups too', async () => {
  mockBest({
    lifts: [
      lift(1, 'Barbell Bench Press', 205, 3, '2026-12-15'),
      lift(2, 'Dumbbell Bench Press', 70, 8, '2026-12-04'),
      lift(3, 'Cable Seated Row', 150, 8, '2026-12-03'),
      lift(4, 'Machine Chest Dip', 90, 8, '2026-12-02'),
    ],
    bodyweight: [lift(5, 'Chest Dip', 25, 6, '2026-12-01', { kind: 'added' })],
  });
  show();
  expect(await rows()).toEqual([
    'Barbell Bench Press Yesterday 205 × 3',
    'Dumbbell Bench Press Dec 4 70 × 8',
    'Seated RowCable Seated Row Dec 3 150 × 8',
    'Machine Chest Dip Dec 2 90 × 8',
  ]);
  expect(await rows('Bodyweight')).toEqual(['Chest Dip Dec 1 +25 × 6']);
});

test('cardio: the distance shows, the pace is only read out', async () => {
  mockBest({ cardio: CARDIO });
  show();
  const row = await screen.findByRole('link', { name: 'Run Dec 1 3.5 mi 7:30/mi' });
  expect(within(row).getByText(/7:30\/mi/)).toHaveClass('sr-only');
});

test('a milestone is not on the card (it lives in the exercise page\'s Est. 1RM sheet)', async () => {
  mockBest({
    lifts: [
      lift(1, 'Deadlift', 315, 5, '2026-12-15', { milestone: { kind: 'body_weight', value: 1.5 } }),
      lift(2, 'Squat', 230, 3, '2026-12-04', { milestone: { kind: 'plates', value: 2 } }),
    ],
  });
  show();
  expect(await rows()).toEqual(['Deadlift Yesterday 315 × 5', 'Squat Dec 4 230 × 3']);
  expect(screen.queryByText(/body weight|plates? a side/)).not.toBeInTheDocument();
});
