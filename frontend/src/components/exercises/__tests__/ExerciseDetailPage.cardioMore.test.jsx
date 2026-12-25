// goal-scopes 05: "All <area> lifts" is for lifts only: a cardio exercise's More card has no such row
import { render, screen, within } from '@testing-library/react';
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
const mockRun = { id: 7, name: 'Running, Treadmill', muscle_group: 'legs', category: 'cardio', has_how_to: true };
jest.mock('../../../contexts/ExerciseContext', () => ({
  useExercises: () => ({ exerciseMap: { 7: mockRun }, loadExercises: () => Promise.resolve() }),
}));

const at = (id, day) => ({ workout_id: id, date: `${day}T12:00:00Z`, workout_day: day });

test('a cardio exercise has no "All ... lifts" row in its More card', async () => {
  getExerciseRecords.mockResolvedValue({
    exercise_id: 7, series_unit: 'km', best_e1rm: null,
    series: [{ ...at(20, '2026-01-05'), value: 5 }, { ...at(30, '2026-02-09'), value: 6 }],
    prs: [{ ...at(30, '2026-02-09'), kind: 'distance', value: 6, previous_best: 5, unit: 'km' }],
  });
  getExerciseHistory.mockResolvedValue([
    { id: 30, ...at(30, '2026-02-09'), sets: 0, reps_per_set: [], weights_per_set: [], duration_sec: 1800, distance: '6.00', distance_unit: 'km' },
    { id: 20, ...at(20, '2026-01-05'), sets: 0, reps_per_set: [], weights_per_set: [], duration_sec: 1600, distance: '5.00', distance_unit: 'km' },
  ]);
  render(
    <MemoryRouter initialEntries={['/exercises/7']}>
      <Routes><Route path="/exercises/:id" element={<ExerciseDetailPage />} /></Routes>
    </MemoryRouter>
  );
  const more = await screen.findByRole('region', { name: 'More' });
  expect(within(more).getByRole('button', { name: 'How to do it' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /^All .* lifts$/ })).not.toBeInTheDocument();
  expect(document.querySelector('a[href^="/areas/"]')).toBeNull();
});
