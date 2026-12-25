// exercise-page 03, moved by goal-scopes 02: the other bests live in the PR history sheet (More card), the Est. 1RM and
// its percentages in the Est. 1RM sheet; session rows are Link Rows, How to is the last row of the More card.
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import ExerciseDetailPage from '../ExerciseDetailPage';
import { NavigationProvider } from '../../../contexts/NavigationContext';
import { getBestLifts, getExerciseHistory, getExerciseRecords } from '../../../api';
import { clearKept } from '../../../utils/keptPages';

beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});

jest.mock('../../../api', () => ({ getBestLifts: jest.fn(), getExerciseRecords: jest.fn(), getExerciseHistory: jest.fn(), getExerciseHowTo: jest.fn(() => new Promise(() => {})) }));
jest.mock('../../../contexts/PreferencesContext', () => ({ useWeightUnit: () => 'lb' }));
const bench = { id: 1, name: 'Bench Press', muscle_group: 'chest', category: 'strength', has_how_to: true };
const run = { id: 7, name: 'Running', muscle_group: 'legs', category: 'cardio' };
jest.mock('../../../contexts/ExerciseContext', () => ({
  useExercises: () => ({ exerciseMap: { 1: bench, 7: run }, loadExercises: () => Promise.resolve() }),
}));

const day = (d) => ({ date: `${d}T18:00:00Z`, workout_day: d });
const records = {
  best_e1rm: { value: 247, unit: 'lb', set: { weight: 190, reps: 9, weight_unit: 'lb' }, workout_id: 30, ...day('2026-11-28') },
  current_e1rm: { value: 177.3, unit: 'lb', basis: 'recent', set: { weight: 140, reps: 8, weight_unit: 'lb' }, workout_id: 40, ...day('2026-12-15') },
  prs: [
    { workout_id: 20, ...day('2026-11-20'), kind: 'heaviest', value: 185, previous_best: 175, unit: 'lb' },
    { workout_id: 30, ...day('2026-11-28'), kind: 'e1rm', value: 247, previous_best: 240, unit: 'lb' },
  ],
  series: [
    { workout_id: 30, ...day('2026-11-28'), value: 247 },
    { workout_id: 40, ...day('2026-12-15'), value: 177.3 },
  ],
  series_unit: 'lb',
};
const sessions = [
  { id: 500, workout_id: 50, ...day('2026-12-18'), sets: 1, reps_per_set: [15], weights_per_set: [100], weight_unit: 'lb' },
  { id: 400, workout_id: 40, ...day('2026-12-15'), sets: 2, reps_per_set: [8, 8], weights_per_set: [140, 140], weight_unit: 'lb' },
  { id: 300, workout_id: 30, ...day('2026-11-28'), sets: 1, reps_per_set: [9], weights_per_set: [190], weight_unit: 'lb' },
];

const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={['/prev', path]} initialIndex={1}>
      <NavigationProvider>
        <Routes>
          <Route path="/prev" element={<div>previous screen</div>} />
          <Route path="/workouts/:id" element={<div>workout screen</div>} />
          <Route path="/exercises/:id" element={<ExerciseDetailPage />} />
        </Routes>
      </NavigationProvider>
    </MemoryRouter>
  );

const strength = async () => {
  getExerciseRecords.mockResolvedValue(records);
  getExerciseHistory.mockResolvedValue(sessions);
  renderAt('/exercises/1');
  await screen.findByTestId('best-e1rm');
};
const chevron = (el) => el.querySelector('[data-chevron]');
const moreCard = () => within(screen.getByRole('region', { name: 'More' }));
const openE1rm = () => {
  fireEvent.click(moreCard().getByRole('button', { name: 'Est. 1RM and percentages, 177.3 lb' }));
  return screen.findByRole('dialog', { name: /^Est\. 1RM/ });
};
const openPrs = (count) => {
  fireEvent.click(moreCard().getByRole('button', { name: `PR history, ${count}` }));
  return screen.findByRole('dialog', { name: /^PR history/ });
};

