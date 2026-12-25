// Progress stats that open a Stat Detail sheet: the Weekly goal card's consistency row and Consistency's Average.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { NavigationProvider, useNav } from '../../../contexts/NavigationContext';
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

test('the Weekly goal card\'s consistency row opens the Consistency sheet: a week opens its recap, back reopens the sheet', async () => {
  renderIn(<HabitGoalCard />);
  expect(await screen.findByText('1 of 3 days · 4 weeks in a row')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Weekly goal' })).not.toBeInTheDocument(); // the card itself opens nothing
  fireEvent.click(await screen.findByRole('button', { name: /^(Averaging )?\d days? a week/ }));
  const sheet = await screen.findByRole('dialog');
  expect(sheet).toHaveAccessibleName('Consistency');
  expect(within(sheet).getByRole('heading', { name: 'Averaging 3 days a week' })).toBeInTheDocument();
  expect(sheet).toHaveTextContent('Your goal is 3 days. You met it in 2 of the last 3 weeks.');
  expect(within(sheet).getByRole('img', { name: /^Days trained per week, last 4 weeks\. Goal met in 2 of 3 full weeks/ })).toBeInTheDocument();
  expect(sheet).toHaveTextContent(/Streak\s*4 weeks/);
  expect(sheet).toHaveTextContent(/Longest streak\s*6 weeks/);
  expect(sheet).toHaveTextContent(/Goal met\s*3 of 4 recent weeks/);
  expect(sheet).not.toHaveTextContent('Forgiven');
  expect(within(sheet).queryAllByRole('link')).toHaveLength(0); // the weeks wait behind "All weeks"
  const all = within(sheet).getByRole('button', { name: /^All weeks,? 4$/ });
  expect(all).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(all);
  expect(await within(sheet).findAllByRole('link')).toHaveLength(4);
  fireEvent.click(recapLink(sheet));
  expect(await screen.findByText('recap page')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  const again = await screen.findByRole('dialog');
  expect(again).toHaveAccessibleName('Consistency');
  expect(within(again).getAllByRole('link')).toHaveLength(4); // the weeks are still open
});

test('"Edit weekly goal" in the Consistency sheet opens the goal dialog in its place', async () => {
  renderIn(<HabitGoalCard />);
  fireEvent.click(await screen.findByRole('button', { name: /^(Averaging )?\d days? a week/ }));
  const sheet = await screen.findByRole('dialog', { name: 'Consistency' });
  fireEvent.click(within(sheet).getByRole('button', { name: 'Edit weekly goal' }));
  expect(await screen.findByText('How many days a week do you want to train?')).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Consistency' })).not.toBeInTheDocument());
});


const openConsistency = async () => {
  fireEvent.click(await screen.findByRole('button', { name: /^(Averaging )?\d days? a week/ }));
  return screen.findByRole('dialog', { name: 'Consistency' });
};

test('closing the Consistency sheet folds "All weeks" again', async () => {
  renderIn(<HabitGoalCard />);
  const sheet = await openConsistency();
  fireEvent.click(within(sheet).getByRole('button', { name: /^All weeks/ }));
  expect(await within(sheet).findAllByRole('link')).toHaveLength(4);
  fireEvent.keyDown(document.activeElement, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  const again = await openConsistency();
  expect(within(again).getByRole('button', { name: /^All weeks/ })).toHaveAttribute('aria-expanded', 'false');
  expect(within(again).queryAllByRole('link')).toHaveLength(0);
});
