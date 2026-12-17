import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import ExerciseDetailPage from '../ExerciseDetailPage';
import PerformedExerciseList from '../../PerformedExerciseList';
import { getExerciseHistory, getExerciseRecords } from '../../../api';

// Recharts' ResponsiveContainer needs ResizeObserver (not in jsdom)
beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});

jest.mock('../../../api', () => ({
  getExerciseRecords: jest.fn(),
  getExerciseHistory: jest.fn(),
}));
let mockUnit = 'lb';
jest.mock('../../../contexts/PreferencesContext', () => ({ useWeightUnit: () => mockUnit }));
const bench = { id: 1, name: 'Bench Press', muscle_group: 'chest', category: 'strength' };
const run = { id: 7, name: 'Running', muscle_group: 'legs', category: 'cardio' };
const pushup = { id: 3, name: 'Push Up', muscle_group: 'chest', category: 'strength' };
const dip = { id: 4, name: 'Parallel Bar Dip', muscle_group: 'chest', category: 'strength', body_weight_share: 100 };
const dips = { id: 8, name: 'Ring Dips', muscle_group: 'chest', category: 'strength', body_weight_share: 70, has_how_to: true };
jest.mock('../../../contexts/ExerciseContext', () => ({
  useExercises: () => ({ exerciseMap: { 1: bench, 7: run, 3: pushup, 4: dip, 8: dips }, loadExercises: () => Promise.resolve() }),
}));

const benchRecords = {
  exercise_id: 1,
  best_e1rm: { value: 247, unit: 'lb', set: { weight: 190, reps: 9, weight_unit: 'lb' }, workout_id: 30, date: '2026-11-28T18:00:00Z', workout_day: '2026-11-28' },
  prs: [
    { workout_id: 20, date: '2026-11-20T18:00:00Z', workout_day: '2026-11-20', kind: 'heaviest', value: 185, previous_best: 175, unit: 'lb' },
    { workout_id: 30, date: '2026-11-28T18:00:00Z', workout_day: '2026-11-28', kind: 'e1rm', value: 247, previous_best: 240, unit: 'lb' },
  ],
  series: [
    { workout_id: 10, date: '2026-11-10T18:00:00Z', workout_day: '2026-11-10', value: 230 },
    { workout_id: 20, date: '2026-11-20T18:00:00Z', workout_day: '2026-11-20', value: 240 },
    { workout_id: 30, date: '2026-11-28T18:00:00Z', workout_day: '2026-11-28', value: 247 },
  ],
  series_unit: 'lb',
};
const benchSessions = [
  { id: 300, workout_id: 30, date: '2026-11-28T18:00:00Z', workout_day: '2026-11-28', sets: 3, reps_per_set: [9, 8, 8], weights_per_set: [190, 185, 185], weight_unit: 'lb' },
  { id: 200, workout_id: 20, date: '2026-11-20T18:00:00Z', workout_day: '2026-11-20', sets: 2, reps_per_set: [5, 5], weights_per_set: [80, 80], weight_unit: 'kg' },
];

const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={['/prev', path]} initialIndex={1}>
      <Routes>
        <Route path="/prev" element={<div>previous screen</div>} />
        <Route path="/" element={<div>home</div>} />
        <Route path="/exercises/:id" element={<ExerciseDetailPage />} />
      </Routes>
    </MemoryRouter>
  );

const mockApi = (records, sessions) => {
  getExerciseRecords.mockResolvedValue(records);
  getExerciseHistory.mockResolvedValue(sessions);
};

beforeEach(() => {
  mockUnit = 'lb';
  getExerciseRecords.mockReset();
  getExerciseHistory.mockReset();
});

