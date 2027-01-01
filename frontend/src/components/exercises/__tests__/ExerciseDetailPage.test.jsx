import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import ExerciseDetailPage from '../ExerciseDetailPage';
import { NavigationProvider, useNav } from '../../../contexts/NavigationContext';
import PerformedExerciseList from '../../PerformedExerciseList';
import { getExerciseHistory, getExerciseRecords } from '../../../api';

// dates are worded against today's year
beforeEach(() => jest.useFakeTimers().setSystemTime(new Date(2026, 11, 20, 12)));
afterEach(() => jest.useRealTimers());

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

// goal-scopes 02: the Est. 1RM, its percentages and the PR history sit one tap deeper, behind the rows of the More card
const moreCard = () => within(screen.getByRole('region', { name: 'More' }));
// card-text 04: set, dates and PR history live in the Stat Detail sheet behind that row (needs the navigation)
const renderNav = (path) =>
  render(
    <MemoryRouter initialEntries={['/prev', path]} initialIndex={1}><NavigationProvider>
      <Routes>
        <Route path="/prev" element={<div>previous screen</div>} />
        <Route path="/workouts/:id" element={<div>workout</div>} />
        <Route path="/exercises/:id" element={<ExerciseDetailPage />} />
      </Routes>
    </NavigationProvider></MemoryRouter>
  );
