import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import HabitGoalCard from '../cards/HabitGoalCard';
import { cancelBreak, changeBreak, getHabitGoal, getWeeklyFrequencyAnalytics, planBreak, removeHabitGoal, setHabitGoal } from '../../../api';
import { clearKept } from '../../../utils/keptPages';

jest.mock('../../../api', () => ({
  getHabitGoal: jest.fn(),
  getWeeklyFrequencyAnalytics: jest.fn(),
  setHabitGoal: jest.fn(),
  removeHabitGoal: jest.fn(),
  planBreak: jest.fn(),
  changeBreak: jest.fn(),
  cancelBreak: jest.fn(),
}));

let mockUsername;
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ username: mockUsername }) }));

const at = (day, hour = 12) => jest.setSystemTime(new Date(2026, 11, day, hour));

const goalOf = ({ days = 3, status = 'on_track', trained = [14], pending = null, suggested = null, streak = null, brk = null } = {}) => ({
  days_per_week: days,
  pending,
  week: { starts_on: '2026-12-14', workout_days: trained.map((d) => `2026-12-${d}`), done: trained.length, status },
  suggested_days_per_week: suggested,
  streak,
  break: brk,
});
const breakOf = (starts_on, ends_on, weeks) => ({ id: 7, starts_on, ends_on, weeks });
const streakOf = (current, longest, forgiven, met, of) => ({ current, longest, forgiven, recent: { met, of } });
const noGoal = (more) => goalOf({ days: null, status: null, trained: [], ...more });

// days trained per week, oldest first, ending with the current week (2026-W51)
const weeksOf = (counts, goal = 3) => ({
  weekly_frequency: counts.map((dayCount, i) => ({ week: `2026-W${51 - counts.length + 1 + i}`, dayCount, workoutCount: dayCount, goal })),
});
const show = async (goal, weeks = weeksOf([])) => {
  clearKept(); // each one is a newly opened app
  getHabitGoal.mockResolvedValue(goal);
  getWeeklyFrequencyAnalytics.mockResolvedValue(weeks);
  const view = render(<HabitGoalCard />);
  await waitFor(() => expect(screen.queryByTestId('habit-goal-loading')).not.toBeInTheDocument());
  return view;
};
const button = (name) => screen.getByRole('button', { name });
const radio = (name) => screen.getByRole('radio', { name });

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
  expect(screen.getByText("On track")).toBeInTheDocument();
  expect(screen.getByText("2 of 3 days")).toBeInTheDocument();
  expect(screen.getAllByRole('listitem').map((li) => li.getAttribute('aria-label'))).toEqual([
    'Monday, trained', 'Tuesday, trained', 'Wednesday, today', 'Thursday, upcoming', 'Friday, upcoming', 'Saturday, upcoming', 'Sunday, upcoming',
  ]);
});

test('a day trained today is both checked and today', async () => {
  await show(goalOf({ trained: [16] }));
  expect(screen.getByRole('listitem', { name: 'Wednesday, today, trained' })).toBeInTheDocument();
  expect(screen.getByText("1 of 3 days")).toBeInTheDocument();
});

test('done', async () => {
  await show(goalOf({ status: 'done', trained: [14, 15, 16] }));
  expect(screen.getByText('Done')).toBeInTheDocument();
  expect(screen.getByText('3 of 3 days')).toBeInTheDocument();
});

test.each([
  ['several days left', 18, 4, [14], '1 of 4 days'],
  ['today already trained', 18, 4, [14, 18], '2 of 4 days'],
  ['only today left', 20, 3, [14, 15], '2 of 3 days'],
  ['only tomorrow left', 19, 3, [14, 19], '2 of 3 days'],
])('last chance, %s', async (_, today, days, trained, line) => {
  at(today);
  await show(goalOf({ days, trained, status: 'last_chance' }));
  expect(screen.getByText('Last chance')).toBeInTheDocument();
  expect(screen.getByText(line)).toBeInTheDocument();
});

