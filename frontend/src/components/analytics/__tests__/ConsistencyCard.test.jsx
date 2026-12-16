// Consistency on Progress: days trained per week with empty weeks, 3M/6M, the goal line, and Weekly Volume one tap deeper.
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ConsistencyCard from '../cards/ConsistencyCard';
import OverallProgressTab from '../tabs/OverallProgressTab';
import WeeklyVolumePage from '../WeeklyVolumePage';
import { getHabitGoal, getMuscleBalance, getStrengthGoals, getWeeklyFrequencyAnalytics, getWeeklyVolumeAnalytics } from '../../../api';

jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ username: 'noah' }) }));
jest.mock('../../../api', () => ({
  getHabitGoal: jest.fn(),
  getMuscleBalance: jest.fn(),
  getStrengthGoals: jest.fn(),
  getWeeklyFrequencyAnalytics: jest.fn(),
  getWeeklyVolumeAnalytics: jest.fn(),
}));

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 11, 16, 1)); // Wednesday of 2026-W51 (Dec 14-20)
  getStrengthGoals.mockResolvedValue([]);
  getMuscleBalance.mockResolvedValue({ groups: [] });
  getHabitGoal.mockResolvedValue({ days_per_week: null, pending: null, week: { starts_on: '2026-12-14', workout_days: [], done: 0, status: null }, suggested_days_per_week: null });
  getWeeklyVolumeAnalytics.mockResolvedValue({ weekly_volumes: [] });
});
afterEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
});

// Days trained per week, oldest first; the last one is the current week
// `goal`: the Habit Goal of those weeks, or a list with each week's own
const mockWeeks = (counts, lastWeek = 51, goal = null) =>
  getWeeklyFrequencyAnalytics.mockResolvedValue({
    weekly_frequency: counts.map((dayCount, i) => ({ week: `2026-W${lastWeek - counts.length + 1 + i}`, dayCount, goal: Array.isArray(goal) ? goal[i] : goal })),
  });

const renderCard = (props) => render(<MemoryRouter><ConsistencyCard {...props} /></MemoryRouter>);
const chart = () => screen.findByRole('group', { name: 'Days trained per week' });
const weekButtons = async () => within(await chart()).getAllByRole('button');
const bar = (button) => button.firstChild.getAttribute('class').split(' ');

test('the average counts empty weeks, leaves out the current one and follows the range', async () => {
  // 13 weeks of 3, then 12 weeks that add up to 12, then 5 so far this week
  mockWeeks([...Array(13).fill(3), 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 5]);
  renderCard();
  expect(await weekButtons()).toHaveLength(26);
  expect(screen.getByText('2.0')).toBeInTheDocument(); // 51 days in 25 weeks
  expect(screen.getByText(/days a week, empty weeks included/)).toBeInTheDocument();
  expect(screen.getByText('Jun 22')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: '3 months' }));
  expect(screen.getByRole('button', { name: '3 months' })).toHaveAttribute('aria-pressed', 'true');
  expect(await weekButtons()).toHaveLength(13);
  expect(screen.getByText('1.0')).toBeInTheDocument();
  expect(screen.getByText('Sep 21')).toBeInTheDocument();
  expect(getWeeklyFrequencyAnalytics).toHaveBeenCalledTimes(1);
  expect(getWeeklyFrequencyAnalytics).toHaveBeenCalledWith('2026-06-22', '2026-12-16');
});

test('a week shows its dates and count when tapped or reached with the arrow keys', async () => {
  mockWeeks([3, 0, 1, 2]);
  renderCard();
  const weeks = await weekButtons();
  expect(weeks.map((w) => w.getAttribute('aria-label'))).toEqual([
    'Week of Nov 23–29: 3 days',
    'Week of Nov 30–Dec 6: 0 days',
    'Week of Dec 7–13: 1 day',
    'This week so far: 2 days',
  ]);
  expect(screen.getByText('This week so far: 2 days')).toBeInTheDocument();

  fireEvent.click(weeks[2]);
  expect(screen.getByText('Week of Dec 7–13: 1 day')).toBeInTheDocument();
  expect(weeks.map((w) => w.tabIndex)).toEqual([-1, -1, 0, -1]); // one tab stop

  fireEvent.keyDown(weeks[2], { key: 'ArrowLeft' });
  expect(weeks[1]).toHaveFocus();
  expect(screen.getByText('Week of Nov 30–Dec 6: 0 days')).toBeInTheDocument();
  fireEvent.keyDown(weeks[1], { key: 'Home' });
  fireEvent.keyDown(weeks[0], { key: 'ArrowLeft' }); // stays on the first week
  expect(weeks[0]).toHaveFocus();
  fireEvent.keyDown(weeks[0], { key: 'End' });
  expect(weeks[3]).toHaveFocus();
});

