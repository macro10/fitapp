import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useParams } from 'react-router-dom';
import WorkoutListPage from '../WorkoutListPage';
import Layout from '../Layout';

const mockToast = jest.fn();
jest.mock('../../hooks/use-toast', () => ({ useToast: () => ({ toast: mockToast }) }));

jest.mock('../../api', () => ({ ...jest.requireActual('../../api'), getRecapCard: jest.fn(async () => null) }));

let mockWorkoutCtx;
const mockDeleteWorkout = jest.fn();
const mockLoadWorkouts = jest.fn();
const mockLogout = jest.fn();
let mockUsername = 'noah';
jest.mock('../../contexts/WorkoutContext', () => ({ useWorkouts: () => mockWorkoutCtx }));
jest.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: 'tok', username: mockUsername, logout: mockLogout }),
}));

// Local-time dates; "now" is Saturday Dec 5 2026, noon.
const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).toISOString();
const day = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const workouts = [
  { id: 2, name: 'Arm Workout', date: at(2026, 12, 5, 8), workout_day: day(2026, 12, 5), total_volume: 1900 },
  { id: 1, name: 'Chest and Arms with a really long name that should truncate', date: at(2026, 12, 3), workout_day: day(2026, 12, 3), total_volume: 14000 },
  { id: 3, name: 'Leg Workout', date: at(2026, 11, 30, 7), workout_day: day(2026, 11, 30), total_volume: 6200 },
  { id: 4, name: 'Back Workout', date: at(2026, 11, 26), workout_day: day(2026, 11, 26), total_volume: 5000 },
];

const setCtx = (over = {}) => {
  mockWorkoutCtx = {
    workouts,
    loading: false,
    error: null,
    loadWorkouts: mockLoadWorkouts,
    deleteWorkout: mockDeleteWorkout,
    ...over,
  };
};

function Probe({ label }) {
  const { id } = useParams();
  return <div>{label}{id ? `:${id}` : ''}</div>;
}

const renderAt = (path = '/') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<WorkoutListPage />} />
          <Route path="analytics" element={<Probe label="progress" />} />
        </Route>
        <Route path="/workouts/:id" element={<Probe label="detail" />} />
        <Route path="/workout/exercise-selector" element={<Probe label="selector" />} />
        <Route path="/auth" element={<Probe label="auth" />} />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 11, 5, 12));
  localStorage.clear();
  jest.clearAllMocks();
  // CRA resets mock implementations between tests
  mockDeleteWorkout.mockResolvedValue();
  mockLoadWorkouts.mockResolvedValue();
  mockUsername = 'noah';
  setCtx();
});
afterEach(() => jest.useRealTimers());

test('workouts are grouped under week headers with count and volume', () => {
  renderAt();
  const thisWeek = screen.getByRole('region', { name: 'This week' });
  expect(within(thisWeek).getByRole('heading')).toHaveTextContent('This week · 3 workouts · 22.1k');
  expect(within(thisWeek).getAllByTestId('workout-row').map((r) => r.textContent)).toEqual([
    expect.stringContaining('Arm Workout'),
    expect.stringContaining('Chest and Arms'),
    expect.stringContaining('Leg Workout'),
  ]);
  const lastWeek = screen.getByRole('region', { name: 'Last week' });
  expect(within(lastWeek).getByRole('heading')).toHaveTextContent('Last week · 1 workout · 5.0k');
});

test('header greets the user; hero shows this week vs last week and the days trained', () => {
  renderAt();
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Good afternoon, noah');
  const hero = screen.getByTestId('week-hero');
  expect(within(hero).getByTestId('hero-count')).toHaveTextContent('3');
  expect(within(hero).getByTestId('hero-volume')).toHaveTextContent('22.1k');
  expect(within(hero).getByTestId('hero-delta')).toHaveTextContent('2 more than last week');
  // Mon, Thu, Sat trained
  expect(within(hero).getAllByTestId('hero-day').map((d) => d.dataset.active)).toEqual(
    ['true', 'false', 'false', 'true', 'false', 'true', 'false']
  );
  expect(within(hero).getByLabelText('Saturday: trained')).toBeInTheDocument();
});

test('no hero in the empty state', () => {
  setCtx({ workouts: [] });
  renderAt();
  expect(screen.queryByTestId('week-hero')).not.toBeInTheDocument();
});

test('rows show name, relative day and volume; end-of-list marker', () => {
  renderAt();
  const rows = screen.getAllByTestId('workout-row');
  expect(within(rows[0]).getByText('Today · 1.9k')).toBeInTheDocument();
  expect(within(rows[1]).getByText('Thu · 14.0k')).toBeInTheDocument();
  expect(within(rows[3]).getByText('Nov 26 · 5.0k')).toBeInTheDocument();
  expect(screen.getByTestId('end-of-list')).toHaveTextContent('4 workouts');
});

test('tapping a row opens the workout detail page; no inline accordion', () => {
  renderAt();
  fireEvent.click(screen.getByRole('button', { name: 'Open Leg Workout' }));
  expect(screen.getByText('detail:3')).toBeInTheDocument();
});