test('a missed week shows only the count', async () => {
  at(20);
  await show(goalOf({ status: 'missed' }));
  expect(screen.getByText('1 of 3 days')).toBeInTheDocument();
  expect(screen.queryByText(/track|doable|hit|missed|behind|Train/i)).not.toBeInTheDocument();
});

test.each(['done', 'on_track', 'last_chance', 'missed', 'break'])('no warning colors when %s', async (status) => {
  const { container } = await show(goalOf({ status, brk: status === 'break' ? breakOf('2026-12-14', '2026-12-20', 1) : null }));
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
  expect(screen.getByText("On track")).toBeInTheDocument();
});

test('loading, then an error with Retry', async () => {
  getHabitGoal.mockRejectedValueOnce(new Error('offline'));
  render(<HabitGoalCard />);
  expect(screen.getByTestId('habit-goal-loading')).toBeInTheDocument();
  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your weekly goal");
  getHabitGoal.mockResolvedValue(goalOf());
  fireEvent.click(button('Retry'));
  expect(await screen.findByText("On track")).toBeInTheDocument();
});

test('setup: the suggestion is picked, and saving shows the week', async () => {
  await show(noGoal({ suggested: 2 }));
  expect(screen.getByText(/You've averaged about 2 a week lately/)).toBeInTheDocument();
  expect(screen.getAllByRole('radio', { name: /days? a week$/ })).toHaveLength(7);
  expect(radio('2 days a week')).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(radio('4 days a week'));
  setHabitGoal.mockResolvedValue(goalOf({ days: 4 }));
  fireEvent.click(button('Aim for 4 a week'));
  expect(await screen.findByText("On track")).toBeInTheDocument();
  expect(setHabitGoal).toHaveBeenCalledWith(4, '2026-12-16');
  expect(screen.getByRole('region', { name: 'Weekly goal' })).toHaveFocus();
});

test('setup without a history says nothing about an average and picks nothing', async () => {
  await show(noGoal());
  expect(screen.queryByText(/averaged/)).not.toBeInTheDocument();
  expect(button('Set goal')).toBeDisabled();
  fireEvent.click(radio('1 day a week'));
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
  expect(await screen.findByText("On track")).toBeInTheDocument();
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
  expect(radio('3 days a week')).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(radio('5 days a week'));
  setHabitGoal.mockResolvedValue(goalOf({ pending: { days_per_week: 5, starts_on: '2026-12-21' } }));
  fireEvent.click(button('Aim for 5 a week'));
  expect(await screen.findByText('5 a week from Monday')).toBeInTheDocument();
  fireEvent.click(await screen.findByRole('button', { name: 'Edit weekly goal' }));
  expect(radio('5 days a week')).toHaveAttribute('aria-checked', 'true');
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

test('removing the goal in the sheet puts the focus on "Set a weekly goal"', async () => {
  await show(goalOf());
  const opener = button('Edit weekly goal');
  opener.focus();
  fireEvent.click(opener);
  removeHabitGoal.mockResolvedValue(noGoal());
  fireEvent.click(button('Remove goal'));
  const link = await screen.findByRole('button', { name: 'Set a weekly goal' });
  await waitFor(() => expect(link).toHaveFocus());
});

describe('focus after the dialog closes', () => {
  const edit = async (goal) => {
    await show(goal);
    const opener = button('Edit weekly goal');
    opener.focus();
    fireEvent.click(opener);
    await screen.findByRole('dialog');
  };

  test('it is a bottom sheet: subtitle, Close, and the main action pinned at the bottom', async () => {
    await edit(goalOf());
    const sheet = screen.getByRole('dialog', { name: /How many days/ });
    expect(sheet).toHaveAccessibleDescription('Pick something you can keep.');
    const footer = within(sheet).getByTestId('sheet-footer');
    expect(within(footer).getByRole('button', { name: /^Aim for \d a week$/ })).toBeInTheDocument();
    expect(within(footer).getByRole('button', { name: 'Remove goal' })).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(button('Edit weekly goal')).toHaveFocus());
  });

  test('Escape returns it to the button that opened the dialog', async () => {
    await edit(goalOf());
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(button('Edit weekly goal')).toHaveFocus());
  });

  test('so does saving a change', async () => {
    await edit(goalOf());
    setHabitGoal.mockResolvedValue(goalOf({ pending: { days_per_week: 5, starts_on: '2026-12-21' } }));
    fireEvent.click(radio('5 days a week'));
    fireEvent.click(button('Aim for 5 a week'));
    await waitFor(() => expect(button('Edit weekly goal')).toHaveFocus());
  });

  test('the dialog stays open while a save is in flight, so a failure is seen', async () => {
    await edit(goalOf());
    let fail;
    setHabitGoal.mockReturnValue(new Promise((_, reject) => { fail = reject; }));
    fireEvent.click(radio('5 days a week'));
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

describe('Streak', () => {
  // the Streak is part of the line under the Week Status; forgiven weeks, the longest one and recent weeks are in the sheet
  test('follows the count', async () => {
    await show(goalOf({ streak: streakOf(11, 11, 1, 11, 12) }));
    expect(screen.getByText('1 of 3 days · 11 weeks in a row')).toBeInTheDocument();
  });

  test('first week just met: one week, and no "0 of 0"', async () => {
    await show(goalOf({ status: 'done', streak: streakOf(1, 1, 0, 0, 0) }));
    expect(screen.getByText('1 of 3 days · 1 week in a row')).toBeInTheDocument();
    expect(screen.queryByText(/0 of 0|Recent weeks/)).not.toBeInTheDocument();
  });

  test('after one ends, the count stands alone', async () => {
    await show(goalOf({ streak: streakOf(0, 9, 0, 8, 12) }));
    expect(screen.getByText('1 of 3 days')).toBeInTheDocument();
    expect(screen.queryByText(/in a row|streak|ended|lost|0 weeks/i)).not.toBeInTheDocument();
  });

  test.each([['null', null], ['no finished week', streakOf(0, 0, 0, 0, 0)]])('hidden when there is nothing to show: %s', async (_, streak) => {
    await show(goalOf({ streak }));
    expect(screen.queryByText(/streak|in a row|Recent weeks/i)).not.toBeInTheDocument();
  });
});

describe('consistency row', () => {
  const strip = () => screen.queryByTestId('week-strip');

  test('says the run in words beside a decorative strip of 12 weeks', async () => {
    await show(goalOf({ trained: [14] }), weeksOf([1, 3, 3, 3, 1]));
    expect(await screen.findByRole('button', { name: '3 days a week for 3 weeks' })).toBeInTheDocument();
    expect(strip()).toHaveAttribute('aria-hidden', 'true');
    expect(strip().children).toHaveLength(12);
  });

  test('back in front on a later day the row is asked for again; a failed refresh keeps what is shown', async () => {
    const comeBack = () => act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    await show(goalOf({ trained: [14] }), weeksOf([1, 3, 3, 3, 1]));
    expect(await screen.findByRole('button', { name: '3 days a week for 3 weeks' })).toBeInTheDocument();

    getWeeklyFrequencyAnalytics.mockRejectedValue(new Error('offline'));
    await comeBack();
    expect(screen.getByRole('button', { name: '3 days a week for 3 weeks' })).toBeInTheDocument();

    at(17);
    getWeeklyFrequencyAnalytics.mockResolvedValue(weeksOf([1, 3, 3, 3, 3]));
    await comeBack();
    expect(await screen.findByRole('button', { name: '3 days a week for 4 weeks' })).toBeInTheDocument();
    expect(getWeeklyFrequencyAnalytics).toHaveBeenLastCalledWith('2026-06-22', '2026-12-17');
  });

  test('after the goal is changed the row is asked for again, and stays meanwhile', async () => {
    await show(goalOf({ trained: [14] }), weeksOf([1, 3, 3, 3, 1]));
    expect(await screen.findByRole('button', { name: '3 days a week for 3 weeks' })).toBeInTheDocument();
    setHabitGoal.mockResolvedValue(goalOf({ days: 4, trained: [14] }));
    getWeeklyFrequencyAnalytics.mockResolvedValue(weeksOf([3, 0, 2, 1]));
    fireEvent.click(button('Edit weekly goal'));
    fireEvent.click(screen.getAllByRole('radio')[3]);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Aim for 4/ })); });
    expect(await screen.findByRole('button', { name: 'Averaging 2 days a week' })).toBeInTheDocument();
    expect(getWeeklyFrequencyAnalytics).toHaveBeenCalledTimes(2);
  });

  test('the current week joins the run once it is there', async () => {
    await show(goalOf({ status: 'done', trained: [14, 15, 16] }), weeksOf([1, 3, 3, 3, 3]));
    expect(await screen.findByRole('button', { name: '3 days a week for 4 weeks' })).toBeInTheDocument();
  });

  test('no run: the average', async () => {
    await show(goalOf(), weeksOf([3, 0, 2, 1]));
    expect(await screen.findByRole('button', { name: 'Averaging 2 days a week' })).toBeInTheDocument();
  });

  test('no row with nothing to say, and the rest of the card stays', async () => {
    await show(goalOf({ trained: [14] }), weeksOf([1]));
    await waitFor(() => expect(getWeeklyFrequencyAnalytics).toHaveBeenCalled());
    await act(async () => {});
    expect(strip()).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /a week/ })).not.toBeInTheDocument();
    expect(screen.getByText('On track')).toBeInTheDocument();
    expect(button('Edit weekly goal')).toBeInTheDocument();
  });

  test('no row when the weeks fail to load', async () => {
    getHabitGoal.mockResolvedValue(goalOf());
    clearKept();
    getWeeklyFrequencyAnalytics.mockRejectedValue(new Error('offline'));
    render(<HabitGoalCard />);
    expect(await screen.findByText('On track')).toBeInTheDocument();
    await act(async () => {});
    expect(strip()).not.toBeInTheDocument();
  });

  test('without a goal there is no row and the weeks are not asked for', async () => {
    await show(noGoal({ suggested: 3 }), weeksOf([3, 3, 3, 1]));
    expect(screen.getByText('How many days a week do you want to train?')).toBeInTheDocument();
    expect(strip()).not.toBeInTheDocument();
    expect(getWeeklyFrequencyAnalytics).not.toHaveBeenCalled();
  });
});

