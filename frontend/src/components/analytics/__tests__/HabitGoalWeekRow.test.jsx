// Weekly goal card, consistency row (goal-scopes 07): the weeks could not be loaded -> a quiet row says so with Retry,
// in the place of the sentence; while they load there are no words.
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { NavigationProvider } from '../../../contexts/NavigationContext';
import HabitGoalWeek from '../cards/HabitGoalWeek';
import { getWeeklyFrequencyAnalytics } from '../../../api';

jest.mock('../../../api', () => ({ ...jest.requireActual('../../../api'), getWeeklyFrequencyAnalytics: jest.fn() }));

const goal = {
  days_per_week: 3, pending: null, suggested_days_per_week: null, break: null,
  week: { starts_on: '2026-12-21', workout_days: ['2026-12-21'], done: 1, status: 'on_track' },
  streak: { current: 4, longest: 6, forgiven: 0, recent: { met: 3, of: 4 } },
};
const weeks = Array.from({ length: 10 }, (_, i) => ({ week: `2026-W${43 + i}`, dayCount: i === 9 ? 1 : 3, workoutCount: 3, goal: 3 }));
const renderCard = () => render(
  <MemoryRouter><NavigationProvider seed={false}>
    <HabitGoalWeek goal={goal} today="2026-12-23" onEdit={() => {}} />
  </NavigationProvider></MemoryRouter>
);

beforeEach(() => {
  getWeeklyFrequencyAnalytics.mockReset();
  require('../../../utils/keptPages').clearKept?.();
});

test('while the weeks load the row has no words and no Retry', async () => {
  getWeeklyFrequencyAnalytics.mockReturnValue(new Promise(() => {}));
  renderCard();
  expect(await screen.findByRole('heading', { name: 'Weekly goal' })).toBeInTheDocument();
  expect(screen.queryByText("Couldn't load your weeks")).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
});

test('a failed load shows a quiet row with Retry; Retry loads the weeks and the sentence row takes its place', async () => {
  getWeeklyFrequencyAnalytics.mockRejectedValueOnce(new Error('down'));
  renderCard();
  expect(await screen.findByText("Couldn't load your weeks")).toBeInTheDocument();
  const retry = screen.getByRole('button', { name: 'Retry' });
  expect(retry.className).toMatch(/min-h-\[44px\]/);
  expect(retry.className).toMatch(/min-w-\[44px\]/);
  expect(retry.className).not.toMatch(/red|destructive|warning/);
  expect(screen.queryByTestId('week-strip')).not.toBeInTheDocument();

  getWeeklyFrequencyAnalytics.mockResolvedValueOnce({ weekly_frequency: weeks });
  fireEvent.click(retry);
  expect(await screen.findByTestId('week-strip')).toBeInTheDocument();
  expect(screen.queryByText("Couldn't load your weeks")).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  expect(getWeeklyFrequencyAnalytics).toHaveBeenCalledTimes(2);
});