test('strength: headline, % table, PR list newest first, recent sessions', async () => {
  mockApi(benchRecords, benchSessions);
  renderAt('/exercises/1');
  expect(screen.getByRole('status')).toHaveTextContent('Loading');
  expect(await screen.findByTestId('best-e1rm')).toHaveTextContent('247 lb');
  expect(screen.getByRole('heading', { name: 'Bench Press' })).toBeInTheDocument();
  expect(screen.getByText(/9 × 190 lb · Nov 28/)).toBeInTheDocument();

  const rows = screen.getAllByTestId('percent-row');
  expect(rows).toHaveLength(11);
  expect(rows[0]).toHaveTextContent('100%245 lb');
  expect(rows[10]).toHaveTextContent('50%125 lb');

  const prs = screen.getAllByTestId('pr-row');
  expect(prs[0]).toHaveTextContent('Est. 1RM');
  expect(prs[0]).toHaveTextContent('Nov 28');
  expect(prs[0]).toHaveTextContent('247 lb · prev 240 lb');
  expect(prs[1]).toHaveTextContent('Heaviest');
  expect(prs[1]).toHaveTextContent('185 lb · prev 175 lb');

  const sessions = screen.getAllByTestId('session-row');
  expect(sessions[0]).toHaveTextContent('1 × 9 @ 190 lb, 2 × 8 @ 185 lb');
  expect(sessions[1]).toHaveTextContent('2 × 5 @ 176.4 lb');
  expect(screen.getByTestId('progress-chart')).toBeInTheDocument();
  expect(getExerciseRecords).toHaveBeenCalledWith(1);
});

describe('bodyweight exercise', () => {
  const dipRecords = {
    exercise_id: 4,
    best_e1rm: {
      value: 248, unit: 'lb', workout_id: 30, date: '2026-11-28T18:00:00Z', workout_day: '2026-11-28',
      set: { weight: 25, reps: 10, weight_unit: 'lb', body_weight_share: 100, body_weight_used: 161, body_weight_used_unit: 'lb' },
    },
    prs: [
      { workout_id: 30, date: '2026-11-28T18:00:00Z', workout_day: '2026-11-28', kind: 'reps', value: 12, previous_best: 10, unit: 'reps' },
      { workout_id: 30, date: '2026-11-28T18:00:00Z', workout_day: '2026-11-28', kind: 'added', value: 25, previous_best: 10, unit: 'lb' },
    ],
    series: [{ workout_id: 20, date: '2026-11-20T18:00:00Z', workout_day: '2026-11-20', value: 230 }, { workout_id: 30, date: '2026-11-28T18:00:00Z', workout_day: '2026-11-28', value: 248 }],
    series_unit: 'lb',
  };
  const dipSessions = [
    { id: 300, workout_id: 30, date: '2026-11-28T18:00:00Z', workout_day: '2026-11-28', sets: 2, reps_per_set: [10, 12], weights_per_set: [25, 0], weight_unit: 'lb', body_weight_used: 161, body_weight_used_unit: 'lb' },
    { id: 100, workout_id: 10, date: '2026-11-01T18:00:00Z', workout_day: '2026-11-01', sets: 1, reps_per_set: [10], weights_per_set: [195], weight_unit: 'lb', body_weight_used: null, body_weight_used_unit: null },
  ];

  test('best set in BW format with its load, % table on load, BW sessions, bodyweight PR labels', async () => {
    mockApi(dipRecords, dipSessions);
    renderAt('/exercises/4');
    expect(await screen.findByTestId('best-e1rm')).toHaveTextContent('248 lb');
    expect(screen.getByText(/10 × BW \+ 25 lb \(load 186 lb\) · Nov 28/)).toBeInTheDocument();
    expect(screen.getAllByTestId('percent-row')[0]).toHaveTextContent('100%250 lb');
    expect(screen.getByTestId('progress-chart')).toBeInTheDocument();
    const prs = screen.getAllByTestId('pr-row');
    expect(prs[0]).toHaveTextContent('Heaviest added');
    expect(prs[0]).toHaveTextContent('25 lb · prev 10 lb');
    expect(prs[1]).toHaveTextContent('Most reps');
    expect(prs[1]).toHaveTextContent('12 reps · prev 10 reps');
    const sessions = screen.getAllByTestId('session-row');
    expect(sessions[0]).toHaveTextContent('1 × 10 @ BW + 25 lb, 1 × 12 @ BW');
    expect(sessions[1]).toHaveTextContent('1 × 10 @ 195 lb'); // legacy row as logged
  });

  test('only high-rep sets: no-1RM hint without "weighted"', async () => {
    mockApi({ ...dipRecords, best_e1rm: null, series: [] }, dipSessions);
    renderAt('/exercises/4');
    expect(await screen.findByTestId('no-e1rm')).toHaveTextContent('No estimated 1RM yet: it needs a set of 1–12 reps.');
  });

  test('in kg: added weight and load in the preference', async () => {
    mockUnit = 'kg';
    mockApi(dipRecords, dipSessions);
    renderAt('/exercises/4');
    expect(await screen.findByText(/10 × BW \+ 11\.3 kg \(load 84\.4 kg\)/)).toBeInTheDocument();
  });

  test('best set without a Body Weight Used: logged weight, no load', async () => {
    mockApi({ ...dipRecords, best_e1rm: { ...dipRecords.best_e1rm, set: { weight: 195, reps: 10, weight_unit: 'lb', body_weight_share: null, body_weight_used: null, body_weight_used_unit: null } } }, dipSessions);
    renderAt('/exercises/4');
    expect(await screen.findByText(/^10 × 195 lb · Nov 28$/)).toBeInTheDocument();
  });
});

