// The muscle group sheet, opened from the Muscle balance card's list or map.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { NavigationProvider } from '../../../contexts/NavigationContext';
import MuscleBalanceCard from '../cards/MuscleBalanceCard';
import { PreferencesProvider } from '../../../contexts/PreferencesContext';
import { getMuscleBalance, getMuscleGroup, getProfile } from '../../../api';

jest.mock('../../../api', () => ({
  getMuscleBalance: jest.fn(), getMuscleGroup: jest.fn(), getProfile: jest.fn(), updateProfile: jest.fn(),
}));
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true }) }));

const set = (weight, reps) => ({ weight, reps, weight_unit: 'lb' });
const exercise = (exercise_id, exercise_name, last_day, best) => ({ exercise_id, exercise_name, last_day, ...(best !== undefined && { best }) });
const WEEKS = [8, 8, 8, 8, 8, 8, 8, 8, 10].map((sets, i) => ({ start: `2026-1${i}`, sets }));
const LEGS = {
  muscle_group: 'legs', recent_sets: 10, usual_sets: 8, weeks: WEEKS,
  exercises: [
    exercise(1, 'Squat', '2026-12-15', { kind: 'heaviest', set: set(285, 5) }),
    exercise(2, 'Pistol squat', '2026-12-01', { kind: 'added', set: set(35, 5) }),
    exercise(3, 'Air squat', '2026-11-01', { kind: 'reps', set: set(0, 22) }),
    exercise(4, 'Band walk', '2026-10-01', null),
  ],
  also_worked_by: [exercise(9, 'Deadlift', '2026-12-14')],
  last_trained: { workout_id: 77, workout_name: 'Legs Workout', workout_day: '2026-12-15' },
};
const NEVER = {
  muscle_group: 'core', recent_sets: 0, usual_sets: null, weeks: [{ start: '2026-12-10', sets: 0 }],
  exercises: [], also_worked_by: [], last_trained: null,
};

const renderCard = () => render(
  <BrowserRouter>
      <NavigationProvider seed={false}>
        <PreferencesProvider><MuscleBalanceCard /></PreferencesProvider>
      </NavigationProvider>
  </BrowserRouter>
);
// List rows only: the map's buttons are named "Legs, Above" too
const row = async (name) => within(await screen.findByRole('list', { name: 'Muscle groups' })).getByRole('button', { name: new RegExp(`^${name}`) });
const openSheet = async (name) => {
  fireEvent.click(await row(name));
  return within(screen.getByRole('dialog', { name: name.toLowerCase() }));
};
const close = () => fireEvent.click(screen.getByRole('button', { name: 'Close' }));
const outlined = () => new Set([...document.querySelectorAll('[data-outline]')].map((el) => el.getAttribute('data-outline')));

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 11, 16, 1));
  localStorage.setItem('gender', 'female');
  getProfile.mockResolvedValue({ weight_unit: 'lb', gender: 'female' });
  getMuscleBalance.mockResolvedValue({
    groups: ['chest', 'back', 'shoulders', 'arms', 'legs', 'core'].map((muscle_group) => (
      { muscle_group, state: 'usual', recent_sets: 10, usual_sets: 8, last_trained: '2026-12-15', days_since: 1 }
    )),
  });
  getMuscleGroup.mockResolvedValue(LEGS);
});
afterEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
  delete document.elementFromPoint;
});

test('loads only when opened, then shows sets, exercises, half-counting exercises and the last workout', async () => {
  renderCard();
  await row('Legs');
  expect(getMuscleGroup).not.toHaveBeenCalled();
  const sheet = await openSheet('Legs');
  expect(getMuscleGroup).toHaveBeenCalledTimes(1);
  expect(getMuscleGroup).toHaveBeenCalledWith('legs', '2026-12-16');

  expect(await sheet.findByText('sets in the last 7 days')).toBeInTheDocument();
  expect(sheet.getByText('sets in the last 7 days').previousSibling).toHaveTextContent('10');
  expect(sheet.getByText('usually 8')).toBeInTheDocument();
  expect(sheet.getByRole('img')).toHaveAccessibleName(
    'Sets per week. 8 weeks before, oldest first: 8, 8, 8, 8, 8, 8, 8, 8. Last 7 days: 10.');
  const links = within(sheet.getByRole('list', { name: 'Exercises' })).getAllByRole('link');
  expect(links.map((l) => l.textContent)).toEqual([
    'Squat Yesterday Heaviest Lift: 285 lb × 5', 'Pistol squat Dec 1 Most added weight: +35 lb × 5',
    'Air squat Nov 1 Most reps: 22 reps', 'Band walk Oct 1',
  ]);
  expect(links[0]).toHaveAttribute('href', '/exercises/1');
  const also = within(sheet.getByRole('list', { name: 'Also worked by' })).getByRole('link');
  expect(also).toHaveTextContent('Deadlift Mon');
  expect(also).toHaveAttribute('href', '/exercises/9');
  expect(sheet.getByRole('link', { name: 'Legs Workout Yesterday' })).toHaveAttribute('href', '/workouts/77');
});

test('the group is outlined on the map while its sheet is open; closing returns focus to its row', async () => {
  renderCard();
  const legs = await row('Legs');
  expect(outlined()).toEqual(new Set());
  await openSheet('Legs');
  expect(outlined()).toEqual(new Set(['legs']));
  close();
  await waitFor(() => expect(legs).toHaveFocus());
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(outlined()).toEqual(new Set());
});

