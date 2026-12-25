import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { NavigationProvider, useNav } from '../../contexts/NavigationContext';
import StrengthGoalsCard from '../analytics/cards/StrengthGoalsCard';
import ReachedGoalsPage from '../goals/ReachedGoalsPage';
import SetGoalPage from '../goals/SetGoalPage';
import ExerciseSelectorPage from '../workoutLogger/ExerciseSelectorPage';
import {
  createStrengthGoal, deleteStrengthGoal, getStrengthGoalBest, getStrengthGoal, getStrengthGoals, updateStrengthGoal, getReachedStrengthGoals, getExerciseHistory,
} from '../../api';
import { clearKept } from '../../utils/keptPages';

jest.mock('../../api', () => ({
  createStrengthGoal: jest.fn(), deleteStrengthGoal: jest.fn(), getStrengthGoalBest: jest.fn(),
  getStrengthGoal: jest.fn(), getStrengthGoals: jest.fn(), updateStrengthGoal: jest.fn(),
  getReachedStrengthGoals: jest.fn(), getExerciseHistory: jest.fn(),
}));

let mockUnit = 'lb';
jest.mock('../../contexts/PreferencesContext', () => ({ useWeightUnit: () => mockUnit }));

const bench = { id: 1, name: 'Bench Press', muscle_group: 'chest', category: 'strength', body_weight_share: null };
const pullup = { id: 2, name: 'Pull Up', muscle_group: 'back', category: 'strength', body_weight_share: 100 };
const run = { id: 3, name: 'Running', muscle_group: 'legs', category: 'cardio', body_weight_share: null };

const mockExercises = [bench, pullup, run];
const mockLoadExercises = () => Promise.resolve();
jest.mock('../../contexts/ExerciseContext', () => ({
  useExercises: () => ({
    exercises: mockExercises, loading: false, loadExercises: mockLoadExercises, setExercises: () => {},
  }),
}));
const mockRecency = { lastCompletedMap: {}, lastDayMap: {} };
jest.mock('../../hooks/useExerciseRecency', () => ({ __esModule: true, default: () => mockRecency }));

const best = (weight, reps, value, extra = {}) => ({
  value, unit: 'lb', workout_id: 9, date: '2026-12-01T12:00:00Z',
  set: { weight, reps, weight_unit: 'lb', body_weight_share: null, body_weight_used: null, body_weight_used_unit: null, ...extra },
});
const benchBest = best(205, 5, 239.17);
/** The /best/ answer; the heaviest lifted set is the best one unless given. */
const startOf = (b, lifted = b && { weight: b.set.weight, weight_unit: b.set.weight_unit, reps: b.set.reps }) => ({ best: b, lifted });
const goal = (extra = {}) => ({
  id: 7, exercise: bench, weight: 225, weight_unit: 'lb', reps: 5, deadline: null, best: benchBest,
  start_e1rm: 239.17, target_e1rm: 262.5, progress: 46,
  trend: 'unknown', projected_month: null, deadline_outlook: null, points: [], ...extra,
});
const refused = (message) => ({ response: { status: 400, data: { error: { code: 'x', message } } } });

const WorkoutStub = () => {
  const { back } = useNav();
  return <div>workout view<button type="button" onClick={() => back({ slide: false })}>Back</button></div>;
};

const renderAt = (entry, history = ['/analytics']) =>
  render(
    <MemoryRouter initialEntries={[...history, entry]}><NavigationProvider seed={false}>
      <Routes>
        <Route path="/analytics" element={<StrengthGoalsCard />} />
        <Route path="/goals/new" element={<SetGoalPage />} />
        <Route path="/goals/reached" element={<ReachedGoalsPage />} />
        <Route path="/workouts/:id" element={<WorkoutStub />} />
        <Route path="/goals/:id" element={<SetGoalPage />} />
        <Route path="/workout/exercise-selector" element={<ExerciseSelectorPage />} />
      </Routes>
    </NavigationProvider></MemoryRouter>
  );