test('strength in kg: everything in the user unit, % table rounded to 2.5 kg', async () => {
  mockUnit = 'kg';
  mockApi(benchRecords, benchSessions);
  renderAt('/exercises/1');
  expect(await screen.findByTestId('best-e1rm')).toHaveTextContent('112 kg'); // 247 lb = 112.04 kg
  expect(screen.getAllByTestId('percent-row')[0]).toHaveTextContent('100%112.5 kg');
  expect(screen.getAllByTestId('pr-row')[1]).toHaveTextContent('83.9 kg · prev 79.4 kg');
  expect(screen.getAllByTestId('session-row')[1]).toHaveTextContent('2 × 5 @ 80 kg');
});

test('cardio: distance/pace PRs, distance chart, sessions, no % table', async () => {
  mockApi(
    {
      exercise_id: 7,
      best_e1rm: null,
      prs: [
        { workout_id: 40, date: '2026-11-15T18:00:00Z', workout_day: '2026-11-15', kind: 'distance', value: 3.5, previous_best: 3.1, unit: 'mi' },
        { workout_id: 41, date: '2026-11-22T18:00:00Z', workout_day: '2026-11-22', kind: 'pace', value: 560, previous_best: 580, unit: 'mi' },
      ],
      series: [
        { workout_id: 39, date: '2026-11-08T18:00:00Z', workout_day: '2026-11-08', value: 5 },
        { workout_id: 40, date: '2026-11-15T18:00:00Z', workout_day: '2026-11-15', value: 5.63 },
      ],
      series_unit: 'km',
    },
    [{ id: 410, workout_id: 41, date: '2026-11-22T18:00:00Z', workout_day: '2026-11-22', sets: 0, reps_per_set: [], weights_per_set: [], duration_sec: 1680, distance: 3, distance_unit: 'mi', weight_unit: null }]
  );
  renderAt('/exercises/7');
  const prs = await screen.findAllByTestId('pr-row');
  expect(prs[0]).toHaveTextContent('Fastest pace');
  expect(prs[0]).toHaveTextContent('9:20/mi · prev 9:40/mi');
  expect(prs[1]).toHaveTextContent('Longest distance');
  expect(prs[1]).toHaveTextContent('3.5 mi · prev 3.1 mi');
  expect(screen.getByText('Distance per workout')).toBeInTheDocument();
  expect(screen.getByTestId('progress-chart')).toBeInTheDocument();
  expect(screen.getAllByTestId('session-row')[0]).toHaveTextContent('28:00');
  expect(screen.queryByTestId('percent-row')).not.toBeInTheDocument();
  expect(screen.queryByTestId('best-e1rm')).not.toBeInTheDocument();
});

test('never done: empty state', async () => {
  mockApi({ exercise_id: 1, best_e1rm: null, prs: [], series: [], series_unit: 'lb' }, []);
  renderAt('/exercises/1');
  expect(await screen.findByTestId('empty-state')).toHaveTextContent('No sessions yet');
  expect(screen.queryByTestId('session-row')).not.toBeInTheDocument();
});

test('done but no eligible set: sessions only, no headline, % table or chart', async () => {
  mockApi(
    { exercise_id: 3, best_e1rm: null, prs: [], series: [], series_unit: 'lb' },
    [{ id: 1, workout_id: 5, date: '2026-11-28T18:00:00Z', workout_day: '2026-11-28', sets: 2, reps_per_set: [20, 15], weights_per_set: [0, 0], weight_unit: 'lb' }]
  );
  renderAt('/exercises/3');
  expect(await screen.findByTestId('session-row')).toHaveTextContent('1 × 20, 1 × 15');
  expect(screen.getByTestId('no-e1rm')).toBeInTheDocument();
  expect(screen.queryByTestId('best-e1rm')).not.toBeInTheDocument();
  expect(screen.queryByTestId('percent-row')).not.toBeInTheDocument();
  expect(screen.queryByTestId('progress-chart')).not.toBeInTheDocument();
  expect(screen.queryByTestId('empty-state')).not.toBeInTheDocument();
});