const openE1rmSheet = async () => {
  fireEvent.click(await screen.findByRole('button', { name: /^Est\. 1RM and percentages/ }));
  return screen.findByRole('dialog', { name: /^Est\. 1RM/ });
};
// The PR history sheet, opened by its row in the Est. 1RM sheet (calmer-screens 04: the list is no longer inside that sheet)
const openPrHistory = async (sheet) => {
  fireEvent.click(within(sheet).getByRole('button', { name: /^PR history/ }));
  return screen.findByRole('dialog', { name: /^PR history/ });
};
const showEvery5 = (sheet) => fireEvent.click(within(sheet).getByRole('button', { name: 'Show every 5%' }));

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
  renderNav('/exercises/1');
  expect(screen.getByRole('status')).toHaveTextContent('Loading');
  expect(await screen.findByTestId('best-e1rm')).toHaveTextContent('247 lb');
  expect(screen.getByText('Bench Press')).toBeInTheDocument();
  // card-text 04: no set/date note on the page; goal-scopes 02: one PR history row on the More card, percentages in the sheet
  expect(screen.queryByText(/9 × 190 lb · Nov 28/)).not.toBeInTheDocument();
  expect(moreCard().getByRole('button', { name: 'Est. 1RM and percentages, 247 lb' })).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: /^PR history/ })).toHaveLength(1);
  expect(moreCard().getByRole('button', { name: 'PR history, 2' })).toBeInTheDocument();
  expect(screen.queryByTestId('percent-row')).not.toBeInTheDocument();

  const sessions = screen.getAllByTestId('session-row');
  expect(sessions[0]).toHaveTextContent('9 @ 190 · 8 · 8 @ 185');
  expect(sessions[1]).toHaveTextContent('2 × 5 @ 176.4'); // logged in kg, shown in the Weight Unit of the header
  expect(screen.getByRole('img', { name: /^(Best set|Reps|Load|Distance), .+: \d+ sessions?/ })).toBeInTheDocument();
  expect(getExerciseRecords).toHaveBeenCalledWith(1, expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)); // today, for the 90-day window

  // the sheet behind the headline: set + date, the full 100-50% table, PR history newest first with what each beat
  const sheet = await openE1rmSheet();
  const links = sheet.querySelector('[data-section="links"]');
  expect(links).toHaveTextContent(/9 × 190 lb/);
  expect(links).toHaveTextContent('Nov 28');
  expect(within(sheet).getAllByTestId('table-row').map((r) => r.textContent.slice(0, 4))).toEqual(['100%', '90%2', '80%1', '70%1', '60%1', '50%1']);
  showEvery5(sheet);
  const table = within(sheet).getAllByTestId('table-row');
  expect(table).toHaveLength(11);
  expect(table[0]).toHaveTextContent(/^100%247( lb)?$/);
  expect(table[10]).toHaveTextContent(/^50%/);
  expect(within(sheet).queryByRole('heading', { name: 'PR history' })).not.toBeInTheDocument(); // one tap away, in its own sheet
  const prs = within(await openPrHistory(sheet)).getAllByTestId('session-row');
  expect(prs[0]).toHaveTextContent('Nov 28');
  expect(prs[0]).toHaveTextContent('247 lb');
  expect(prs[0]).toHaveTextContent('Est. 1RM · prev 240 lb');
  expect(prs[1]).toHaveTextContent('185 lb');
  expect(prs[1]).toHaveTextContent('Heaviest · prev 175 lb');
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
    renderNav('/exercises/4');
    expect(await screen.findByTestId('best-e1rm')).toHaveTextContent('248 lb');
    expect(screen.queryByTestId('percent-row')).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: /^(Best set|Reps|Load|Distance), .+: \d+ sessions?/ })).toBeInTheDocument();
    // the best set and the PR history are in the sheet, not on the card
    expect(screen.queryByText(/10 × BW \+ 25 lb \(load 186 lb\)/)).not.toBeInTheDocument();
    const sheet = await openE1rmSheet();
    expect(sheet).toHaveTextContent(/10 × BW \+ 25 lb \(load 186 lb\)/);
    expect(sheet).toHaveTextContent('Nov 28');
    expect(within(sheet).getAllByTestId('table-row')[0]).toHaveTextContent(/^100%248( lb)?$/);
    expect(within(sheet).getAllByTestId('table-row')[1]).toHaveTextContent(/^90%223/); // % table on the load
    const prs = within(await openPrHistory(sheet)).getAllByRole('listitem');
    expect(prs[0]).toHaveTextContent('Heaviest added · prev 10 lb');
    expect(prs[0]).toHaveTextContent('Heaviest added · previous best 10 lb'); // what screen readers hear
    expect(prs[0]).toHaveTextContent('25 lb');
    expect(prs[1]).toHaveTextContent('Most reps · prev 10 reps');
    expect(prs[1]).toHaveTextContent('Most reps · previous best 10 reps');
    expect(prs[1]).toHaveTextContent('12 reps');
    const sessions = screen.getAllByTestId('session-row');
    expect(sessions[0]).toHaveTextContent('10 @ BW + 25 · 12 @ BW');
    expect(sessions[1]).toHaveTextContent('10 @ 195'); // legacy row as logged
  });

  test('only high-rep sets: no-1RM hint without "weighted"', async () => {
    mockApi({ ...dipRecords, best_e1rm: null, series: [] }, dipSessions);
    renderAt('/exercises/4');
    expect(await screen.findByTestId('no-e1rm')).toHaveTextContent('No estimated 1RM yet: it needs a set of 1–12 reps.');
  });

  test('in kg: added weight and load in the preference', async () => {
    mockUnit = 'kg';
    mockApi(dipRecords, dipSessions);
    renderNav('/exercises/4');
    expect(await openE1rmSheet()).toHaveTextContent(/10 × BW \+ 11\.3 kg \(load 84\.4 kg\)/);
  });

  test('best set without a Body Weight Used: logged weight, no load', async () => {
    mockApi({ ...dipRecords, best_e1rm: { ...dipRecords.best_e1rm, set: { weight: 195, reps: 10, weight_unit: 'lb', body_weight_share: null, body_weight_used: null, body_weight_used_unit: null } } }, dipSessions);
    renderNav('/exercises/4');
    const sheet = await openE1rmSheet();
    expect(sheet).toHaveTextContent(/10 × 195 lb/);
    expect(sheet).not.toHaveTextContent(/load/);
    expect(sheet).toHaveTextContent('Nov 28');
  });
});