test('no "Personal records" or "Other bests" on the page; the other best is a Link Row with chevron to its workout in PR history', async () => {
  await strength();
  expect(screen.queryByText('Personal records')).not.toBeInTheDocument();
  expect(screen.queryByRole('list', { name: 'Personal records' })).not.toBeInTheDocument();
  expect(screen.queryByRole('list', { name: 'Other bests' })).not.toBeInTheDocument();
  const sheet = within(await openPrs(2));
  const rows = sheet.getAllByRole('listitem');
  expect(rows).toHaveLength(2);
  expect(rows[1]).toHaveTextContent('185 lb');
  expect(rows[1]).toHaveTextContent('Heaviest');
  expect(rows[1]).toHaveTextContent('Nov 20');
  expect(within(rows[1]).getByRole('link')).toHaveAttribute('href', '/workouts/20');
  expect(chevron(rows[1])).toBeInTheDocument();
});

test('PR history is not listed on the page: its More row opens the sheet, and so does the row in the Est. 1RM sheet; rows open their workout, newest first', async () => {
  await strength();
  expect(screen.queryByTestId('pr-row')).not.toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: /PR history/ })).toHaveLength(1);
  expect(moreCard().getByRole('button', { name: 'PR history, 2' })).toHaveAttribute('aria-haspopup', 'dialog');
  const sheet = await openE1rm();
  // calmer-screens 04: the list is one more tap away, in the PR history sheet
  expect(within(sheet).queryByRole('heading', { name: 'PR history' })).not.toBeInTheDocument();
  fireEvent.click(within(sheet).getByRole('button', { name: 'PR history, 2' }));
  const more = within(await screen.findByRole('dialog', { name: /^PR history/ }));
  const rows = more.getAllByRole('listitem');
  expect(more.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/workouts/30', '/workouts/20']);
  expect(rows[1]).toHaveTextContent('Heaviest');
  expect(rows[1]).toHaveTextContent('185 lb');
});

test('session rows: Link Rows with chevron to their workout, the sets line and no Est. 1RM column (it is on the More row and in its sheet)', async () => {
  await strength();
  const rows = screen.getAllByTestId('session-row');
  expect(rows.map((r) => within(r).getByRole('link').getAttribute('href'))).toEqual(['/workouts/50', '/workouts/40', '/workouts/30']);
  rows.forEach((row) => expect(chevron(row)).toBeInTheDocument());
  rows.forEach((row) => expect(row).not.toHaveTextContent(/Est\. 1RM|Top|177\.3|247/));
  expect(screen.queryByTestId('value-header')).not.toBeInTheDocument();
  expect(rows[0]).toHaveTextContent('1 × 15 @ 100');
  expect(rows[1]).toHaveTextContent('2 × 8 @ 140');
  expect(rows[2]).toHaveTextContent('1 × 9 @ 190');
  // the numbers the column showed: the current one on the More row, the all-time one in its sheet
  expect(screen.getByTestId('best-e1rm')).toHaveTextContent('177.3 lb');
  fireEvent.click(within(rows[1]).getByRole('link'));
  expect(screen.getByText('workout screen')).toBeInTheDocument();
});

test('the all-time Est. 1RM the session column used to show is in the Est. 1RM sheet', async () => {
  await strength();
  expect(await openE1rm()).toHaveTextContent('247 lb');
});

