// Progress stats that open a Stat Detail sheet: Weekly goal (Streak) and Consistency's Average.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { NavigationProvider, useNav } from '../../../contexts/NavigationContext';
import ConsistencyCard from '../cards/ConsistencyCard';
import HabitGoalCard from '../cards/HabitGoalCard';
import { getHabitGoal, getWeeklyFrequencyAnalytics } from '../../../api';
import { clearKept } from '../../../utils/keptPages';

jest.mock('../../../api', () => ({ getHabitGoal: jest.fn(), getWeeklyFrequencyAnalytics: jest.fn() }));
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ username: 'noah' }) }));

function Recap() {
  const { back } = useNav();
  return <div><span>recap page</span><button type="button" onClick={() => back({ slide: false })}>Back</button></div>;
}
const renderIn = (card) => render(
  <MemoryRouter initialEntries={['/analytics']}><NavigationProvider seed={false}>
    <Routes>
      <Route path="/analytics" element={card} />
      <Route path="/recap/:week" element={<Recap />} />
    </Routes>
  </NavigationProvider></MemoryRouter>
);
const recapLink = (sheet) => within(sheet).getAllByRole('link').find((a) => a.getAttribute('href').startsWith('/recap/'));

beforeEach(() => {
  clearKept();
  jest.useFakeTimers({ doNotFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'] });
  jest.setSystemTime(new Date(2026, 11, 16, 12));
  getWeeklyFrequencyAnalytics.mockResolvedValue({
    weekly_frequency: [3, 2, 4, 1].map((dayCount, i) => ({ week: `2026-W${48 + i}`, dayCount, goal: 3 })),
  });
  getHabitGoal.mockResolvedValue({
    days_per_week: 3, pending: null, suggested_days_per_week: null, break: null,
    week: { starts_on: '2026-12-14', workout_days: ['2026-12-14'], done: 1, status: 'on_track' },
    streak: { current: 4, longest: 6, forgiven: 0, recent: { met: 3, of: 4 } },
  });
});
afterEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
});

test('the Weekly goal card opens the Streak sheet: a week opens its recap, back reopens the sheet', async () => {
  renderIn(<HabitGoalCard />);
  fireEvent.click(await screen.findByRole('button', { name: 'Weekly goal' }));
  const sheet = await screen.findByRole('dialog');
  expect(sheet).toHaveTextContent('Streak');
  expect(sheet).toHaveTextContent(/4\s*weeks in a row/);
  await within(sheet).findAllByRole('link');
  fireEvent.click(recapLink(sheet));
  expect(await screen.findByText('recap page')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(await screen.findByRole('dialog')).toHaveTextContent('Streak');
});

test('Consistency\'s Average opens its sheet: a week opens its recap, back reopens the sheet', async () => {
  renderIn(<ConsistencyCard />);
  fireEvent.click(await screen.findByRole('button', { name: /days a week/ }));
  const sheet = await screen.findByRole('dialog');
  expect(sheet).toHaveTextContent('Average');
  expect(sheet).toHaveTextContent(/3\.0\s*days a week/);
  fireEvent.click(recapLink(sheet));
  expect(await screen.findByText('recap page')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(await screen.findByRole('dialog')).toHaveTextContent('Average');
});
