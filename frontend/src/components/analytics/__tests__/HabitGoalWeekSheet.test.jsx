// Consistency sheet states (goal-scopes 07): open without its weeks = loading or an error with Retry; "Nothing to count
// yet" only once the weeks loaded and are empty. The sheet is held open here; opening it is in StatDetailCards.test.jsx.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { NavigationProvider } from '../../../contexts/NavigationContext';
import HabitGoalWeek from '../cards/HabitGoalWeek';
import { useConsistencyWeeks } from '../../../hooks/useConsistencyWeeks';

jest.mock('../../../hooks/useConsistencyWeeks', () => ({ useConsistencyWeeks: jest.fn() }));
jest.mock('../../../contexts/NavigationContext', () => ({
  ...jest.requireActual('../../../contexts/NavigationContext'),
  useSheetState: () => [true, () => {}],
}));

const goal = {
  days_per_week: 3, pending: null, suggested_days_per_week: null, break: null,
  week: { starts_on: '2026-12-14', workout_days: ['2026-12-14'], done: 1, status: 'on_track' },
  streak: { current: 4, longest: 6, forgiven: 0, recent: { met: 3, of: 4 } },
};
const reload = jest.fn();
const renderWith = (weeks) => {
  useConsistencyWeeks.mockReturnValue({ reload, ...weeks });
  render(
    <MemoryRouter><NavigationProvider seed={false}>
      <HabitGoalWeek goal={goal} today="2026-12-16" onEdit={() => {}} />
    </NavigationProvider></MemoryRouter>
  );
  return screen.findByRole('dialog', { name: 'Consistency' });
};

beforeEach(() => reload.mockClear());

test('weeks still loading: the sheet shows loading, no verdict', async () => {
  const sheet = await renderWith({ data: undefined, status: 'loading', error: null });
  expect(within(sheet).getByRole('status', { name: 'Loading Consistency' })).toBeInTheDocument();
  expect(sheet).not.toHaveTextContent('Nothing to count yet');
  expect(within(sheet).queryByRole('alert')).not.toBeInTheDocument();
});

test('weeks failed: the sheet says so and Retry fetches them again', async () => {
  const sheet = await renderWith({ data: undefined, status: 'error', error: new Error('down') });
  const alert = within(sheet).getByRole('alert');
  expect(alert).toHaveTextContent("Couldn't load consistency");
  expect(sheet).not.toHaveTextContent('Nothing to count yet');
  expect(within(sheet).queryByRole('status')).not.toBeInTheDocument();
  fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
  expect(reload).toHaveBeenCalledTimes(1);
});

test('weeks loaded and empty: "Nothing to count yet", neither loading nor error', async () => {
  const sheet = await renderWith({ data: [], status: 'ready', error: null });
  expect(within(sheet).getByRole('heading', { name: 'Nothing to count yet' })).toBeInTheDocument();
  expect(within(sheet).queryByRole('status')).not.toBeInTheDocument();
  expect(within(sheet).queryByRole('alert')).not.toBeInTheDocument();
});