const renderCard = () => renderAt('/analytics', []);
const renderNew = (exercise = bench) => renderAt({ pathname: '/goals/new', state: { exercise } });
const click = (name) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  jest.resetAllMocks();
  mockUnit = 'lb';
  getStrengthGoals.mockResolvedValue([]);
  getReachedStrengthGoals.mockResolvedValue([]);
  getStrengthGoalBest.mockResolvedValue(startOf(benchBest));
  jest.useFakeTimers({ doNotFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'] });
  jest.setSystemTime(new Date(2026, 11, 16, 23, 30)); // local late evening: already the 17th in UTC from New York
});
afterEach(() => jest.useRealTimers());

describe('Strength goals on Progress', () => {
  test('a goal opens its Stat Detail sheet: sessions open their workout, Edit goal its form', async () => {
    getStrengthGoals.mockResolvedValue([goal()]);
    getExerciseHistory.mockResolvedValue([{
      id: 11, workout_id: 5, date: '2026-12-08T10:00:00Z', workout_day: '2026-12-08', sets: 1, reps_per_set: [5],
      weights_per_set: [205], weight_unit: 'lb', body_weight_used: null, body_weight_used_unit: null,
    }]);
    renderCard();
    fireEvent.click(await screen.findByRole('button', { name: /Bench Press/ }));
    const sheet = await screen.findByRole('dialog');
    expect(getExerciseHistory).toHaveBeenCalledWith(1);
    expect(within(sheet).getByRole('link', { name: 'Edit goal' })).toHaveAttribute('href', '/goals/7');
    await waitFor(() => expect(within(sheet).getAllByRole('link').some((a) => a.getAttribute('href') === '/workouts/5')).toBe(true));
    fireEvent.click(within(sheet).getAllByRole('link').find((a) => a.getAttribute('href') === '/workouts/5'));
    expect(await screen.findByText('workout view')).toBeInTheDocument();
    click('Back');
    expect(await screen.findByRole('dialog')).toHaveTextContent('Bench Press');
  });

  test('each goal shows its best set, target, deadline and bar', async () => {
    getStrengthGoals.mockResolvedValue([
      goal({ deadline: '2027-03-01' }),
      goal({
        id: 8, exercise: pullup, weight: 45, progress: 0,
        best: best(25, 5, 250.83, { body_weight_used: 190, body_weight_used_unit: 'lb', body_weight_share: 100 }),
      }),
    ]);
    renderCard();
    const rows = await screen.findAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('225 lb × 5');
    expect(rows[0]).toHaveTextContent('now 205 × 5');
    expect(rows[0]).not.toHaveTextContent('Not enough yet to tell');
    expect(rows[0]).not.toHaveTextContent(/goal by|Mar|2027/); // the deadline is in the name
    expect(within(rows[0]).getByRole('button', { name: /^Bench Press, goal 225 lb × 5 by Mar 1, 2027\. Now 205 lb × 5\./ })).toBeInTheDocument();
    expect(within(rows[0]).getByRole('progressbar', { name: 'Bench Press progress' })).toHaveAttribute('aria-valuenow', '46');
    expect(rows[1]).toHaveTextContent('+45 lb × 5');
    expect(rows[1]).toHaveTextContent('now BW + 25 × 5');
    expect(within(rows[1]).getByRole('button', { name: /Pull Up/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add goal' })).toBeInTheDocument();
  });

  test('never done: no best, empty bar, no numbers made up', async () => {
    getStrengthGoals.mockResolvedValue([goal({ best: null, start_e1rm: null, progress: 0 })]);
    renderCard();
    expect(await screen.findByText('No best yet')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  });

  test('each Lift Trend in neutral words; only Rising in the primary color', async () => {
    const points = [{ workout_day: '2026-09-24', value: 200 }, { workout_day: '2026-12-16', value: 220 }];
    getStrengthGoals.mockResolvedValue([
      goal({ trend: 'rising', projected_month: '2027-03', points }),
      goal({ id: 8, trend: 'stalled', points }),
      goal({ id: 9, trend: 'falling', points: points.slice(1) }),
    ]);
    renderCard();
    const rows = await screen.findAllByRole('listitem');
    expect(getStrengthGoals).toHaveBeenCalledWith('2026-12-16');
    expect(within(rows[0]).getByText('Rising · around March')).toHaveClass('text-primary'); // no deadline: Lift Trend, then the projected month
    expect(within(rows[0]).getByRole('button', { name: /Rising · around March$/ })).toBeInTheDocument();
    const line = within(rows[0]).getByRole('img', { name: 'Bench Press strength over 12 weeks: Rising' });
    expect(line.querySelector('polyline')).toHaveAttribute('points', '4,28 80,4'); // the whole 12 weeks
    expect(within(rows[1]).getByText('Steady')).toHaveClass('text-muted-foreground');
    expect(within(rows[1]).queryByText(/Around|your date/)).not.toBeInTheDocument();
    expect(within(rows[2]).getByText('Easing')).toHaveClass('text-muted-foreground');
    expect(within(rows[2]).queryByRole('img')).not.toBeInTheDocument(); // one point is no line
  });

  test('a month this year has no year; with a deadline the date is what counts', async () => {
    getStrengthGoals.mockResolvedValue([
      goal({ trend: 'rising', projected_month: '2026-12' }),
      goal({ id: 8, deadline: '2027-03-01', trend: 'rising', projected_month: '2027-02', deadline_outlook: 'ahead' }),
      goal({ id: 9, deadline: '2027-01-01', trend: 'rising', projected_month: '2027-02', deadline_outlook: 'behind' }),
    ]);
    renderCard();
    const rows = await screen.findAllByRole('listitem');
    expect(within(rows[0]).getByRole('button', { name: /Rising · around December$/ })).toBeInTheDocument();
    expect(rows[1]).toHaveTextContent('On track for March');
    expect(within(rows[1]).getByRole('button', { name: /by Mar 1, 2027\..*On track for March$/ })).toBeInTheDocument();
    expect(rows[2]).toHaveTextContent('A bit behind for January');
    expect(within(rows[2]).getByText('A bit behind for January')).toHaveClass('text-muted-foreground'); // calm: no warning color
    expect(within(rows[2]).getByRole('button', { name: /A bit behind for January$/ })).toBeInTheDocument();
    expect(within(rows[0]).getByText('Rising · around December')).toHaveClass('text-primary');
    expect(screen.queryByText(/your date|2026/)).not.toBeInTheDocument();
    expect(screen.queryByText(/February/)).not.toBeInTheDocument();
  });

  test('too few workouts: only read out, without a line or a date', async () => {
    getStrengthGoals.mockResolvedValue([goal()]);
    renderCard();
    expect(await screen.findByRole('button', { name: /Not enough yet to tell$/ })).toBeInTheDocument();
    expect(screen.queryByText('Not enough yet to tell')).not.toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  test('several workouts on one day draw no line', async () => {
    const points = [200, 210, 205].map((value) => ({ workout_day: '2026-12-16', value }));
    getStrengthGoals.mockResolvedValue([goal({ points })]);
    renderCard();
    await screen.findByRole('listitem');
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  test('weights follow the Weight Unit', async () => {
    mockUnit = 'kg';
    getStrengthGoals.mockResolvedValue([goal()]);
    renderCard();
    const row = await screen.findByRole('listitem');
    expect(row).toHaveTextContent('102.1 kg × 5');
    expect(row).toHaveTextContent('now 93 × 5');
    expect(within(row).getByRole('button', { name: /goal 102\.1 kg × 5\. Now 93 kg × 5\./ })).toBeInTheDocument();
  });

  test('three goals: no Add goal', async () => {
    getStrengthGoals.mockResolvedValue([goal(), goal({ id: 8 }), goal({ id: 9 })]);
    renderCard();
    expect(await screen.findByText('3 of 3')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Add goal' })).not.toBeInTheDocument();
  });

  test('loading, then an error with Retry', async () => {
    getStrengthGoals.mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce([goal()]);
    renderCard();
    expect(screen.getByRole('status', { name: 'Loading strength goals' })).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your strength goals.");
    click('Retry');
    expect(await screen.findByText('Bench Press')).toBeInTheDocument();
  });
});

describe('Setting a goal', () => {
  test('from the empty section: pick a strength lift, set it, back on Progress', async () => {
    createStrengthGoal.mockResolvedValue(goal());
    renderCard();
    fireEvent.click(await screen.findByRole('link', { name: 'Pick a lift' }));
    expect(await screen.findByRole('heading', { name: 'Pick a lift' })).toBeInTheDocument();
    expect(screen.queryByText('Running')).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Templates' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Bench Press'));
    expect(await screen.findByText('Your best: 205 lb × 5')).toBeInTheDocument();
    expect(getStrengthGoalBest).toHaveBeenCalledWith(1, '2026-12-16');
    expect(screen.getByLabelText('Weight')).toHaveValue(210); // one step above the best
    click('More weight');
    expect(screen.getByLabelText('Weight')).toHaveValue(215);
    fireEvent.change(screen.getByLabelText('Weight'), { target: { value: '225' } });
    expect(screen.getByText('10% stronger than your best')).toBeInTheDocument();
    getStrengthGoals.mockResolvedValue([goal()]);
    click('Set goal');
    expect(await screen.findByRole('heading', { name: 'Strength goals' })).toBeInTheDocument();
    expect(createStrengthGoal).toHaveBeenCalledWith({
      exercise_id: 1, weight: 225, weight_unit: 'lb', reps: 5, deadline: null, today: '2026-12-16',
    });
  });

  test('a target typed but not set is there on coming back, and gone once set', async () => {
    const first = renderNew();
    fireEvent.change(await screen.findByLabelText('Weight'), { target: { value: '240' } });
    first.unmount();
    const second = renderNew();
    expect(await screen.findByLabelText('Weight')).toHaveValue(240);
    createStrengthGoal.mockResolvedValue(goal());
    click('Set goal');
    await waitFor(() => expect(screen.queryByLabelText('Weight')).not.toBeInTheDocument());
    second.unmount();
    renderNew();
    expect(await screen.findByLabelText('Weight')).toHaveValue(210);
  });

  test('a target under the best says so', async () => {
    renderNew();
    fireEvent.change(await screen.findByLabelText('Weight'), { target: { value: '200' } });
    expect(screen.getByText('You can likely do this already')).toBeInTheDocument();
  });

  test('a refusal is shown in the form, which stays as entered', async () => {
    const message = 'You can have up to three strength goals. Remove one to add another.';
    createStrengthGoal.mockRejectedValue(refused(message));
    renderNew();
    await screen.findByLabelText('Weight');
    click('Set goal');
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByLabelText('Weight')).toHaveValue(210);
    expect(screen.getByRole('button', { name: 'Set goal' })).toBeEnabled();
  });

  test('never done bodyweight lift in kg: 0 added weight is a valid goal, 13 reps is not', async () => {
    mockUnit = 'kg';
    getStrengthGoalBest.mockResolvedValue(startOf(null));
    createStrengthGoal.mockResolvedValue(goal());
    renderNew(pullup);
    expect(await screen.findByText('No best yet')).toBeInTheDocument();
    expect(screen.getByLabelText('Added weight')).toHaveValue(0);
    expect(screen.queryByText(/stronger than|likely do/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Reps'), { target: { value: '13' } });
    click('Set goal');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter 1 to 12 reps.');
    expect(createStrengthGoal).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Reps'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText(/^Deadline/), { target: { value: '2027-02-01' } });
    click('Set goal');
    await waitFor(() => expect(createStrengthGoal).toHaveBeenCalledWith({
      exercise_id: 2, weight: 0, weight_unit: 'kg', reps: 10, deadline: '2027-02-01', today: '2026-12-16',
    }));
    expect(await screen.findByText('Add a strength goal')).toBeInTheDocument();
  });

  test('a bodyweight lift starts one step above the added weight of the best the goal will use', async () => {
    getStrengthGoalBest.mockResolvedValue(
      startOf(best(30, 5, 245, { body_weight_used: 180, body_weight_used_unit: 'lb', body_weight_share: 100 }))
    );
    renderNew(pullup);
    expect(await screen.findByText('Your best: BW + 30 lb × 5')).toBeInTheDocument();
    expect(getStrengthGoalBest).toHaveBeenCalledWith(2, '2026-12-16');
    expect(screen.getByLabelText('Added weight')).toHaveValue(35);
  });

  test('sets but no usable best: starts one step above what was lifted, not at a target already lifted', async () => {
    getStrengthGoalBest.mockResolvedValue(startOf(null, { weight: 0, weight_unit: 'lb', reps: 5 }));
    renderNew(pullup);
    expect(await screen.findByText('No best yet')).toBeInTheDocument();
    expect(screen.getByLabelText('Added weight')).toHaveValue(5);
    expect(screen.getByLabelText('Reps')).toHaveValue(5);
  });

  test('a weight of 0 is not a goal for a weighted lift', async () => {
    renderNew();
    fireEvent.change(await screen.findByLabelText('Weight'), { target: { value: '0' } });
    click('Set goal');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a weight above 0, up to 1000 lb.');
  });

  test('the best fails to load: Retry', async () => {
    getStrengthGoalBest.mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce(startOf(benchBest));
    renderNew();
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load this lift");
    click('Retry');
    expect(await screen.findByLabelText('Weight')).toBeInTheDocument();
  });
});

describe('How a goal is reached (goal form)', () => {
  test('the explanation is behind a tap on the comparison card, not on it', async () => {
    renderNew();
    expect(await screen.findByText('Your best: 205 lb × 5')).toBeInTheDocument();
    const card = screen.getByRole('button', { name: /stronger than your best/ });
    expect(screen.queryByText(/Counted as reached/)).not.toBeInTheDocument();
    fireEvent.click(card);
    const sheet = await screen.findByRole('dialog', { name: 'How a goal is reached' });
    expect(sheet).toHaveTextContent('Counted as reached when you log this set. Estimated 1RM shows progress until then.');
  });
});

describe('Editing a goal', () => {
  test('an untouched weight keeps the unit it was entered in', async () => {
    mockUnit = 'kg';
    getStrengthGoal.mockResolvedValue(goal({ deadline: '2027-03-01' }));
    updateStrengthGoal.mockResolvedValue(goal());
    renderAt('/goals/7');
    expect(await screen.findByLabelText('Weight')).toHaveValue(102.1);
    expect(screen.queryByRole('button', { name: 'Change' })).not.toBeInTheDocument();
    click('Less reps');
    click('Clear deadline');
    click('Save');
    await waitFor(() => expect(updateStrengthGoal).toHaveBeenCalledWith(7, {
      weight: 225, weight_unit: 'lb', reps: 4, deadline: null, today: '2026-12-16',
    }));
    expect(await screen.findByText('Add a strength goal')).toBeInTheDocument(); // back on Progress
  });

  test('remove asks first', async () => {
    getStrengthGoal.mockResolvedValue(goal());
    deleteStrengthGoal.mockResolvedValue();
    renderAt('/goals/7');
    await screen.findByLabelText('Weight');
    click('Remove goal');
    expect(deleteStrengthGoal).not.toHaveBeenCalled();
    click('Remove');
    expect(await screen.findByText('Add a strength goal')).toBeInTheDocument();
    expect(deleteStrengthGoal).toHaveBeenCalledWith(7);
  });

  test('a goal that is gone', async () => {
    getStrengthGoal.mockRejectedValue({ response: { status: 404 } });
    renderAt('/goals/7');
    expect(await screen.findByText("This goal isn't here anymore.")).toBeInTheDocument();
  });
});

describe('reached goals', () => {
  const reached = (extra = {}) => ({
    id: 3, exercise: bench, weight: 225, weight_unit: 'lb', reps: 5, reached_on: '2026-12-10', workout_id: 41, ...extra,
  });
  const renderReached = () => renderAt('/goals/reached');

  test('the card links to them only when there are any', async () => {
    getStrengthGoals.mockResolvedValue([goal()]);
    const { unmount } = renderCard();
    await screen.findByText('Strength goals');
    expect(screen.queryByRole('link', { name: 'Reached strength goals' })).not.toBeInTheDocument();
    unmount();
    getReachedStrengthGoals.mockResolvedValue([reached()]);
    renderCard();
    fireEvent.click(await screen.findByRole('link', { name: 'Reached strength goals' }));
    expect(await screen.findByText('Reached Dec 10')).toBeInTheDocument();
  });

  test('the link also shows without active goals; a failed load only leaves it out', async () => {
    getReachedStrengthGoals.mockResolvedValueOnce([reached()]).mockRejectedValueOnce(new Error('x'));
    const { unmount } = renderCard();
    expect(await screen.findByRole('link', { name: 'Reached strength goals' })).toBeInTheDocument();
    expect(screen.getByText('Add a strength goal')).toBeInTheDocument();
    unmount();
    clearKept(); // as in a newly opened app
    renderCard();
    expect(await screen.findByText('Add a strength goal')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Reached strength goals' })).not.toBeInTheDocument();
  });

  test('more than three active goals: a count, no way to add', async () => {
    getStrengthGoals.mockResolvedValue([7, 8, 9, 10].map((id) => goal({ id })));
    renderCard();
    expect(await screen.findByText('4 goals')).toBeInTheDocument();
    expect(screen.queryByText('Add goal')).not.toBeInTheDocument();
  });

  test('each shows its target and day and opens its workout', async () => {
    getReachedStrengthGoals.mockResolvedValue([reached(), reached({ id: 4, exercise: pullup, weight: 0, reps: 10 })]);
    renderReached();
    expect(await screen.findByText('225 lb × 5')).toBeInTheDocument();
    expect(screen.getByText('BW × 10')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /Bench Press/ });
    expect(link).toHaveAttribute('href', '/workouts/41');
    fireEvent.click(link);
    expect(screen.getByText('workout view')).toBeInTheDocument();
  });

  test('removes one after confirming; a failure keeps it and says so', async () => {
    getReachedStrengthGoals.mockResolvedValue([reached()]);
    deleteStrengthGoal.mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce();
    renderReached();
    await screen.findByText('Bench Press');
    click('Remove Bench Press 225 lb × 5');
    expect(deleteStrengthGoal).not.toHaveBeenCalled();
    click('Remove');
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't remove the goal. Try again.");
    expect(screen.getByText('Bench Press')).toBeInTheDocument();
    click('Remove Bench Press 225 lb × 5');
    click('Remove');
    expect(await screen.findByText('Goals you reach are kept here.')).toBeInTheDocument();
    expect(deleteStrengthGoal).toHaveBeenCalledWith(3);
  });

  test('loading, then error with Retry', async () => {
    getReachedStrengthGoals.mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce([reached()]);
    renderReached();
    expect(screen.getByRole('status', { name: 'Loading reached goals' })).toBeInTheDocument();
    await screen.findByText("Couldn't load your reached goals");
    click('Retry');
    expect(await screen.findByText('Bench Press')).toBeInTheDocument();
  });
});