test('How to is below Recent sessions, the last row of the More card', async () => {
  await strength();
  const howTo = await moreCard().findByRole('button', { name: 'How to do it' });
  const sessionsList = screen.getByRole('list', { name: 'Recent sessions' });
  expect(sessionsList.compareDocumentPosition(howTo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test('the More row is the 100%; the table in its sheet starts there, goes on at 90% and keeps the 0.5 rounding', async () => {
  await strength();
  expect(screen.getByTestId('best-e1rm')).toHaveTextContent('177.3 lb');
  expect(screen.queryByTestId('percent-row')).not.toBeInTheDocument(); // goal-scopes 02: percentages are one tap deeper
  const cells = within(await openE1rm()).getAllByTestId('table-row').map((c) => c.textContent);
  expect(cells.map((c) => c.replace(/\s*lb$/, ''))).toEqual(['100%177.3', '90%159.5', '80%142', '70%124', '60%106.5', '50%88.5']);
});

test('numbers never break mid-value', async () => {
  await strength();
  expect(screen.getByTestId('best-e1rm').closest('.whitespace-nowrap')).toBeInTheDocument();
  const sheet = within(await openPrs(2));
  expect(sheet.getByText('185 lb').closest('.whitespace-nowrap, .tabular-nums')).toBeInTheDocument();
});

test('a cardio exercise page never asks for the best lifts', async () => {
  clearKept();
  getBestLifts.mockClear();
  getExerciseRecords.mockResolvedValue({ best_e1rm: null, prs: [], series: [], series_unit: 'km' });
  getExerciseHistory.mockResolvedValue([{ id: 610, workout_id: 61, ...day('2026-12-01'), sets: 0, reps_per_set: [], weights_per_set: [], duration_sec: 1800, distance: '5.00', distance_unit: 'km' }]);
  renderAt('/exercises/7');
  await screen.findAllByText(/30 min|30:00|5 km/);
  expect(getExerciseRecords).toHaveBeenCalled();
  expect(getBestLifts).not.toHaveBeenCalled();
  clearKept();
});

test('cardio: rows link and keep their metrics, both bests open their workout from PR history', async () => {
  getExerciseRecords.mockResolvedValue({
    best_e1rm: null,
    prs: [
      { workout_id: 61, ...day('2026-12-01'), kind: 'distance', value: 5, previous_best: 3, unit: 'km' },
      { workout_id: 62, ...day('2026-12-08'), kind: 'pace', value: 330, previous_best: 360, unit: 'km' },
    ],
    series: [{ workout_id: 61, ...day('2026-12-01'), value: 5 }],
    series_unit: 'km',
  });
  getExerciseHistory.mockResolvedValue([
    { id: 610, workout_id: 61, ...day('2026-12-01'), sets: 0, reps_per_set: [], weights_per_set: [], duration_sec: 1800, distance: '5.00', distance_unit: 'km' },
  ]);
  renderAt('/exercises/7');
  await screen.findByRole('button', { name: 'PR history, 2' });
  expect(screen.queryByRole('list', { name: 'Other bests' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Est\. 1RM/ })).not.toBeInTheDocument();
  expect(screen.queryByText('Personal records')).not.toBeInTheDocument();
  const row = screen.getByTestId('session-row');
  expect(within(row).getByRole('link')).toHaveAttribute('href', '/workouts/61');
  expect(row).toHaveTextContent('5 km');
  expect(row).not.toHaveTextContent('Est. 1RM');
  expect(chevron(row)).toBeInTheDocument();
  expect(screen.queryByTestId('value-header')).not.toBeInTheDocument();
  // no Est. 1RM headline: the PR history has its own row and sheet
  fireEvent.click(screen.getByRole('button', { name: 'PR history, 2' }));
  const sheet = await screen.findByRole('dialog', { name: /^PR history/ });
  expect(within(sheet).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/workouts/62', '/workouts/61']);
});

describe("the Heaviest Lift's milestone", () => {
  beforeEach(() => clearKept());
  afterEach(() => clearKept());
  const openSheet = async () => {
    await strength();
    return openE1rm();
  };
  const bestLifts = (lifts) => getBestLifts.mockResolvedValueOnce({ lifts, bodyweight: [], cardio: [] });

  test('the Est. 1RM sheet says how it compares with body weight (moved from the Best lifts card)', async () => {
    bestLifts([
      { exercise_id: 2, exercise_name: 'Squat', milestone: { kind: 'plates', value: 2 } },
      { exercise_id: 1, exercise_name: 'Bench Press', milestone: { kind: 'body_weight', value: 1.5 } },
    ]);
    const sheet = await openSheet();
    expect(await within(sheet).findByText('Heaviest lift: 1.5× body weight')).toBeInTheDocument();
    expect(within(sheet).queryByText(/plates a side/)).not.toBeInTheDocument();
  });

  test('plates a side show there too; no milestone, or no answer, no line', async () => {
    bestLifts([{ exercise_id: 1, exercise_name: 'Bench Press', milestone: { kind: 'plates', value: 2 } }]);
    const sheet = await openSheet();
    expect(await within(sheet).findByText('Heaviest lift: 2 plates a side')).toBeInTheDocument();
  });

  test('without a milestone, or when the best lifts fail to load, the sheet has no such line', async () => {
    getBestLifts.mockRejectedValueOnce(new Error('offline'));
    const sheet = await openSheet();
    expect(within(sheet).getByRole('button', { name: /^PR history/ })).toBeInTheDocument();
    expect(within(sheet).queryByText(/Heaviest lift:/)).not.toBeInTheDocument();
  });
});