test('error state with Retry', async () => {
  getExerciseRecords.mockRejectedValueOnce(new Error('down')).mockResolvedValue(benchRecords);
  getExerciseHistory.mockResolvedValue(benchSessions);
  renderAt('/exercises/1');
  expect(await screen.findByText('Couldn’t load this exercise')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByTestId('best-e1rm')).toHaveTextContent('247 lb');
});

test('unknown exercise (404): not found, no Retry', async () => {
  getExerciseRecords.mockRejectedValue({ response: { status: 404 } });
  getExerciseHistory.mockRejectedValue({ response: { status: 404 } });
  renderAt('/exercises/99');
  expect(await screen.findByText('Exercise not found.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
});

test('back returns to the previous screen', async () => {
  mockApi(benchRecords, benchSessions);
  renderAt('/exercises/1');
  await screen.findByTestId('best-e1rm');
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('previous screen')).toBeInTheDocument();
});

test('opened by tapping an exercise name in a workout', async () => {
  mockApi(benchRecords, benchSessions);
  const workout = {
    id: 30,
    performed_exercises: [{ id: 300, exercise: bench, sets: 1, reps_per_set: [9], weights_per_set: [190], weight_unit: 'lb' }],
  };
  render(
    <MemoryRouter initialEntries={['/workouts/30']}>
      <Routes>
        <Route path="/workouts/30" element={<PerformedExerciseList workout={workout} exerciseMap={{}} />} />
        <Route path="/exercises/:id" element={<ExerciseDetailPage />} />
      </Routes>
    </MemoryRouter>
  );
  fireEvent.click(within(screen.getByRole('list', { name: 'Exercises' })).getByRole('link', { name: 'Bench Press' }));
  expect(await screen.findByTestId('best-e1rm')).toHaveTextContent('247 lb');
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByRole('link', { name: 'Bench Press' })).toBeInTheDocument();
});

test('bodyweight exercise: header shows the share figure and "70% of body weight"', async () => {
  mockApi({ exercise_id: 8, best_e1rm: null, prs: [], series: [], series_unit: 'lb' }, []);
  renderAt('/exercises/8');
  await screen.findByTestId('empty-state');
  const header = screen.getByTestId('body-share-header');
  expect(within(header).getByText('70% of body weight')).toBeInTheDocument();
  expect(within(header).getByText('Bodyweight exercise · like push-ups')).toBeInTheDocument();
  const figure = within(header).getByTestId('body-share-figure');
  expect(within(figure).getByTestId('body-share-fill')).toHaveStyle({ height: '70%' });
});

test('plain strength and cardio exercises have no share figure', async () => {
  mockApi({ exercise_id: 1, best_e1rm: null, prs: [], series: [], series_unit: 'lb' }, []);
  const { unmount } = renderAt('/exercises/1');
  await screen.findByTestId('empty-state');
  expect(screen.queryByTestId('body-share-figure')).not.toBeInTheDocument();
  expect(screen.queryByText(/of body weight/)).not.toBeInTheDocument();
  unmount();
  mockApi({ exercise_id: 7, best_e1rm: null, prs: [], series: [], series_unit: 'km' }, []);
  renderAt('/exercises/7');
  await screen.findByTestId('empty-state');
  expect(screen.queryByTestId('body-share-figure')).not.toBeInTheDocument();
});

test('the How to section is there before the first session, and only with content', async () => {
  mockApi({ exercise_id: 8, best_e1rm: null, prs: [], series: [], series_unit: 'lb' }, []);
  const { unmount } = renderAt('/exercises/8');
  await screen.findByTestId('empty-state');
  expect(screen.getByRole('button', { name: 'How to' })).toBeInTheDocument();
  unmount();
  renderAt('/exercises/1');
  await screen.findByTestId('empty-state');
  expect(screen.queryByRole('button', { name: 'How to' })).not.toBeInTheDocument();
});
