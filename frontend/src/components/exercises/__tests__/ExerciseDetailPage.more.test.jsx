// goal-scopes 02: Recent sessions without the Est. 1RM column, and the "More" card that replaces Current bests
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import ExerciseDetailPage from '../ExerciseDetailPage';
import { getExerciseHistory, getExerciseRecords } from '../../../api';

beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});

jest.mock('../../../api', () => ({
  getExerciseRecords: jest.fn(),
  getExerciseHistory: jest.fn(),
  getBestLifts: jest.fn(() => Promise.resolve({ lifts: [] })),
}));
jest.mock('../../../contexts/PreferencesContext', () => ({ useWeightUnit: () => 'lb' }));
const mockBench = { id: 1, name: 'Bench Press', muscle_group: 'chest', category: 'strength', has_how_to: true };
jest.mock('../../../contexts/ExerciseContext', () => ({
  useExercises: () => ({ exerciseMap: { 1: mockBench }, loadExercises: () => Promise.resolve() }),
}));

const pad = (n) => String(n).padStart(2, '0');
const daysAgo = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const at = (id, ago) => ({ workout_id: id, date: `${daysAgo(ago)}T12:00:00Z`, workout_day: daysAgo(ago) });
const point = (id, ago, weight, reps, value) => ({ ...at(id, ago), value, set: { weight_lb: weight, load_lb: weight, reps } });
const session = (id, ago, weight) => ({ id, ...at(id, ago), sets: 3, reps_per_set: [8, 8, 8], weights_per_set: [weight, weight, weight], weight_unit: 'lb' });

const open = () => {
  getExerciseRecords.mockResolvedValue({
    exercise_id: 1, series_unit: 'lb',
    series: [point(20, 35, 170, 8, 215.33), point(30, 0, 195, 8, 247)],
    prs: [
      { ...at(30, 0), kind: 'heaviest', value: 195, previous_best: 170, unit: 'lb' },
      { ...at(30, 0), kind: 'e1rm', value: 247, previous_best: 215.33, unit: 'lb' },
    ],
    best_e1rm: { value: 247, unit: 'lb', set: { weight: 195, reps: 8, weight_unit: 'lb' }, ...at(30, 0) },
  });
  getExerciseHistory.mockResolvedValue([session(30, 0, 195), session(20, 35, 170)]);
  render(
    <MemoryRouter initialEntries={['/exercises/1']}>
      <Routes><Route path="/exercises/:id" element={<ExerciseDetailPage />} /></Routes>
    </MemoryRouter>
  );
};

const before = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

test('Recent sessions: date and sets line, one trophy on the best, no Est. 1RM column or header', async () => {
  open();
  const rows = await screen.findAllByTestId('session-row');
  expect(rows).toHaveLength(2);
  expect(rows[0]).toHaveTextContent('3 × 8 @ 195');
  rows.forEach((row) => expect(row).not.toHaveTextContent(/Est\. 1RM|247|215/));
  expect(screen.queryByTestId('value-header')).not.toBeInTheDocument();
  expect(within(rows[0]).getByText('Best')).toBeInTheDocument();
  expect(within(rows[1]).queryByText('Best')).not.toBeInTheDocument();
  expect(within(rows[0]).getByRole('link')).toHaveAttribute('href', '/workouts/30');
});

test('the More card replaces Current bests: Est. 1RM and percentages, PR history, How to do it', async () => {
  open();
  const more = await screen.findByRole('region', { name: 'More' });
  expect(screen.queryByRole('region', { name: 'Current bests' })).not.toBeInTheDocument();
  expect(screen.queryByTestId('percent-row')).not.toBeInTheDocument(); // the percentages are in the sheet
  expect(within(more).getByRole('button', { name: 'How to do it' })).toHaveAttribute('aria-haspopup', 'dialog');

  // page order: verdict, chart, Recent sessions, More
  const order = [screen.getByTestId('lift-verdict'), screen.getByText('Best set per session'), screen.getByText('Recent sessions'), more];
  order.slice(1).forEach((el, i) => expect(before(order[i], el)).toBe(true));

  fireEvent.click(within(more).getByRole('button', { name: 'PR history, 2' }));
  const prs = await screen.findByRole('dialog');
  expect(prs).toHaveTextContent('Heaviest'); // what the old card's rows showed stays reachable
  expect(prs).toHaveTextContent('195 lb');
});

test('Est. 1RM and percentages opens the Est. 1RM sheet with its table', async () => {
  open();
  const more = await screen.findByRole('region', { name: 'More' });
  fireEvent.click(within(more).getByRole('button', { name: 'Est. 1RM and percentages, 247 lb' }));
  const sheet = await screen.findByRole('dialog');
  expect(within(sheet).getByRole('list', { name: 'Percentages of Est. 1RM, in lb' })).toBeInTheDocument();
});

test('How to do it opens the How to in a sheet: nothing expands inside the More card', async () => {
  open();
  const more = await screen.findByRole('region', { name: 'More' });
  const row = within(more).getByRole('button', { name: 'How to do it' });
  expect(row).not.toHaveAttribute('aria-expanded');
  fireEvent.click(row);
  const sheet = await screen.findByRole('dialog', { name: 'How to' });
  expect(more).not.toContainElement(sheet);
});

// goal-scopes 05: from a lift back to its area
test('the More card ends with "All chest lifts", a link to the Area page', async () => {
  open();
  const more = await screen.findByRole('region', { name: 'More' });
  const row = within(more).getByRole('link', { name: 'All chest lifts' });
  expect(row).toHaveAttribute('href', '/areas/chest');
  expect(before(within(more).getByRole('button', { name: 'How to do it' }), row)).toBe(true);
});
