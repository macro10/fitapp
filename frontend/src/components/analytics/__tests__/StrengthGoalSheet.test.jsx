// Strength goal sheet (goal-scopes 07): verdict, best against the target, the line to the goal, the lift's page, Edit goal.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { NavigationProvider, useNav } from '../../../contexts/NavigationContext';
import StrengthGoalsCard from '../cards/StrengthGoalsCard';
import { getReachedStrengthGoals, getStrengthGoals } from '../../../api';
import { clearKept } from '../../../utils/keptPages';

jest.mock('../../../api', () => ({ getStrengthGoals: jest.fn(), getReachedStrengthGoals: jest.fn(), getExerciseHistory: jest.fn() }));
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ username: 'noah' }) }));

const exercise = { id: 3, name: 'Bench Press', muscle_group: 'chest', category: 'strength', body_weight_share: null };
const goal = {
  id: 7, exercise, weight: 200, weight_unit: 'lb', reps: 5, trend: 'rising', projected_month: '2027-02', deadline: null,
  deadline_outlook: null, target_e1rm: 233.3, progress: 40,
  best: { set: { weight: 185, reps: 5, weight_unit: 'lb' } },
  points: [{ workout_day: '2026-12-01', value: 200 }, { workout_day: '2026-12-08', value: 210 }],
};

function Lift() {
  const { back } = useNav();
  return <div><span>lift page</span><button type="button" onClick={() => back({ slide: false })}>Back</button></div>;
}
const renderCard = () => render(
  <MemoryRouter initialEntries={['/analytics']}><NavigationProvider seed={false}>
    <Routes>
      <Route path="/analytics" element={<StrengthGoalsCard />} />
      <Route path="/exercises/:id" element={<Lift />} />
    </Routes>
  </NavigationProvider></MemoryRouter>
);
const openSheet = async () => {
  fireEvent.click(await screen.findByRole('button', { name: /^Bench Press, goal/ }));
  return screen.findByRole('dialog', { name: 'Bench Press goal' });
};

beforeEach(() => {
  clearKept();
  getStrengthGoals.mockResolvedValue([goal]);
  getReachedStrengthGoals.mockResolvedValue([]);
});

test('a goal opens its sheet: verdict, best against the target, the line with its projection, Edit goal, no sessions', async () => {
  const { getExerciseHistory } = require('../../../api');
  renderCard();
  const sheet = await openSheet();
  expect(within(sheet).getByRole('heading', { name: 'Rising · around February' })).toBeInTheDocument();
  expect(sheet).toHaveTextContent('Now 185 lb × 5. The goal is 200 lb × 5.');
  const chart = within(sheet).getByRole('img', { name: /^Est\. 1RM from 200 lb .* At this pace it meets the goal line in February\.$/ });
  expect(chart).toHaveTextContent('goal 200 × 5');
  expect(chart.querySelector('[data-part="goal-line"]')).toHaveAttribute('stroke-dasharray');
  expect(chart.querySelector('[data-part="projection"]')).toHaveAttribute('stroke-dasharray');
  expect(within(sheet).getByRole('link', { name: 'Edit goal' })).toHaveAttribute('href', '/goals/7');
  expect(within(sheet).getByRole('link', { name: 'Open Bench Press' })).toHaveAttribute('href', '/exercises/3');
  expect(sheet).not.toHaveTextContent('Sessions');
  expect(getExerciseHistory).not.toHaveBeenCalled();
});

test('no projected month: the line and the goal line only', async () => {
  getStrengthGoals.mockResolvedValue([{ ...goal, trend: 'unknown', projected_month: null }]);
  renderCard();
  const sheet = await openSheet();
  expect(within(sheet).getByRole('heading', { name: 'No trend yet' })).toBeInTheDocument();
  expect(sheet.querySelector('[data-part="goal-line"]')).toBeInTheDocument();
  expect(sheet.querySelector('[data-part="projection"]')).not.toBeInTheDocument();
});

test('"Open <lift>" keeps the sheet: Back from the lift is Progress with the goal sheet still open', async () => {
  renderCard();
  const sheet = await openSheet();
  fireEvent.click(within(sheet).getByRole('link', { name: 'Open Bench Press' }));
  expect(await screen.findByText('lift page')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(await screen.findByRole('dialog', { name: 'Bench Press goal' })).toBeInTheDocument();
});