describe('Break', () => {
  const coming = breakOf('2026-12-21', '2027-01-03', 2);
  const edit = () => fireEvent.click(button('Edit weekly goal'));
  const openPlan = () => { edit(); fireEvent.click(button('Taking time off?')); };

  test('a Break week: when it ends, the Streak is safe, ring and days stay', async () => {
    await show(goalOf({ status: 'break', streak: streakOf(5, 9, 0, 5, 6), brk: breakOf('2026-12-14', '2027-01-03', 3) }));
    expect(screen.getByText('On a break')).toBeInTheDocument();
    expect(screen.getByText('Back Monday, Jan 4')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '1 of 3 days this week' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(7);
    expect(screen.queryByText(/^Break from/)).not.toBeInTheDocument();
    expect(screen.queryByText(/in a row/)).not.toBeInTheDocument(); // the Break line stands alone
  });

  test('Break weeks are left out of the consistency row', async () => {
    const brk = breakOf('2026-12-07', '2026-12-20', 2); // last week and this one
    await show(goalOf({ status: 'break', trained: [], brk }), weeksOf([3, 3, 0, 0]));
    expect(await screen.findByRole('button', { name: '3 days a week for 2 weeks' })).toBeInTheDocument();
    expect(screen.getByText('On a break')).toBeInTheDocument();
  });

  test('a Break week without a Streak', async () => {
    await show(goalOf({ status: 'break', streak: streakOf(0, 9, 0, 5, 6), brk: breakOf('2026-12-14', '2026-12-20', 1) }));
    expect(screen.getByText('Back Monday, Dec 21')).toBeInTheDocument();
  });

  test('a coming Break is one quiet line; planning is offered only in the dialog', async () => {
    await show(goalOf({ brk: coming }));
    expect(screen.getByText('Break from Dec 21 to Jan 3')).toBeInTheDocument();
    expect(screen.getByText("On track")).toBeInTheDocument();
    edit();
    expect(screen.queryByRole('button', { name: 'Taking time off?' })).not.toBeInTheDocument();
  });

  test('plan one: this week, next week or a later Monday, 1-4 weeks, dates in words', async () => {
    await show(goalOf());
    expect(screen.queryByText('Taking time off?')).not.toBeInTheDocument();
    openPlan();
    expect(screen.getByRole('heading', { name: 'Plan a break' })).toHaveFocus();
    const starts = screen.getByLabelText('Starts');
    expect([...starts.options].map((o) => o.textContent)).toEqual([
      'This week (Dec 14)', 'Next week (Dec 21)', 'Dec 28', 'Jan 4', 'Jan 11', 'Jan 18', 'Jan 25', 'Feb 1', 'Feb 8',
    ]);
    expect(screen.getByText('Monday, Dec 21 to Sunday, Dec 27. Back on Monday, Dec 28.')).toBeInTheDocument();
    fireEvent.change(starts, { target: { value: '2026-12-28' } });
    fireEvent.click(radio('2 weeks'));
    expect(screen.getByText('Monday, Dec 28 to Sunday, Jan 10. Back on Monday, Jan 11.')).toBeInTheDocument();
    planBreak.mockResolvedValue(goalOf({ brk: breakOf('2026-12-28', '2027-01-10', 2) }));
    fireEvent.click(button('Plan break'));
    expect(await screen.findByText('Break from Dec 28 to Jan 10')).toBeInTheDocument();
    expect(planBreak).toHaveBeenCalledWith('2026-12-28', 2, '2026-12-16');
    await waitFor(() => expect(button('Edit weekly goal')).toHaveFocus());
  });

  test('Back returns to the goal', async () => {
    await show(goalOf());
    openPlan();
    fireEvent.click(button('Back'));
    expect(screen.getByRole('heading', { name: /How many days/ })).toHaveFocus();
    expect(button('Taking time off?')).toBeInTheDocument();
  });

  test('stays open while saving and says what the server refused', async () => {
    await show(goalOf());
    openPlan();
    let fail;
    planBreak.mockReturnValue(new Promise((_, reject) => { fail = reject; }));
    fireEvent.click(button('Plan break'));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    const text = 'You have a Break from Jan 4 to Jan 17. Leave at least one week between Breaks.';
    await act(async () => fail({ response: { data: { error: { code: 'invalid', message: 'raw', fields: { starts_on: [text] } } } } }));
    expect(screen.getByRole('alert')).toHaveTextContent(text);

    planBreak.mockRejectedValue(new Error('offline'));
    fireEvent.click(button('Plan break'));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent("Couldn't save. Please try again."));
  });

  test('change the length of a coming Break', async () => {
    await show(goalOf({ brk: coming }));
    edit();
    fireEvent.click(button('Change length'));
    expect(radio('2 weeks')).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(radio('1 week'));
    changeBreak.mockResolvedValue(goalOf({ brk: breakOf('2026-12-21', '2026-12-27', 1) }));
    fireEvent.click(button('Save'));
    expect(await screen.findByText('Break from Dec 21 to Dec 27')).toBeInTheDocument();
    expect(changeBreak).toHaveBeenCalledWith(7, 1, '2026-12-16');
  });

  test('cancel a coming Break', async () => {
    await show(goalOf({ brk: coming }));
    edit();
    expect(screen.queryByText(/can't be undone/)).not.toBeInTheDocument();
    cancelBreak.mockResolvedValue(goalOf());
    fireEvent.click(button('Cancel break'));
    await waitFor(() => expect(screen.queryByText(/^Break from/)).not.toBeInTheDocument());
    expect(cancelBreak).toHaveBeenCalledWith(7, '2026-12-16');
  });

  test('a running Break: in its first week it just ends', async () => {
    await show(goalOf({ status: 'break', brk: breakOf('2026-12-14', '2026-12-27', 2) }));
    edit();
    expect(screen.getByText('On a break until Dec 27')).toBeInTheDocument();
    expect(button('End break')).toBeInTheDocument();
    expect(screen.queryByText(/can't be undone/)).not.toBeInTheDocument();
  });

  test('after a week, ending says it is final, and passed weeks are not offered as a length', async () => {
    await show(goalOf({ status: 'break', brk: breakOf('2026-12-07', '2026-12-27', 3) }));
    edit();
    expect(screen.getByText(/can't be undone/)).toBeInTheDocument();
    cancelBreak.mockRejectedValue({ response: { data: { error: { code: 'break_over', message: 'This Break is already over.' } } } });
    fireEvent.click(button('End break'));
    expect(await screen.findByRole('alert')).toHaveTextContent('This Break is already over.');
    fireEvent.click(button('Change length'));
    expect(screen.queryByRole('button', { name: '1 week' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('radio', { name: /^\d weeks$/ })).toHaveLength(3);
  });

  test('the last of four weeks has no other length', async () => {
    await show(goalOf({ status: 'break', brk: breakOf('2026-11-23', '2026-12-20', 4) }));
    edit();
    expect(screen.queryByRole('button', { name: 'Change length' })).not.toBeInTheDocument();
  });

  test('a Break left after the goal was removed can still be cancelled', async () => {
    localStorage.setItem('habitGoalSetupHidden:noah', '1');
    await show(noGoal({ brk: coming }));
    fireEvent.click(button('Set a weekly goal'));
    expect(button('Cancel break')).toBeInTheDocument();
  });
});

test('left open past midnight, the dialog fetches the new day first', async () => {
  await show(goalOf());
  expect(getHabitGoal).toHaveBeenLastCalledWith('2026-12-16');
  at(17);
  fireEvent.click(button('Edit weekly goal'));
  await waitFor(() => expect(getHabitGoal).toHaveBeenLastCalledWith('2026-12-17'));
  expect(await screen.findByRole('dialog')).toBeInTheDocument();
});

describe('what was picked but not saved', () => {
  const escape = () => fireEvent.keyDown(document.activeElement, { key: 'Escape' });
  const edit = async () => fireEvent.click(await screen.findByRole('button', { name: 'Edit weekly goal' }));

  test('the goal is there on reopening, and gone once saved', async () => {
    await show(goalOf());
    await edit();
    fireEvent.click(radio('5 days a week'));
    escape();
    await edit();
    expect(radio('5 days a week')).toHaveAttribute('aria-checked', 'true');
    setHabitGoal.mockResolvedValue(goalOf({ days: 2 })); // say it changed on another phone
    fireEvent.click(button('Aim for 5 a week'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await edit();
    expect(radio('2 days a week')).toHaveAttribute('aria-checked', 'true');
  });

  test('the Break is there on reopening, and gone once saved', async () => {
    const plan = async () => { await edit(); fireEvent.click(button('Taking time off?')); };
    await show(goalOf());
    await plan();
    fireEvent.click(radio('3 weeks'));
    escape();
    await plan();
    expect(radio('3 weeks')).toHaveAttribute('aria-checked', 'true');
    planBreak.mockResolvedValue(goalOf()); // and cancelled on another phone
    fireEvent.click(button('Plan break'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await plan();
    expect(radio('1 week')).toHaveAttribute('aria-checked', 'true');
  });
});
