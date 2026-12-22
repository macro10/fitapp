import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import ExerciseDetailPage from '../ExerciseDetailPage';
import { NavigationProvider, useNav } from '../../../contexts/NavigationContext';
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

test('strength: headline, % table, PR history newest first, recent sessions', async () => {
  mockApi(benchRecords, benchSessions);
  renderAt('/exercises/1');
  expect(screen.getByRole('status')).toHaveTextContent('Loading');
  expect(await screen.findByTestId('best-e1rm')).toHaveTextContent('247 lb');
  expect(screen.getByRole('heading', { name: 'Bench Press' })).toBeInTheDocument();
  expect(screen.getByText(/9 × 190 lb · Nov 28/)).toBeInTheDocument();

  const rows = screen.getAllByTestId('percent-row');
  // exercise-page 01: one compact row (the full table is in the Stat Detail sheet), unit in the caption.
  expect(rows).toHaveLength(5);
  expect(rows[0]).toHaveTextContent('100%247');
  expect(rows[4]).toHaveTextContent('60%');

  fireEvent.click(screen.getByRole('button', { name: /^PR history \(\d+\)$/ })); // exercise-page 03: PR history sits behind its toggle
  const prs = screen.getAllByTestId('pr-row');
  expect(prs[0]).toHaveTextContent('Est. 1RM');
  expect(prs[0]).toHaveTextContent('Nov 28');
  expect(prs[0]).toHaveTextContent('247 lb · prev, previous best 240 lb');
  expect(prs[1]).toHaveTextContent('Heaviest');
  expect(prs[1]).toHaveTextContent('185 lb · prev, previous best 175 lb');

  const sessions = screen.getAllByTestId('session-row');
  expect(sessions[0]).toHaveTextContent('9 @ 190 · 8 · 8 @ 185 lb');
  expect(sessions[1]).toHaveTextContent('5 · 5 @ 80 kg (176.4 lb)');
  expect(screen.getByRole('img', { name: /^(Est\. 1RM|Distance), .+: \d+ sessions?/ })).toBeInTheDocument();
  expect(getExerciseRecords).toHaveBeenCalledWith(1, expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)); // today, for the 90-day window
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
    expect(screen.getAllByTestId('percent-row')[0]).toHaveTextContent('100%248');
    expect(screen.getByRole('img', { name: /^(Est\. 1RM|Distance), .+: \d+ sessions?/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^PR history \(\d+\)$/ }));
    const prs = screen.getAllByTestId('pr-row');
    expect(prs[0]).toHaveTextContent('Heaviest added');
    expect(prs[0]).toHaveTextContent('25 lb · prev, previous best 10 lb');
    expect(prs[1]).toHaveTextContent('Most reps');
    expect(prs[1]).toHaveTextContent('12 reps · prev, previous best 10 reps');
    const sessions = screen.getAllByTestId('session-row');
    expect(sessions[0]).toHaveTextContent('10 @ BW + 25 lb · 12 @ BW');
    expect(sessions[1]).toHaveTextContent('10 @ 195 lb'); // legacy row as logged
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

test('strength in kg: everything in the user unit, % table rounded to 0.5 kg', async () => {
  mockUnit = 'kg';
  mockApi(benchRecords, benchSessions);
  renderAt('/exercises/1');
  expect(await screen.findByTestId('best-e1rm')).toHaveTextContent('112 kg'); // 247 lb = 112.04 kg
  expect(screen.getAllByTestId('percent-row')[0]).toHaveTextContent('100%112');
  fireEvent.click(screen.getByRole('button', { name: /^PR history \(\d+\)$/ }));
  expect(screen.getAllByTestId('pr-row')[1]).toHaveTextContent('83.9 kg · prev, previous best 79.4 kg');
  expect(screen.getAllByTestId('session-row')[1]).toHaveTextContent('5 · 5 @ 80 kg');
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
  fireEvent.click(await screen.findByRole('button', { name: 'PR history (2)' }));
  const prs = screen.getAllByTestId('pr-row');
  expect(prs[0]).toHaveTextContent('Fastest pace');
  expect(prs[0]).toHaveTextContent('9:20/mi · prev, previous best 9:40/mi');
  expect(prs[1]).toHaveTextContent('Longest distance');
  expect(prs[1]).toHaveTextContent('3.5 mi · prev, previous best 3.1 mi');
  expect(screen.getByRole('heading', { name: 'Distance per workout' })).toBeInTheDocument();
  expect(screen.getByRole('img', { name: /^(Est\. 1RM|Distance), .+: \d+ sessions?/ })).toBeInTheDocument();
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
  expect(await screen.findByTestId('session-row')).toHaveTextContent('20 · 15');
  expect(screen.getByTestId('no-e1rm')).toBeInTheDocument();
  expect(screen.queryByTestId('best-e1rm')).not.toBeInTheDocument();
  expect(screen.queryByTestId('percent-row')).not.toBeInTheDocument();
  expect(screen.queryByRole('img', { name: /^(Est\. 1RM|Distance), .+: \d+ sessions?/ })).not.toBeInTheDocument();
  expect(screen.queryByTestId('empty-state')).not.toBeInTheDocument();
});

test('error state with Retry', async () => {
  getExerciseRecords.mockRejectedValueOnce(new Error('down')).mockResolvedValue(benchRecords);
  getExerciseHistory.mockResolvedValue(benchSessions);
  renderAt('/exercises/1');
  expect(await screen.findByText("Couldn't load this exercise")).toBeInTheDocument();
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

describe('layout (ui-polish 05)', () => {
  const before = (a, b) => expect(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

  test('How to waits for the data: not shown while loading', () => {
    getExerciseRecords.mockReturnValue(new Promise(() => {}));
    getExerciseHistory.mockReturnValue(new Promise(() => {}));
    renderAt('/exercises/8');
    expect(screen.getByRole('status')).toHaveTextContent('Loading');
    expect(screen.queryByRole('button', { name: 'How to' })).not.toBeInTheDocument();
  });

  test('never done: How to sits above the empty state', async () => {
    mockApi({ exercise_id: 8, best_e1rm: null, prs: [], series: [], series_unit: 'lb' }, []);
    renderAt('/exercises/8');
    const empty = await screen.findByTestId('empty-state');
    before(screen.getByRole('button', { name: 'How to' }), empty);
  });

  test('error: How to sits above the error block', async () => {
    getExerciseRecords.mockRejectedValue(new Error('down'));
    getExerciseHistory.mockResolvedValue([]);
    renderAt('/exercises/8');
    const heading = await screen.findByText("Couldn't load this exercise");
    before(screen.getByRole('button', { name: 'How to' }), heading);
  });

  const pr = (i, kind, value) => ({
    workout_id: 100 + i, date: `2026-10-${String(i + 1).padStart(2, '0')}T18:00:00Z`,
    workout_day: `2026-10-${String(i + 1).padStart(2, '0')}`, kind, value, previous_best: value - 5, unit: 'lb',
  });

  test('current best per record kind comes first, above How to, as stats with the label under the number', async () => {
    mockApi(benchRecords, benchSessions);
    renderAt('/exercises/1');
    const bests = await screen.findByRole('region', { name: 'Current bests' });
    const stats = within(bests).getAllByTestId('current-best');
    expect(stats.map((s) => s.textContent)).toEqual([
      expect.stringMatching(/^247 lbCurrent Est\. 1RM/),
      expect.stringMatching(/^185 lbHeaviest/),
    ]);
    expect(within(bests).getByTestId('best-e1rm')).toHaveTextContent('247 lb');
  });

  test('PR history is one newest-first timeline behind its toggle: hidden first, then all of it', async () => {
    const prs = [0, 1, 2, 3, 4, 5, 6].map((i) => pr(i, i % 2 ? 'heaviest' : 'e1rm', 200 + i));
    mockApi({ ...benchRecords, prs }, benchSessions);
    renderAt('/exercises/1');
    const toggle = await screen.findByRole('button', { name: 'PR history (7)' });
    expect(screen.queryByTestId('pr-row')).not.toBeInTheDocument();
    expect(screen.queryByText('Personal records')).not.toBeInTheDocument();
    fireEvent.click(toggle);
    const list = screen.getByRole('list', { name: 'PR history' });
    expect(within(list).getAllByTestId('pr-row')).toHaveLength(7);
    expect(within(list).getAllByTestId('pr-row')[0]).toHaveTextContent('206 lb');
    fireEvent.click(screen.getByRole('button', { name: 'Hide PR history' }));
    expect(screen.queryByTestId('pr-row')).not.toBeInTheDocument();
    // current bests: latest PR of each kind
    const stats = screen.getAllByTestId('current-best');
    expect(stats[1]).toHaveTextContent('205 lb');
  });

  test('sessions: one row per session, same-day sessions each dated', async () => {
    const sameDay = { ...benchSessions[1], id: 201, workout_id: 21, workout_day: '2026-11-28' };
    mockApi(benchRecords, [benchSessions[0], sameDay, benchSessions[1]]);
    renderAt('/exercises/1');
    const list = await screen.findByRole('list', { name: 'Recent sessions' });
    const rows = within(list).getAllByTestId('session-row');
    expect(rows).toHaveLength(3);
    expect(within(list).getAllByText('Nov 28')).toHaveLength(2);
  });

  test('percentages are a grid of cells, the chart label names its unit', async () => {
    mockApi(benchRecords, benchSessions);
    renderAt('/exercises/1');
    await screen.findByTestId('best-e1rm');
    expect(screen.getByTestId('percent-grid')).toHaveClass('flex', 'flex-wrap');
    expect(screen.getByRole('heading', { name: 'Est. 1RM per workout' })).toBeInTheDocument();
  });

  test('cardio: current bests are distance and pace, chart label in the distance unit', async () => {
    const records = {
      best_e1rm: null, series_unit: 'km',
      series: [{ workout_id: 1, date: '2026-11-10T18:00:00Z', workout_day: '2026-11-10', value: 5 }],
      prs: [
        { workout_id: 2, date: '2026-11-12T18:00:00Z', workout_day: '2026-11-12', kind: 'distance', value: 6, previous_best: 5, unit: 'km' },
        { workout_id: 3, date: '2026-11-14T18:00:00Z', workout_day: '2026-11-14', kind: 'pace', value: 300, previous_best: 320, unit: 'km' },
      ],
    };
    mockApi(records, [{ id: 1, workout_id: 3, workout_day: '2026-11-14', sets: 0, reps_per_set: [], weights_per_set: [], duration_sec: 1800, distance: 6, distance_unit: 'km' }]);
    renderAt('/exercises/7');
    const stats = await screen.findAllByTestId('current-best');
    expect(stats.map((s) => s.textContent)).toEqual([
      expect.stringMatching(/Fastest pace/), expect.stringMatching(/Longest distance/),
    ]);
    expect(screen.getByRole('heading', { name: 'Distance per workout' })).toBeInTheDocument();
  });
});

describe('tappable 03: records open their workout', () => {
  const hrefs = (region) => within(region).getAllByRole('link').map((a) => a.getAttribute('href'));
  test('PR rows open the workout they were set in, newest first', async () => {
    mockApi(benchRecords, benchSessions);
    renderAt('/exercises/1');
    await screen.findByTestId('best-e1rm');
    fireEvent.click(screen.getByRole('button', { name: /^PR history \(\d+\)$/ }));
    expect(hrefs(screen.getByRole('list', { name: 'PR history' }))).toEqual(['/workouts/30', '/workouts/20']);
  });
  test('Current bests: Heaviest opens its workout, Est. 1RM opens its Stat Detail sheet', async () => {
    mockApi(benchRecords, benchSessions);
    renderAt('/exercises/1');
    await screen.findByTestId('best-e1rm');
    const region = screen.getByRole('region', { name: 'Current bests' });
    expect(within(region).getByRole('button', { name: /^Current Est\. 1RM/ })).toHaveAttribute('aria-haspopup', 'dialog');
    expect(within(region).getByRole('link', { name: /Heaviest/ })).toHaveAttribute('href', '/workouts/20');
  });
  test('each record link is a Link Row / Link tile with a chevron (ADR 0010), not a hand-made stretched link', async () => {
    mockApi(benchRecords, benchSessions);
    renderAt('/exercises/1');
    await screen.findByTestId('best-e1rm');
    fireEvent.click(screen.getByRole('button', { name: /^PR history \(\d+\)$/ }));
    const items = [
      ...within(screen.getByRole('list', { name: 'Other bests' })).getAllByRole('listitem'),
      ...within(screen.getByRole('list', { name: 'PR history' })).getAllByRole('listitem'),
    ];
    expect(items).toHaveLength(3);
    for (const item of items) {
      // One link per item, holding its content (a tap anywhere opens it) and showing the chevron.
      const link = within(item).getByRole('link');
      expect(link).not.toBeEmptyDOMElement();
      expect(item.querySelector('[data-chevron]')).toBeInTheDocument();
    }
  });
});

test('tappable 03: PR row -> workout -> back lands on the exercise page', async () => {
  mockApi(benchRecords, benchSessions);
  const WorkoutStub = () => {
    const { back } = useNav();
    return <button type="button" onClick={() => back({ slide: false })}>workout back</button>;
  };
  render(
    <MemoryRouter initialEntries={['/exercises/1']}><NavigationProvider seed={false}>
      <Routes>
        <Route path="/exercises/:id" element={<ExerciseDetailPage />} />
        <Route path="/workouts/:id" element={<WorkoutStub />} />
      </Routes>
    </NavigationProvider></MemoryRouter>
  );
  await screen.findByTestId('best-e1rm');
  fireEvent.click(screen.getByRole('button', { name: /^PR history \(\d+\)$/ }));
  fireEvent.click(within(screen.getByRole('list', { name: 'PR history' })).getAllByRole('link')[0]);
  fireEvent.click(await screen.findByRole('button', { name: 'workout back' }));
  expect(await screen.findByTestId('best-e1rm')).toBeInTheDocument();
  // the history stays open, as it was left
  expect(screen.getByRole('list', { name: 'PR history' })).toBeInTheDocument();
});

describe('Current Est. 1RM (exercise-page 01)', () => {
  const allTimeBest = { value: 180, unit: 'lb', set: { weight: 150, reps: 6, weight_unit: 'lb' }, workout_id: 5, date: '2025-12-26T18:00:00Z', workout_day: '2025-12-26' };
  const recent = { value: 177, unit: 'lb', set: { weight: 140, reps: 8, weight_unit: 'lb' }, workout_id: 50, date: '2026-12-15T18:00:00Z', workout_day: '2026-12-15', basis: 'recent' };
  const stale = { ...benchRecords, best_e1rm: allTimeBest, current_e1rm: recent };
  const withNav = (path) =>
    render(
      <MemoryRouter initialEntries={[path]}><NavigationProvider seed={false}>
        <Routes>
          <Route path="/exercises/:id" element={<ExerciseDetailPage />} />
          <Route path="/workouts/:id" element={<div>workout</div>} />
        </Routes>
      </NavigationProvider></MemoryRouter>
    );

  test('headline is the current number, the all-time best a second line, percentages based on the current one', async () => {
    mockApi(stale, benchSessions);
    renderAt('/exercises/1');
    expect(await screen.findByTestId('best-e1rm')).toHaveTextContent('177 lb');
    expect(screen.getByTestId('all-time-e1rm')).toHaveTextContent('All-time 180 lb · Dec 2025');
    expect(screen.getAllByTestId('current-best')[0]).toHaveTextContent('8 × 140 lb');
    expect(screen.queryByText(/All-time best/)).not.toBeInTheDocument();
    const cells = screen.getAllByTestId('percent-row').map((c) => c.textContent);
    expect(cells).toEqual(['100%177', '90%159.5', '80%141.5', '70%124', '60%106']);
    expect(getExerciseRecords).toHaveBeenCalledWith(1, expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
  });

  test('current equals all-time: no second line, a quiet "All-time best" label', async () => {
    mockApi({ ...benchRecords, current_e1rm: { ...benchRecords.best_e1rm, basis: 'recent' } }, benchSessions);
    renderAt('/exercises/1');
    expect(await screen.findByTestId('best-e1rm')).toHaveTextContent('247 lb');
    expect(screen.queryByTestId('all-time-e1rm')).not.toBeInTheDocument();
    expect(screen.getByText(/All-time best/)).toBeInTheDocument();
  });

  test('nothing in the last 90 days: the latest session\'s number with "Last trained"', async () => {
    mockApi({ ...stale, current_e1rm: { ...recent, basis: 'latest', workout_day: '2026-03-01' } }, benchSessions);
    renderAt('/exercises/1');
    expect(await screen.findByTestId('best-e1rm')).toHaveTextContent('177 lb');
    expect(screen.getAllByTestId('current-best')[0]).toHaveTextContent(/Last trained Mar 1/);
  });

  test('kept data without current_e1rm: the best stands in', async () => {
    mockApi(benchRecords, benchSessions);
    renderAt('/exercises/1');
    expect(await screen.findByTestId('best-e1rm')).toHaveTextContent('247 lb');
    expect(screen.getAllByTestId('percent-row')[0]).toHaveTextContent('100%247');
  });

  test('tapping the headline opens the Stat Detail sheet: full table, rows to both workouts; closing returns', async () => {
    mockApi(stale, benchSessions);
    withNav('/exercises/1');
    const opener = await screen.findByRole('button', { name: /^Current Est\. 1RM, 177 lb/ });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(opener);
    const sheet = await screen.findByRole('dialog', { name: /^Current Est\. 1RM/ });
    const table = within(sheet).getAllByTestId('table-row').map((r) => r.textContent);
    expect(table).toHaveLength(11);
    expect(table[0]).toBe('100%177 lb');
    expect(table[10]).toBe('50%88.5 lb');
    expect(within(sheet).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/workouts/50', '/workouts/5']);
    expect(within(sheet).getByText(/last 90 days/)).toBeInTheDocument();
  });

  function NavBack() {
    const { back } = useNav();
    return <button type="button" onClick={() => back()}>Nav back</button>;
  }
  const withBack = () =>
    render(
      <MemoryRouter initialEntries={['/home', '/exercises/1']}><NavigationProvider seed={false}>
        <Routes>
          <Route path="/home" element={<div>home screen</div>} />
          <Route path="/exercises/:id" element={<><ExerciseDetailPage /><NavBack /></>} />
        </Routes>
      </NavigationProvider></MemoryRouter>
    );
  const headline = () => screen.getByRole('button', { name: /^Current Est\. 1RM, 177 lb/ });

  test('closing the sheet stays on the exercise page with focus back on the headline', async () => {
    mockApi(stale, benchSessions);
    withBack();
    (await screen.findByRole('button', { name: /^Current Est\. 1RM, 177 lb/ })).focus();
    fireEvent.click(headline());
    const sheet = await screen.findByRole('dialog', { name: /^Current Est\. 1RM/ });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(headline()).toHaveFocus());
    expect(screen.getByTestId('best-e1rm')).toHaveTextContent('177 lb');
    expect(screen.queryByText('home screen')).not.toBeInTheDocument();
    // the sheet left no history entry behind: one back leaves the page
    fireEvent.click(screen.getByRole('button', { name: 'Nav back' }));
    expect(await screen.findByText('home screen')).toBeInTheDocument();
  });

  test('back with the sheet open leaves the screen in one step (ADR 0009: a sheet is no back step)', async () => {
    mockApi(stale, benchSessions);
    withBack();
    fireEvent.click(await screen.findByRole('button', { name: /^Current Est\. 1RM, 177 lb/ }));
    await screen.findByRole('dialog', { name: /^Current Est\. 1RM/ });
    fireEvent.click(screen.getByRole('button', { name: 'Nav back', hidden: true }));
    expect(await screen.findByText('home screen')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('cardio has no Est. 1RM headline', async () => {
    mockApi({ exercise_id: 7, best_e1rm: null, current_e1rm: null, prs: [], series: [{ workout_id: 1, workout_day: '2026-11-01', value: 5 }], series_unit: 'km' }, []);
    renderAt('/exercises/7');
    await screen.findByRole('heading', { name: 'Distance per workout' });
    expect(screen.queryByRole('button', { name: /Current Est/ })).not.toBeInTheDocument();
    expect(screen.queryByTestId('percent-row')).not.toBeInTheDocument();
  });
});
