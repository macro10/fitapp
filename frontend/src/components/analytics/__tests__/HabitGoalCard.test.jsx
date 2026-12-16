import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import HabitGoalCard from '../cards/HabitGoalCard';
import { getHabitGoal, removeHabitGoal, setHabitGoal } from '../../../api';

jest.mock('../../../api', () => ({
  getHabitGoal: jest.fn(),
  setHabitGoal: jest.fn(),
  removeHabitGoal: jest.fn(),
}));

let mockUsername;
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ username: mockUsername }) }));

const at = (day, hour = 12) => jest.setSystemTime(new Date(2026, 11, day, hour));

const goalOf = ({ days = 3, status = 'on_track', trained = [14], pending = null, suggested = null } = {}) => ({
  days_per_week: days,
  pending,
  week: { starts_on: '2026-12-14', workout_days: trained.map((d) => `2026-12-${d}`), done: trained.length, status },
  suggested_days_per_week: suggested,
});
const noGoal = (more) => goalOf({ days: null, status: null, trained: [], ...more });

const show = async (goal) => {
  getHabitGoal.mockResolvedValue(goal);
  const view = render(<HabitGoalCard />);
  await waitFor(() => expect(screen.queryByTestId('habit-goal-loading')).not.toBeInTheDocument());
  return view;
};
const button = (name) => screen.getByRole('button', { name });

beforeEach(() => {
  jest.useFakeTimers();
  at(16); // Wednesday
  jest.resetAllMocks();
  localStorage.clear();
  mockUsername = 'noah';
});
afterEach(() => jest.useRealTimers());

test('on track: ring, words and the seven days', async () => {
  await show(goalOf({ trained: [14, 15] }));
  expect(screen.getByRole('img', { name: '2 of 3 days this week' })).toBeInTheDocument();
  expect(screen.getByText("You're on track")).toBeInTheDocument();
  expect(screen.getByText("One more day by Sunday and you've hit your week.")).toBeInTheDocument();
  expect(screen.getAllByRole('listitem').map((li) => li.getAttribute('aria-label'))).toEqual([
    'Monday, trained', 'Tuesday, trained', 'Wednesday, today', 'Thursday', 'Friday', 'Saturday', 'Sunday',
  ]);
});

test('a day trained today is both checked and today', async () => {
  await show(goalOf({ trained: [16] }));
  expect(screen.getByRole('listitem', { name: 'Wednesday, today, trained' })).toBeInTheDocument();
  expect(screen.getByText("2 more days by Sunday and you've hit your week.")).toBeInTheDocument();
});

test('done', async () => {
  await show(goalOf({ status: 'done', trained: [14, 15, 16] }));
  expect(screen.getByText('You hit your week')).toBeInTheDocument();
  expect(screen.getByText('3 days trained this week.')).toBeInTheDocument();
});

test.each([
  ['several days left', 18, 4, [14], 'Train each day through Sunday, 3 days in all.'],
  ['today already trained', 18, 4, [14, 18], 'Train each day from tomorrow through Sunday, 2 days in all.'],
  ['only today left', 20, 3, [14, 15], "Train today and you've hit your week."],
  ['only tomorrow left', 19, 3, [14, 19], "Train on Sunday and you've hit your week."],
])('last chance, %s', async (_, today, days, trained, line) => {
  at(today);
  await show(goalOf({ days, trained, status: 'last_chance' }));
  expect(screen.getByText('Still doable')).toBeInTheDocument();
  expect(screen.getByText(line)).toBeInTheDocument();
});

test('a missed week shows only the count', async () => {
  at(20);
  await show(goalOf({ status: 'missed' }));
  expect(screen.getByText('1 of 3 this week')).toBeInTheDocument();
  expect(screen.queryByText(/track|doable|hit|missed|behind|Train/i)).not.toBeInTheDocument();
});

test.each(['done', 'on_track', 'last_chance', 'missed'])('no warning colors when %s', async (status) => {
  const { container } = await show(goalOf({ status }));
  expect(container.innerHTML).not.toMatch(/red-|yellow|amber|orange|destructive/);
});

test('asks for the local date, and again when the page is shown', async () => {
  at(16, 1); // 1 AM
  await show(goalOf());
  expect(getHabitGoal).toHaveBeenLastCalledWith('2026-12-16');
  at(17);
  getHabitGoal.mockResolvedValue(goalOf({ trained: [14, 17] }));
  fireEvent(document, new Event('visibilitychange'));
  expect(await screen.findByRole('listitem', { name: 'Thursday, today, trained' })).toBeInTheDocument();
  expect(getHabitGoal).toHaveBeenLastCalledWith('2026-12-17');

  // a failed refresh keeps what is shown
  getHabitGoal.mockRejectedValue(new Error('offline'));
  await act(async () => { fireEvent(document, new Event('visibilitychange')); });
  expect(screen.getByText("You're on track")).toBeInTheDocument();
});

test('loading, then an error with Retry', async () => {
  getHabitGoal.mockRejectedValueOnce(new Error('offline'));
  render(<HabitGoalCard />);
  expect(screen.getByTestId('habit-goal-loading')).toBeInTheDocument();
  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your weekly goal");
  getHabitGoal.mockResolvedValue(goalOf());
  fireEvent.click(button('Retry'));
  expect(await screen.findByText("You're on track")).toBeInTheDocument();
});

