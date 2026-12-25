// The Consistency chart: days trained per week, each week judged by the goal it had.
// Progress no longer shows it in a card of its own; the weeks come from the same hook as the hero's.
import { fireEvent, render, screen, within } from '@testing-library/react';
import ConsistencyChart from '../charts/ConsistencyChart';
import { useConsistencyWeeks } from '../../../hooks/useConsistencyWeeks';
import { getWeeklyFrequencyAnalytics } from '../../../api';

jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ username: 'noah' }) }));
jest.mock('../../../api', () => ({ getWeeklyFrequencyAnalytics: jest.fn() }));

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 11, 16, 1)); // Wednesday of 2026-W51 (Dec 14-20)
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

function Weeks({ goal = null }) {
  const { data: weeks = [] } = useConsistencyWeeks();
  return weeks.length > 0 && <ConsistencyChart weeks={weeks} goal={goal} />;
}
const renderCard = (props) => render(<Weeks {...props} />);
const chart = () => screen.findByRole('group', { name: 'Days trained per week' });
const weekButtons = async () => within(await chart()).getAllByRole('button');
const bar = (button) => button.firstChild.getAttribute('class').split(' ');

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

test('without a goal there is no goal line and every week with a workout looks the same', async () => {
  mockWeeks([2, 1, 3]);
  renderCard({ goal: null });
  const [two, one] = await weekButtons();
  expect(screen.queryByText(/Dashed line/)).not.toBeInTheDocument();
  expect(bar(one)).toEqual(bar(two));
});