describe('a tap on the map', () => {
  // jsdom has no layout: `at(x, y)` says what is drawn there
  const tap = async (at) => {
    const { container } = renderCard();
    await row('Legs');
    document.elementFromPoint = (x, y) => container.querySelector(`[data-group="${at(x, y)}"]`);
    fireEvent.click(container.querySelector('svg'), { clientX: 100, clientY: 100 });
  };

  test('opens the group under it, and focus then goes to the list', async () => {
    await tap(() => 'arms');
    expect(getMuscleGroup).toHaveBeenCalledWith('arms', '2026-12-16');
    close();
    const arms = await row('Arms');
    await waitFor(() => expect(arms).toHaveFocus());
  });

  test('beside a muscle opens the nearest one', async () => {
    await tap((x) => (x >= 108 ? 'arms' : x <= 88 ? 'back' : 'none'));
    expect(getMuscleGroup).toHaveBeenCalledWith('arms', '2026-12-16');
  });

  // Shoulders, arms and legs are drawn on both figures: a tap on the back one counts as much as on the front one.
  test.each(['back', 'shoulders', 'arms', 'legs'])('on the back figure opens %s', async (group) => {
    renderCard();
    await row('Legs');
    const [front, back] = ['Front', 'Back'].map((name) => screen.getByRole('group', { name }));
    document.elementFromPoint = () => back.querySelector(`[data-group="${group}"]`);
    fireEvent.click(back, { clientX: 100, clientY: 100 });
    expect(getMuscleGroup).toHaveBeenCalledWith(group, '2026-12-16');
    await screen.findByRole('dialog');
    expect(outlined()).toEqual(new Set([group]));
    // ... on both figures (the page behind the sheet is hidden from roles, so by element)
    [front, back].forEach((svg) => expect(svg.querySelectorAll(`[data-outline="${group}"]`).length).toBeGreaterThan(0));
  });

  test('each group is one button: the second drawing of a group is hidden from screen readers and the keyboard', async () => {
    renderCard();
    await row('Legs');
    const front = screen.getByRole('group', { name: 'Front' });
    const back = screen.getByRole('group', { name: 'Back' });
    // The front figure draws all six groups, so every group on the back one is a second drawing.
    const names = within(front).getAllByRole('button').map((b) => b.getAttribute('aria-label'));
    expect(new Set(names).size).toBe(6);
    expect(within(back).queryAllByRole('button')).toHaveLength(0);
    expect(back.querySelectorAll('[tabindex]')).toHaveLength(0);
    ['back', 'shoulders', 'arms', 'legs'].forEach((group) => {
      const twin = back.querySelector(`[data-group="${group}"]`).closest('g[aria-hidden]');
      expect(twin).toHaveAttribute('aria-hidden', 'true');
      expect(twin).not.toHaveAttribute('tabindex');
      expect(twin).not.toHaveAttribute('role');
    });
  });

  test('far from any muscle does nothing', async () => {
    await tap((x) => (x >= 130 ? 'arms' : 'none'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

test('a late answer for another group is never shown', async () => {
  const answers = {};
  getMuscleGroup.mockImplementation((group) => new Promise((resolve) => { answers[group] = resolve; }));
  renderCard();
  await openSheet('Legs');
  close();
  const sheet = await openSheet('Core');
  await act(async () => answers.core(NEVER));
  await act(async () => answers.legs(LEGS));
  expect(sheet.getByText('No core sets yet. They show up here once you log some.')).toBeInTheDocument();
  expect(sheet.queryByText('Squat')).not.toBeInTheDocument();
  expect(sheet.queryByRole('img')).not.toBeInTheDocument();
});

test('little history: the sets, and no comparison yet', async () => {
  getMuscleGroup.mockResolvedValue({ ...LEGS, usual_sets: null, recent_sets: 3, weeks: WEEKS.slice(-1) });
  renderCard();
  const sheet = await openSheet('Legs');
  expect(await sheet.findByText('sets in the last 7 days')).toBeInTheDocument();
  expect(sheet.getByText('3')).toBeInTheDocument();
  expect(sheet.getByText('Your usual week shows up here after a few weeks of workouts.')).toBeInTheDocument();
  expect(sheet.queryByRole('img')).not.toBeInTheDocument();
});

test('a failed load can be retried', async () => {
  getMuscleGroup.mockRejectedValueOnce(new Error('offline'));
  renderCard();
  const sheet = await openSheet('Legs');
  expect(await sheet.findByRole('alert')).toHaveTextContent("Couldn't load your legs sets.");
  fireEvent.click(sheet.getByRole('button', { name: 'Retry' }));
  expect(await sheet.findByText('Squat')).toBeInTheDocument();
});

test('a long list starts with five exercises', async () => {
  getMuscleGroup.mockResolvedValue({
    ...LEGS, exercises: Array.from({ length: 7 }, (_, i) => exercise(i, `Squat ${i}`, '2026-12-01', null)),
  });
  renderCard();
  const sheet = await openSheet('Legs');
  const links = () => within(sheet.getByRole('list', { name: 'Exercises' })).getAllByRole('link');
  fireEvent.click(await sheet.findByRole('button', { name: 'Show more' }));
  expect(links()).toHaveLength(7);
  fireEvent.click(sheet.getByRole('button', { name: 'Show less' }));
  expect(links()).toHaveLength(5);
});
