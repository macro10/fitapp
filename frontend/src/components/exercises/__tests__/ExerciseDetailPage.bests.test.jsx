// exercise-page 03: other bests as Link tiles, PR history behind its toggle, session rows as Link Rows
// labelled with their Est. 1RM, How to below the sessions.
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

test('no "Personal records" section; the other best is a Link tile with chevron to its workout', async () => {
  await strength();
  expect(screen.queryByText('Personal records')).not.toBeInTheDocument();
  expect(screen.queryByRole('list', { name: 'Personal records' })).not.toBeInTheDocument();
  const tiles = within(screen.getByRole('list', { name: 'Other bests' })).getAllByRole('listitem');
  expect(tiles).toHaveLength(1);
  expect(tiles[0]).toHaveTextContent('185 lb');
  expect(tiles[0]).toHaveTextContent('Heaviest');
  const link = within(tiles[0]).getByRole('link', { name: 'Heaviest 185 lb, Nov 20' });
  expect(link).toHaveAttribute('href', '/workouts/20');
  expect(chevron(tiles[0])).toBeInTheDocument();
});

test('PR history is behind the headline (Est. 1RM sheet, then its PR history row), not on the card; rows open their workout, newest first', async () => {
  await strength();
  expect(screen.queryByTestId('pr-row')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /PR history/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /^Current Est\. 1RM/ }));
  const sheet = await screen.findByRole('dialog', { name: /^Est\. 1RM/ });
  // calmer-screens 04: the list is one more tap away, in the PR history sheet
  expect(within(sheet).queryByRole('heading', { name: 'PR history' })).not.toBeInTheDocument();
  fireEvent.click(within(sheet).getByRole('button', { name: 'PR history, 2' }));
  const more = within(await screen.findByRole('dialog', { name: /^PR history/ }));
  const rows = more.getAllByRole('listitem');
  expect(more.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/workouts/30', '/workouts/20']);
  expect(rows[1]).toHaveTextContent('Heaviest');
  expect(rows[1]).toHaveTextContent('185 lb');
});

test('session rows: Link Rows with chevron to their workout, the Est. 1RM labelled for screen readers', async () => {
  await strength();
  const rows = screen.getAllByTestId('session-row');
  expect(rows.map((r) => within(r).getByRole('link').getAttribute('href'))).toEqual(['/workouts/50', '/workouts/40', '/workouts/30']);
  rows.forEach((row) => expect(chevron(row)).toBeInTheDocument());
  expect(rows[1]).toHaveTextContent('Est. 1RM 177.3 lb');
  expect(rows[2]).toHaveTextContent('Est. 1RM 247 lb');
  expect(rows[0]).not.toHaveTextContent(/Est\. 1RM|Top|lb/); // 15 reps: no Est. 1RM, the sets line says it all
  expect(rows[1]).toHaveTextContent('2 × 8 @ 140');
  fireEvent.click(within(rows[1]).getByRole('link'));
  expect(screen.getByText('workout screen')).toBeInTheDocument();
});

test('How to is below Recent sessions', async () => {
  await strength();
  const howTo = await screen.findByRole('button', { name: 'How to' });
  const sessionsList = screen.getByRole('list', { name: 'Recent sessions' });
  expect(sessionsList.compareDocumentPosition(howTo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test('the headline is the 100%; the row under it starts at 90% and keeps the 0.5 rounding', async () => {
  await strength();
  expect(screen.getByTestId('best-e1rm')).toHaveTextContent('177.3 lb');
  const cells = screen.getAllByTestId('percent-row');
  expect(cells.map((c) => c.textContent)).toEqual(['90%159.5', '80%142', '70%124', '60%106.5']);
});

test('numbers never break mid-value', async () => {
  await strength();
  expect(screen.getByTestId('best-e1rm')).toHaveClass('whitespace-nowrap');
  expect(screen.getByText('185 lb', { selector: 'a span' })).toHaveClass('whitespace-nowrap');
  // enlarged text: the % row wraps on a rem basis instead of letting its numbers overlap
  expect(screen.getByTestId('percent-grid')).toHaveClass('flex', 'flex-wrap');
  screen.getAllByTestId('percent-row').forEach((cell) => expect(cell).toHaveClass('grow', 'basis-[2.75rem]'));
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

test('cardio: same order, tiles and rows link, rows keep their metrics', async () => {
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
  const tiles = within(await screen.findByRole('list', { name: 'Other bests' })).getAllByRole('link');
  expect(tiles.map((a) => a.getAttribute('href'))).toEqual(['/workouts/62', '/workouts/61']);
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
    fireEvent.click(screen.getByRole('button', { name: /^Current Est\. 1RM/ }));
    return screen.findByRole('dialog', { name: /^Est\. 1RM/ });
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