test('weeks around New Year keep their dates', async () => {
  jest.setSystemTime(new Date(2027, 0, 6, 12)); // Wednesday of 2027-W01
  getWeeklyFrequencyAnalytics.mockResolvedValue({ weekly_frequency: [
    { week: '2026-W53', dayCount: 1 }, { week: '2027-W01', dayCount: 0 },
  ] });
  renderCard();
  expect((await weekButtons())[0]).toHaveAccessibleName('Week of Dec 28–Jan 3: 1 day');
});

test('with a goal, a dashed line and weeks that reached it stand out', async () => {
  mockWeeks([2, 1, 0, 3, 2], 51, 2);
  renderCard({ goal: 2 });
  const [met, under, empty, above, current] = await weekButtons();
  expect(screen.getByText('Dashed line: goal of 2')).toBeInTheDocument();
  expect(bar(met)).toContain('bg-primary');
  expect(bar(above)).toContain('bg-primary');
  expect(bar(under)).not.toContain('bg-primary');
  expect(bar(empty)).not.toContain('bg-primary');
  expect(bar(current)).toContain('border-dashed'); // still in progress
});

test('a past week is judged by the goal it had, and not at all before the first one', async () => {
  mockWeeks([1, 2, 2, 1], 51, [null, 2, 4, 4]);
  renderCard({ goal: 4 });
  const [before, met, under] = await weekButtons();
  expect(bar(before)).toContain('bg-primary');
  expect(bar(met)).toContain('bg-primary');
  expect(bar(under)).not.toContain('bg-primary');
});

test('reopened on Monday: the new week shows, and a failed refresh keeps the chart', async () => {
  mockWeeks([2, 3]);
  renderCard();
  expect(await weekButtons()).toHaveLength(2);

  mockWeeks([2, 3, 0], 52);
  fireEvent(document, new Event('visibilitychange'));
  expect(screen.getByRole('group', { name: 'Days trained per week' })).toBeInTheDocument(); // no flash while loading
  expect(await screen.findByRole('button', { name: 'This week so far: 0 days' })).toBeInTheDocument();
  expect(screen.getByText('2.5')).toBeInTheDocument();

  getWeeklyFrequencyAnalytics.mockRejectedValueOnce(new Error('offline'));
  await act(async () => { fireEvent(document, new Event('visibilitychange')); });
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(await weekButtons()).toHaveLength(3);
});

test('without a goal there is no goal line and every week with a workout looks the same', async () => {
  mockWeeks([2, 1, 3]);
  renderCard({ goal: null });
  const [two, one] = await weekButtons();
  expect(screen.queryByText(/Dashed line/)).not.toBeInTheDocument();
  expect(bar(one)).toEqual(bar(two));
});

test('a first week has no average yet', async () => {
  mockWeeks([1]);
  renderCard();
  expect(await weekButtons()).toHaveLength(1);
  expect(screen.getByText('Your average shows after your first full week.')).toBeInTheDocument();
  expect(screen.queryByText(/empty weeks included/)).not.toBeInTheDocument();
});

test('no workouts yet: a short invitation, no chart', async () => {
  mockWeeks([]);
  renderCard({ goal: 2 });
  expect(await screen.findByText('Your weeks show up here after your first workout.')).toBeInTheDocument();
  expect(screen.queryByRole('group')).not.toBeInTheDocument();
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
});

test('a failed load can be retried', async () => {
  getWeeklyFrequencyAnalytics.mockRejectedValueOnce(new Error('offline'));
  renderCard();
  expect(screen.getByRole('status', { name: 'Loading consistency' })).toBeInTheDocument();
  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your weeks.");
  mockWeeks([1, 2]);
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await weekButtons()).toHaveLength(2);
});

test('Weekly Volume opens from the card and goes back to Progress', async () => {
  mockWeeks([1, 2]);
  render(
    <MemoryRouter initialEntries={['/analytics']}>
      <Routes>
        <Route path="/analytics" element={<OverallProgressTab />} />
        <Route path="/analytics/volume" element={<WeeklyVolumePage />} />
      </Routes>
    </MemoryRouter>
  );
  await chart();
  for (const gone of ['Top Workouts', 'Weekly Sessions']) expect(screen.queryByText(gone)).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('link', { name: 'Weekly volume' }));
  expect(screen.getByRole('heading', { name: 'Weekly volume' })).toBeInTheDocument();
  expect(await screen.findByText('Your volume shows here after your first full week.')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(await chart()).toBeInTheDocument();
});

test('Weekly Volume opened by its address goes back to Progress; a failed load can be retried', async () => {
  getWeeklyVolumeAnalytics.mockRejectedValueOnce(new Error('offline'));
  render(
    <MemoryRouter initialEntries={['/analytics/volume']}>
      <Routes>
        <Route path="/analytics" element={<p>Progress page</p>} />
        <Route path="/analytics/volume" element={<WeeklyVolumePage />} />
      </Routes>
    </MemoryRouter>
  );
  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your volume.");
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('Your volume shows here after your first full week.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('Progress page')).toBeInTheDocument();
});