test('⋯ → Delete workout asks for confirmation, then deletes', async () => {
  renderAt();
  fireEvent.click(screen.getByRole('button', { name: 'More actions for Leg Workout' }));
  fireEvent.click(screen.getByRole('menuitem', { name: /delete workout/i }));
  const dialog = screen.getByRole('alertdialog');
  expect(dialog).toHaveTextContent('Delete “Leg Workout”?');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  expect(mockDeleteWorkout).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'More actions for Leg Workout' }));
  fireEvent.click(screen.getByRole('menuitem', { name: /delete workout/i }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }));
  expect(mockDeleteWorkout).toHaveBeenCalledWith(3);
  await waitFor(() => expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Workout deleted' })));
});

test('profile button opens a sheet with username, theme toggle and Logout', () => {
  renderAt();
  expect(screen.queryByRole('button', { name: /settings/i })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Open profile' }));
  const sheet = screen.getByRole('dialog');
  expect(within(sheet).getByText('noah')).toBeInTheDocument();

  const toggle = within(sheet).getByRole('switch', { name: 'Dark mode' });
  const wasDark = toggle.getAttribute('aria-checked') === 'true';
  fireEvent.click(toggle);
  expect(document.documentElement.classList.contains('dark')).toBe(!wasDark);
  expect(localStorage.getItem('theme')).toBe(wasDark ? 'light' : 'dark');

  fireEvent.click(within(sheet).getByRole('button', { name: /logout/i }));
  expect(mockLogout).toHaveBeenCalled();
  expect(screen.getByText('auth')).toBeInTheDocument();
});

test('"Start workout" sits in the bottom chrome (Home and Progress); no floating +', () => {
  const { unmount } = renderAt();
  expect(screen.queryByRole('button', { name: /create new workout/i })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /start workout/i }));
  expect(screen.getByText('selector')).toBeInTheDocument();
  unmount();

  renderAt('/analytics');
  expect(screen.getByText('progress')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /start workout/i })).toBeInTheDocument();
});

test('loading state', () => {
  setCtx({ workouts: [], loading: true });
  renderAt();
  expect(screen.getByRole('status', { name: /loading workouts/i })).toBeInTheDocument();
});

test('empty state points at Start workout', () => {
  setCtx({ workouts: [] });
  renderAt();
  expect(screen.getByText('No workouts yet')).toBeInTheDocument();
  expect(screen.queryByTestId('end-of-list')).not.toBeInTheDocument();
});

test('error state retries with a forced reload', () => {
  setCtx({ workouts: [], error: 'Network error' });
  renderAt();
  const alert = screen.getByRole('alert');
  expect(alert).toHaveTextContent('Couldn’t load workouts');
  mockLoadWorkouts.mockClear();
  fireEvent.click(within(alert).getByRole('button', { name: /retry/i }));
  expect(mockLoadWorkouts).toHaveBeenCalledWith({ force: true });
});

test('a failed background refresh keeps the list and offers Retry', () => {
  setCtx({ error: 'Network error' });
  renderAt();
  expect(screen.getAllByTestId('workout-row')).toHaveLength(4);
  const alert = screen.getByRole('alert');
  expect(alert).toHaveTextContent('Couldn’t refresh workouts');
  mockLoadWorkouts.mockClear();
  fireEvent.click(within(alert).getByRole('button', { name: /retry/i }));
  expect(mockLoadWorkouts).toHaveBeenCalledWith({ force: true });
});

test('end-of-list count matches the rows shown (invalid dates skipped)', () => {
  setCtx({ workouts: [...workouts, { id: 9, name: 'Broken', date: null, workout_day: null, total_volume: 1 }] });
  renderAt();
  expect(screen.getAllByTestId('workout-row')).toHaveLength(4);
  expect(screen.getByTestId('end-of-list')).toHaveTextContent('4 workouts');
});

test('cardio workouts get a Cardio chip and "+ N min cardio" on the card', () => {
  setCtx({
    workouts: [
      // summary list shape (GET /api/workouts/?summary=1)
      { id: 10, name: 'Cardio Workout', date: at(2026, 12, 5, 8), workout_day: day(2026, 12, 5), total_volume: 0, cardio_duration_sec: 1830 },
      { id: 11, name: 'Chest Workout', date: at(2026, 12, 4), workout_day: day(2026, 12, 4), total_volume: 1900, cardio_duration_sec: 600 },
      { id: 12, name: 'Leg Workout', date: at(2026, 12, 3), workout_day: day(2026, 12, 3), total_volume: 6200, cardio_duration_sec: 0 },
    ],
  });
  renderAt();
  const [cardioOnly, mixed, strength] = screen.getAllByTestId('workout-row');
  expect(within(cardioOnly).getByTestId('cardio-chip')).toHaveTextContent('Cardio');
  expect(within(cardioOnly).getByTestId('workout-row-stats')).toHaveTextContent('Today · 31 min cardio');
  expect(within(mixed).getByTestId('cardio-chip')).toBeInTheDocument();
  expect(within(mixed).getByTestId('workout-row-stats')).toHaveTextContent('Yesterday · 1.9k + 10 min cardio');
  expect(within(strength).queryByTestId('cardio-chip')).not.toBeInTheDocument();
  expect(within(strength).getByTestId('workout-row-stats').textContent).not.toMatch(/cardio/);
});