test('setup: the suggestion is picked, and saving shows the week', async () => {
  await show(noGoal({ suggested: 2 }));
  expect(screen.getByText(/You've averaged about 2 a week lately/)).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: /days? a week$/ })).toHaveLength(7);
  expect(button('2 days a week')).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(button('4 days a week'));
  setHabitGoal.mockResolvedValue(goalOf({ days: 4 }));
  fireEvent.click(button('Aim for 4 a week'));
  expect(await screen.findByText("You're on track")).toBeInTheDocument();
  expect(setHabitGoal).toHaveBeenCalledWith(4, '2026-12-16');
  expect(screen.getByRole('region', { name: 'Weekly goal' })).toHaveFocus();
});

test('setup without a history says nothing about an average and picks nothing', async () => {
  await show(noGoal());
  expect(screen.queryByText(/averaged/)).not.toBeInTheDocument();
  expect(button('Set goal')).toBeDisabled();
  fireEvent.click(button('1 day a week'));
  expect(button('Aim for 1 a week')).toBeEnabled();
});

test('a failed save keeps the choice', async () => {
  await show(noGoal({ suggested: 2 }));
  setHabitGoal.mockRejectedValue(new Error('offline'));
  fireEvent.click(button('Aim for 2 a week'));
  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save");
  expect(button('Aim for 2 a week')).toBeEnabled();
});

test('"Not now" leaves a small link, remembered per user', async () => {
  const { unmount } = await show(noGoal({ suggested: 2 }));
  fireEvent.click(button('Not now'));
  expect(screen.queryByText(/How many days/)).not.toBeInTheDocument();
  unmount();

  const second = await show(noGoal({ suggested: 2 }));
  fireEvent.click(button('Set a weekly goal'));
  const dialog = screen.getByRole('dialog', { name: /How many days/ });
  expect(within(dialog).queryByRole('button', { name: 'Remove goal' })).not.toBeInTheDocument();
  setHabitGoal.mockResolvedValue(goalOf({ days: 2 }));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Aim for 2 a week' }));
  expect(await screen.findByText("You're on track")).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  second.unmount();

  mockUsername = 'sam';
  await show(noGoal());
  expect(screen.getByText(/How many days/)).toBeInTheDocument();
});

test('works when the browser blocks localStorage', async () => {
  const blocked = () => { throw new Error('blocked'); };
  const get = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
  const set = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
  await show(noGoal());
  fireEvent.click(button('Not now'));
  expect(button('Set a weekly goal')).toBeInTheDocument();
  get.mockRestore();
  set.mockRestore();
});

test('Edit changes the goal and shows the coming change in one line', async () => {
  await show(goalOf());
  fireEvent.click(button('Edit weekly goal'));
  expect(button('3 days a week')).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(button('5 days a week'));
  setHabitGoal.mockResolvedValue(goalOf({ pending: { days_per_week: 5, starts_on: '2026-12-21' } }));
  fireEvent.click(button('Aim for 5 a week'));
  expect(await screen.findByText('5 a week from Monday')).toBeInTheDocument();
  fireEvent.click(await screen.findByRole('button', { name: 'Edit weekly goal' }));
  expect(button('5 days a week')).toHaveAttribute('aria-pressed', 'true');
});

test('Remove goal: from Monday, and it can be taken back', async () => {
  await show(goalOf());
  fireEvent.click(button('Edit weekly goal'));
  removeHabitGoal.mockResolvedValue(goalOf({ pending: { days_per_week: null, starts_on: '2026-12-21' } }));
  fireEvent.click(button('Remove goal'));
  expect(await screen.findByText('No weekly goal from Monday')).toBeInTheDocument();
  expect(removeHabitGoal).toHaveBeenCalledWith('2026-12-16');
  fireEvent.click(await screen.findByRole('button', { name: 'Edit weekly goal' }));
  expect(screen.queryByRole('button', { name: 'Remove goal' })).not.toBeInTheDocument();
  expect(button('Aim for 3 a week')).toBeEnabled();
});

test('a goal removed at once leaves the small link, not the setup card', async () => {
  await show(goalOf());
  fireEvent.click(button('Edit weekly goal'));
  removeHabitGoal.mockResolvedValue(noGoal());
  fireEvent.click(button('Remove goal'));
  expect(await screen.findByRole('button', { name: 'Set a weekly goal' })).toBeInTheDocument();
  expect(screen.queryByText(/How many days/)).not.toBeInTheDocument();
});

describe('focus after the dialog closes', () => {
  const edit = async (goal) => {
    await show(goal);
    const opener = button('Edit weekly goal');
    opener.focus();
    fireEvent.click(opener);
    await screen.findByRole('dialog');
  };

  test('Escape returns it to the button that opened the dialog', async () => {
    await edit(goalOf());
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(button('Edit weekly goal')).toHaveFocus());
  });

  test('so does saving a change', async () => {
    await edit(goalOf());
    setHabitGoal.mockResolvedValue(goalOf({ pending: { days_per_week: 5, starts_on: '2026-12-21' } }));
    fireEvent.click(button('5 days a week'));
    fireEvent.click(button('Aim for 5 a week'));
    await waitFor(() => expect(button('Edit weekly goal')).toHaveFocus());
  });

  test('the dialog stays open while a save is in flight, so a failure is seen', async () => {
    await edit(goalOf());
    let fail;
    setHabitGoal.mockReturnValue(new Promise((_, reject) => { fail = reject; }));
    fireEvent.click(button('5 days a week'));
    fireEvent.click(button('Aim for 5 a week'));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await act(async () => fail(new Error('offline')));
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't save");
  });

  test('"Not now" moves it to the section', async () => {
    await show(noGoal());
    fireEvent.click(button('Not now'));
    expect(screen.getByRole('region', { name: 'Weekly goal' })).toHaveFocus();
  });
});