test('strength in kg: everything in the user unit, % table rounded to 0.5 kg', async () => {
  mockUnit = 'kg';
  mockApi(benchRecords, benchSessions);
  renderNav('/exercises/1');
  expect(await screen.findByTestId('best-e1rm')).toHaveTextContent('112 kg'); // 247 lb = 112.04 kg
  expect(moreCard().getByRole('button', { name: 'Est. 1RM and percentages, 112 kg' })).toBeInTheDocument();
  expect(screen.getAllByTestId('session-row')[1]).toHaveTextContent('2 × 5 @ 80');
  const sheet = await openE1rmSheet();
  expect(within(sheet).getAllByTestId('table-row')[0]).toHaveTextContent(/^100%112/);
  expect(within(sheet).getAllByTestId('table-row')[1]).toHaveTextContent(/^90%101/); // rounded to 0.5 kg
  const heaviest = within(await openPrHistory(sheet)).getAllByTestId('session-row')[1];
  expect(heaviest).toHaveTextContent('83.9 kg');
  expect(heaviest).toHaveTextContent('Heaviest · prev 79.4 kg');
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
  renderNav('/exercises/7');
  // no Est. 1RM headline: the "PR history" row opens the sheet
  fireEvent.click(await screen.findByRole('button', { name: 'PR history, 2' }));
  const prSheet = await screen.findByRole('dialog', { name: /^PR history/ });
  const prs = within(prSheet).getAllByTestId('session-row');
  expect(prs[0]).toHaveTextContent('9:20/mi');
  expect(prs[0]).toHaveTextContent('Fastest pace · prev 9:40/mi');
  expect(prs[1]).toHaveTextContent('3.5 mi');
  expect(prs[1]).toHaveTextContent('Longest distance · prev 3.1 mi');
  for (const row of prs) expect(row.querySelector('[data-chevron]')).toBeInTheDocument();
  fireEvent.keyDown(prSheet, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(screen.getByRole('heading', { name: 'Distance per workout' })).toBeInTheDocument();
  expect(screen.getByRole('img', { name: /^(Best set|Reps|Load|Distance), .+: \d+ sessions?/ })).toBeInTheDocument();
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

test('done but no eligible set: the explanation and the sessions, no headline or % table (the best-set chart may show)', async () => {
  mockApi(
    { exercise_id: 3, best_e1rm: null, prs: [], series: [], series_unit: 'lb' },
    [{ id: 1, workout_id: 5, date: '2026-11-28T18:00:00Z', workout_day: '2026-11-28', sets: 2, reps_per_set: [20, 15], weights_per_set: [0, 0], weight_unit: 'lb' }]
  );
  renderAt('/exercises/3');
  expect(await screen.findByTestId('session-row')).toHaveTextContent('20 · 15');
  expect(screen.getByTestId('no-e1rm')).toBeInTheDocument();
  expect(screen.queryByTestId('best-e1rm')).not.toBeInTheDocument();
  expect(screen.queryByTestId('percent-row')).not.toBeInTheDocument();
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

  test('the bests sit behind the More card: the Est. 1RM on its row, the best of the other kinds in PR history', async () => {
    mockApi(benchRecords, benchSessions);
    renderNav('/exercises/1');
    await screen.findByTestId('best-e1rm');
    expect(screen.queryByRole('region', { name: 'Current bests' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('current-best')).not.toBeInTheDocument();
    const row = moreCard().getByRole('button', { name: 'Est. 1RM and percentages, 247 lb' });
    expect(within(row).getByTestId('best-e1rm')).toHaveTextContent('247 lb');
    fireEvent.click(moreCard().getByRole('button', { name: 'PR history, 2' }));
    const rows = within(await screen.findByRole('dialog', { name: /^PR history/ })).getAllByRole('listitem');
    expect(rows[1]).toHaveTextContent('Heaviest');
    expect(rows[1]).toHaveTextContent('185 lb');
  });

  test('PR history is one newest-first timeline in its sheet: one row for it on the More card, the list not on the page, all of it there', async () => {
    const prs = [0, 1, 2, 3, 4, 5, 6].map((i) => pr(i, i % 2 ? 'heaviest' : 'e1rm', 200 + i));
    mockApi({ ...benchRecords, prs }, benchSessions);
    renderNav('/exercises/1');
    await screen.findByTestId('best-e1rm');
    expect(screen.getAllByRole('button', { name: /PR history/ })).toHaveLength(1);
    expect(moreCard().getByRole('button', { name: 'PR history, 7' })).toBeInTheDocument();
    expect(screen.queryByText('Personal records')).not.toBeInTheDocument();
    expect(screen.getAllByTestId('session-row')).toHaveLength(benchSessions.length); // sessions only: no PR rows on the page
    expect(screen.queryByText(/prev 20\d lb/)).not.toBeInTheDocument();
    const sheet = await openE1rmSheet();
    expect(within(sheet).queryByTestId('session-row')).not.toBeInTheDocument();
    const rows = within(await openPrHistory(sheet)).getAllByRole('listitem');
    expect(rows).toHaveLength(7);
    expect(rows[0]).toHaveTextContent('206 lb');
    expect(rows[6]).toHaveTextContent('200 lb');
    // the current best of the other kind is the newest row of that kind
    expect(rows[1]).toHaveTextContent('Heaviest');
    expect(rows[1]).toHaveTextContent('205 lb');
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

  test('no percentages on the page (they are in the Est. 1RM sheet); the chart label names its unit', async () => {
    mockApi(benchRecords, benchSessions);
    renderAt('/exercises/1');
    await screen.findByTestId('best-e1rm');
    expect(screen.queryByTestId('percent-grid')).not.toBeInTheDocument();
    expect(screen.queryByTestId('percent-row')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Best set per session' })).toBeInTheDocument();
  });

  test('cardio: the bests are distance and pace, in PR history; chart label in the distance unit', async () => {
    const records = {
      best_e1rm: null, series_unit: 'km',
      series: [{ workout_id: 1, date: '2026-11-10T18:00:00Z', workout_day: '2026-11-10', value: 5 }],
      prs: [
        { workout_id: 2, date: '2026-11-12T18:00:00Z', workout_day: '2026-11-12', kind: 'distance', value: 6, previous_best: 5, unit: 'km' },
        { workout_id: 3, date: '2026-11-14T18:00:00Z', workout_day: '2026-11-14', kind: 'pace', value: 300, previous_best: 320, unit: 'km' },
      ],
    };
    mockApi(records, [{ id: 1, workout_id: 3, workout_day: '2026-11-14', sets: 0, reps_per_set: [], weights_per_set: [], duration_sec: 1800, distance: 6, distance_unit: 'km' }]);
    renderNav('/exercises/7');
    await screen.findByRole('region', { name: 'More' });
    fireEvent.click(moreCard().getByRole('button', { name: 'PR history, 2' }));
    const rows = within(await screen.findByRole('dialog', { name: /^PR history/ })).getAllByRole('listitem');
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringMatching(/Fastest pace/), expect.stringMatching(/Longest distance/),
    ]);
    expect(rows[0]).toHaveTextContent('5:00/km');
    expect(rows[1]).toHaveTextContent('6 km');
    expect(screen.queryByTestId('current-best')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Distance per workout', hidden: true })).toBeInTheDocument(); // behind the open sheet
  });
});

describe('tappable 03: records open their workout', () => {
  const hrefs = (region) => within(region).getAllByRole('link').map((a) => a.getAttribute('href'));
  test('PR rows open the workout they were set in, newest first', async () => {
    mockApi(benchRecords, benchSessions);
    renderNav('/exercises/1');
    const sheet = await openE1rmSheet();
    expect(hrefs(await openPrHistory(sheet))).toEqual(['/workouts/30', '/workouts/20']);
  });
  test('More card: Est. 1RM opens its Stat Detail sheet; Heaviest opens its workout from PR history', async () => {
    mockApi(benchRecords, benchSessions);
    renderNav('/exercises/1');
    await screen.findByTestId('best-e1rm');
    expect(moreCard().getByRole('button', { name: /^Est\. 1RM and percentages/ })).toHaveAttribute('aria-haspopup', 'dialog');
    const prRow = moreCard().getByRole('button', { name: 'PR history, 2' });
    expect(prRow).toHaveAttribute('aria-haspopup', 'dialog');
    fireEvent.click(prRow);
    const heaviest = within(await screen.findByRole('dialog', { name: /^PR history/ })).getAllByRole('listitem')[1];
    expect(heaviest).toHaveTextContent('Heaviest');
    expect(within(heaviest).getByRole('link')).toHaveAttribute('href', '/workouts/20');
  });
  test('each record link is a Link Row with a chevron (ADR 0010), not a hand-made stretched link', async () => {
    mockApi(benchRecords, benchSessions);
    renderNav('/exercises/1');
    const prSheet = await openPrHistory(await openE1rmSheet());
    expect(screen.queryByRole('list', { name: 'Other bests', hidden: true })).not.toBeInTheDocument(); // goal-scopes 02: all records are in the sheet
    const items = within(prSheet).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    for (const item of items) {
      // One link per item, holding its content (a tap anywhere opens it) and showing the chevron.
      const link = within(item).getByRole('link', { hidden: true });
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
  fireEvent.click(within(await openPrHistory(await openE1rmSheet())).getAllByRole('link')[0]);
  fireEvent.click(await screen.findByRole('button', { name: 'workout back' }));
  expect(await screen.findByTestId('best-e1rm')).toBeInTheDocument();
  // the sheet with the history is open again, as it was left
  expect(await screen.findByRole('dialog', { name: /^PR history/ })).toBeInTheDocument();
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

  test('the More row is the current number, the all-time best is in its sheet, percentages based on the current one', async () => {
    mockApi(stale, benchSessions);
    renderNav('/exercises/1');
    expect(await screen.findByTestId('best-e1rm')).toHaveTextContent('177 lb');
    // set, dates and the all-time number are in the sheet
    const row = moreCard().getByRole('button', { name: 'Est. 1RM and percentages, 177 lb' });
    expect(row).not.toHaveTextContent(/8 × 140 lb|Dec|180/);
    expect(screen.queryByText(/All-time best/)).not.toBeInTheDocument();
    expect(screen.queryByTestId('percent-row')).not.toBeInTheDocument();
    expect(getExerciseRecords).toHaveBeenCalledWith(1, expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
    const sheet = await openE1rmSheet();
    expect(sheet).toHaveTextContent('All-time 180 lb');
    const cells = within(sheet).getAllByTestId('table-row').map((r) => r.textContent.replace(/\s*lb$/, ''));
    expect(cells).toEqual(['100%177', '90%159.5', '80%141.5', '70%124', '60%106', '50%88.5']);
  });

  test('current equals all-time: no all-time value on the page; the sheet has one "Best set" row and no all-time', async () => {
    mockApi({ ...benchRecords, current_e1rm: { ...benchRecords.best_e1rm, basis: 'recent' } }, benchSessions);
    renderNav('/exercises/1');
    expect(await screen.findByTestId('best-e1rm')).toHaveTextContent('247 lb');
    expect(screen.queryByTestId('all-time-e1rm')).not.toBeInTheDocument();
    expect(screen.queryByText(/All-time/)).not.toBeInTheDocument();
    expect(moreCard().getByRole('button', { name: 'Est. 1RM and percentages, 247 lb' })).toBeInTheDocument();
    const sheet = await openE1rmSheet();
    expect(within(sheet).getByRole('link', { name: 'Best set, 9 × 190 lb, Nov 28' })).toHaveAttribute('href', '/workouts/30');
    expect(sheet).not.toHaveTextContent(/All-time/);
  });

  test('nothing in the last 90 days: the latest session\'s number with "Last trained"', async () => {
    mockApi({ ...stale, current_e1rm: { ...recent, basis: 'latest', workout_day: '2026-03-01' } }, benchSessions);
    renderNav('/exercises/1');
    expect(await screen.findByTestId('best-e1rm')).toHaveTextContent('177 lb');
    expect(moreCard().getByRole('button', { name: 'Est. 1RM and percentages, 177 lb' })).not.toHaveTextContent(/Last trained/);
    const sheet = await openE1rmSheet();
    expect(within(sheet).getByRole('link', { name: 'Last trained, 8 × 140 lb, Mar 1' })).toBeInTheDocument();
    expect(sheet).toHaveTextContent('All-time 180 lb');
    // the explanation waits behind the info button
    expect(sheet).not.toHaveTextContent(/Nothing logged in the last 90 days/);
    const info = within(sheet).getByRole('button', { name: 'What this number means' });
    expect(info).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(info);
    expect(info).toHaveAttribute('aria-expanded', 'true');
    expect(sheet).toHaveTextContent(/Nothing logged in the last 90 days/);
  });

  test('kept data without current_e1rm: the best stands in', async () => {
    mockApi(benchRecords, benchSessions);
    renderNav('/exercises/1');
    expect(await screen.findByTestId('best-e1rm')).toHaveTextContent('247 lb');
    expect(within(await openE1rmSheet()).getAllByTestId('table-row')[1]).toHaveTextContent(/^90%222\.5/);
  });

  test('tapping the Est. 1RM row opens the Stat Detail sheet: full table, set + date of current and all-time, PR history', async () => {
    mockApi(stale, benchSessions);
    withNav('/exercises/1');
    const opener = await screen.findByRole('button', { name: /^Est\. 1RM and percentages, 177 lb/ });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(opener);
    const sheet = await screen.findByRole('dialog', { name: /^Est\. 1RM/ });
    expect(sheet).toHaveTextContent('All-time 180 lb');
    const rows = () => within(sheet).getAllByTestId('table-row').map((r) => r.textContent.replace(/\s*lb$/, ''));
    expect(rows()).toEqual(['100%177', '90%159.5', '80%141.5', '70%124', '60%106', '50%88.5']);
    // "Show every 5%" expands in place, becomes "Show less" and keeps the focus
    const more = within(sheet).getByRole('button', { name: 'Show every 5%' });
    more.focus();
    fireEvent.click(more);
    expect(rows()).toHaveLength(11);
    expect(rows()[1]).toMatch(/^95%/);
    expect(within(sheet).getByRole('button', { name: 'Show less' })).toHaveFocus();
    // rows to the workouts behind the current and the all-time number
    const links = within(sheet.querySelector('[data-section="links"]')).getAllByRole('link');
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/workouts/50', '/workouts/5']);
    expect(links[0]).toHaveAccessibleName('Best set, 8 × 140 lb, Dec 15');
    expect(links[1]).toHaveAccessibleName('All-time, 6 × 150 lb, Dec 2025');
    expect(within(sheet).queryByText(/last 90 days/)).not.toBeInTheDocument(); // behind the info button
    // PR history: its own sheet, one tap away; newest first, day + kind + value, each row to its workout
    const prRow = within(sheet).getByRole('button', { name: 'PR history, 2' });
    expect(prRow).toHaveAttribute('aria-haspopup', 'dialog');
    expect(within(sheet).queryByTestId('session-row')).not.toBeInTheDocument();
    const prSheet = await openPrHistory(sheet);
    const prs = within(prSheet).getAllByRole('listitem');
    expect(prs.map((li) => within(li).getByRole('link').getAttribute('href'))).toEqual(['/workouts/30', '/workouts/20']);
    expect(prs[0]).toHaveTextContent('Nov 28');
    expect(prs[0]).toHaveTextContent('Est. 1RM');
    expect(prs[0]).toHaveTextContent('247 lb');
    expect(prs[1]).toHaveTextContent('Heaviest');
    expect(prs[1]).toHaveTextContent('185 lb');
  });

  test('PR history opens on top of the Est. 1RM sheet; closing it returns there, with no back step added', async () => {
    mockApi(stale, benchSessions);
    withBack();
    fireEvent.click(await screen.findByRole('button', { name: /^Est\. 1RM and percentages, 177 lb/ }));
    const sheet = await screen.findByRole('dialog', { name: /^Est\. 1RM/ });
    within(sheet).getByRole('button', { name: 'PR history, 2' }).focus();
    const prSheet = await openPrHistory(sheet);
    fireEvent.click(within(prSheet).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /^PR history/ })).not.toBeInTheDocument());
    expect(screen.getByRole('dialog', { name: /^Est\. 1RM/ })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'PR history, 2' })).toHaveFocus());
    // Escape on the top sheet closes only that one
    const again = await openPrHistory(sheet);
    fireEvent.keyDown(again, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /^PR history/ })).not.toBeInTheDocument());
    expect(screen.getByRole('dialog', { name: /^Est\. 1RM/ })).toBeInTheDocument();
    // both sheets together are still no back step
    await openPrHistory(sheet);
    fireEvent.click(screen.getByRole('button', { name: 'Nav back', hidden: true }));
    expect(await screen.findByText('home screen')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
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
  const headline = () => screen.getByRole('button', { name: /^Est\. 1RM and percentages, 177 lb/ });

  test('closing the sheet stays on the exercise page with focus back on the Est. 1RM row', async () => {
    mockApi(stale, benchSessions);
    withBack();
    (await screen.findByRole('button', { name: /^Est\. 1RM and percentages, 177 lb/ })).focus();
    fireEvent.click(headline());
    const sheet = await screen.findByRole('dialog', { name: /^Est\. 1RM/ });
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
    fireEvent.click(await screen.findByRole('button', { name: /^Est\. 1RM and percentages, 177 lb/ }));
    await screen.findByRole('dialog', { name: /^Est\. 1RM/ });
    fireEvent.click(screen.getByRole('button', { name: 'Nav back', hidden: true }));
    expect(await screen.findByText('home screen')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('cardio has no Est. 1RM headline', async () => {
    mockApi({ exercise_id: 7, best_e1rm: null, current_e1rm: null, prs: [], series: [{ workout_id: 1, workout_day: '2026-11-01', value: 5 }], series_unit: 'km' }, []);
    renderAt('/exercises/7');
    await screen.findByRole('heading', { name: 'Distance per workout' });
    expect(screen.queryByRole('button', { name: /Est\. 1RM/ })).not.toBeInTheDocument();
    expect(screen.queryByTestId('percent-row')).not.toBeInTheDocument();
  });
});

describe('card-text 04', () => {
  test('Recent sessions: no Est. 1RM column (goal-scopes 02: real sets before estimates); one trophy on the best', async () => {
    mockApi(benchRecords, benchSessions);
    renderAt('/exercises/1');
    await screen.findByTestId('best-e1rm');
    expect(screen.queryByTestId('value-header')).not.toBeInTheDocument();
    const rows = screen.getAllByTestId('session-row');
    for (const row of rows) expect(within(row).queryAllByText(/Est\. 1RM/, { ignore: '.sr-only' })).toHaveLength(0);
    const list = screen.getByRole('list', { name: 'Recent sessions' });
    expect(within(list).getAllByTestId('pr-trophy')).toHaveLength(1);
    expect(within(rows[0]).getByTestId('pr-trophy')).toBeInTheDocument();
    expect(within(rows[0]).getByRole('link')).toHaveAccessibleName(/Best/);
    expect(within(list).queryByText('PR')).not.toBeInTheDocument();
  });

  test('no Est. 1RM headline but records: a "PR history" row opens them in a sheet', async () => {
    mockApi(
      { ...benchRecords, best_e1rm: null, current_e1rm: null, prs: [{ workout_id: 20, date: '2026-11-20T18:00:00Z', workout_day: '2026-11-20', kind: 'heaviest', value: 185, previous_best: 175, unit: 'lb' }] },
      benchSessions
    );
    renderNav('/exercises/1');
    const row = await screen.findByRole('button', { name: 'PR history, 1' });
    expect(row).toHaveAttribute('aria-haspopup', 'dialog');
    expect(screen.queryByTestId('best-e1rm')).not.toBeInTheDocument();
    fireEvent.click(row);
    const sheet = await screen.findByRole('dialog', { name: /^PR history/ });
    const prs = within(sheet).getAllByTestId('session-row');
    expect(prs).toHaveLength(1);
    expect(prs[0]).toHaveTextContent('Heaviest · prev 175 lb');
    expect(within(prs[0]).getByRole('link')).toHaveAttribute('href', '/workouts/20');
  });
});
