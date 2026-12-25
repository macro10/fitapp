// goal-scopes 02: the page opens with the lift verdict, which follows the chart's range
import { render, screen, fireEvent } from '@testing-library/react';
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
const bench = { id: 1, name: 'Bench Press', muscle_group: 'chest', category: 'strength' };
jest.mock('../../../contexts/ExerciseContext', () => ({
  useExercises: () => ({ exerciseMap: { 1: bench }, loadExercises: () => Promise.resolve() }),
}));

const pad = (n) => String(n).padStart(2, '0');
const daysAgo = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const point = (id, ago, weight, reps, value) => ({
  workout_id: id, date: `${daysAgo(ago)}T12:00:00Z`, workout_day: daysAgo(ago), value,
  set: { weight_lb: weight, load_lb: weight, reps },
});

test('the verdict is the h1 and follows the chart range', async () => {
  const series = [point(10, 300, 150, 8, 190), point(20, 35, 170, 8, 215.33), point(30, 0, 195, 8, 247)];
  getExerciseRecords.mockResolvedValue({
    exercise_id: 1, prs: [], series, series_unit: 'lb',
    best_e1rm: { value: 247, unit: 'lb', set: { weight: 195, reps: 8, weight_unit: 'lb' }, workout_id: 30, date: series[2].date, workout_day: series[2].workout_day },
  });
  getExerciseHistory.mockResolvedValue([]);
  render(
    <MemoryRouter initialEntries={['/exercises/1']}>
      <Routes><Route path="/exercises/:id" element={<ExerciseDetailPage />} /></Routes>
    </MemoryRouter>
  );
  expect(await screen.findByRole('heading', { level: 1, name: 'Up 25 lb in 5 weeks' })).toBeInTheDocument();
  expect(screen.getByTestId('lift-verdict')).toHaveTextContent('195 lb × 8');
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1); // the top bar title steps back
  expect(screen.getByText('Bench Press')).toBeInTheDocument();
  expect(screen.getByText('Best set per session')).toBeInTheDocument();
  expect(screen.getByRole('img', { name: /^Best set, last 6 months: 2 sessions, .*from 170 lb × 8 to 195 lb × 8, best 195 lb/ })).toBeInTheDocument();
  fireEvent.click(screen.getByText('All'));
  expect(screen.getByRole('heading', { level: 1, name: /^Up 45 lb/ })).toBeInTheDocument();
});

test('a lift whose latest sessions have no Est. 1RM (15 reps) still gets a current verdict', async () => {
  const series = [point(10, 200, 100, 10, 133.33), point(20, 28, 100, 13, null), point(30, 0, 100, 15, null)];
  getExerciseRecords.mockResolvedValue({
    exercise_id: 1, prs: [], series, series_unit: 'lb', current_e1rm: null,
    best_e1rm: { value: 133.33, unit: 'lb', set: { weight: 100, reps: 10, weight_unit: 'lb' }, workout_id: 10, date: series[0].date, workout_day: series[0].workout_day },
  });
  getExerciseHistory.mockResolvedValue([]);
  render(
    <MemoryRouter initialEntries={['/exercises/1']}>
      <Routes><Route path="/exercises/:id" element={<ExerciseDetailPage />} /></Routes>
    </MemoryRouter>
  );
  const verdict = await screen.findByTestId('lift-verdict');
  expect(verdict).not.toHaveTextContent(/Not done since/);
  // no Est. 1RM to compare (over 12 reps): the best sets themselves, same weight = the rep difference
  expect(screen.getByRole('heading', { level: 1, name: 'Up 2 reps in 4 weeks' })).toBeInTheDocument();
  expect(verdict).toHaveTextContent('100 lb × 15');
  expect(screen.getByRole('img', { name: /^Best set, last 6 months: 2 sessions/ })).toBeInTheDocument();
});

test('nothing in the last 6 months: the verdict speaks about the range that is shown (1Y)', async () => {
  const series = [point(10, 290, 135, 8, 171), point(20, 248, 150, 8, 190)];
  getExerciseRecords.mockResolvedValue({
    exercise_id: 1, prs: [], series, series_unit: 'lb',
    best_e1rm: { value: 190, unit: 'lb', set: { weight: 150, reps: 8, weight_unit: 'lb' }, workout_id: 20, date: series[1].date, workout_day: series[1].workout_day },
  });
  getExerciseHistory.mockResolvedValue([]);
  render(
    <MemoryRouter initialEntries={['/exercises/1']}>
      <Routes><Route path="/exercises/:id" element={<ExerciseDetailPage />} /></Routes>
    </MemoryRouter>
  );
  const verdict = await screen.findByTestId('lift-verdict');
  expect(verdict).not.toHaveTextContent(/Not done since/);
  expect(screen.getByRole('heading', { level: 1, name: 'Up 15 lb in 6 weeks' })).toBeInTheDocument();
  expect(verdict).toHaveTextContent('150 lb × 8'); // the subline
  expect(screen.getByRole('img', { name: /^Best set, last year: 2 sessions/ })).toBeInTheDocument();
});
