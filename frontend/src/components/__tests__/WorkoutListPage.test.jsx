import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useParams } from 'react-router-dom';
import WorkoutListPage from '../WorkoutListPage';
import Layout from '../Layout';
import { newDraft, saveDraft } from '../../utils/workoutDrafts';
import { clearKept } from '../../utils/keptPages';

import { NavigationProvider, useNav } from '../../contexts/NavigationContext';
const mockToast = jest.fn();
jest.mock('../../hooks/use-toast', () => ({ useToast: () => ({ toast: mockToast }) }));

jest.mock('../../api', () => ({
  ...jest.requireActual('../../api'),
  getRecapCard: jest.fn(async () => null),
  getBodyWeightEntries: jest.fn(async () => []),
  getSocialBadge: async () => ({ incoming_requests: 0, new_kudos: 0 }),
}));
const { getBodyWeightEntries } = jest.requireMock('../../api');

let mockWorkoutCtx;
const mockDeleteWorkout = jest.fn();
const mockLoadWorkouts = jest.fn();
const mockLogout = jest.fn();
let mockUsername = 'noah';
let mockGender = null;
jest.mock('../../contexts/PreferencesContext', () => {
  const actual = jest.requireActual('../../contexts/PreferencesContext');
  return { ...actual, usePreferences: () => ({ ...actual.usePreferences(), gender: mockGender }) };
});
jest.mock('../../contexts/WorkoutContext', () => ({ useWorkouts: () => mockWorkoutCtx }));
jest.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: 'tok', username: mockUsername, logout: mockLogout }),
}));

// Local-time dates; "now" is Saturday Dec 5 2026, noon.
const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).toISOString();
const day = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const workouts = [
  { id: 2, name: 'Arm Workout', date: at(2026, 12, 5, 8), workout_day: day(2026, 12, 5), total_volume: 1900,
    exercise_count: 3, total_sets: 12, muscle_groups: { main: ['arms'], secondary: [] }, pr_count: 2 },
  { id: 1, name: 'Chest and Arms with a really long name that should truncate', date: at(2026, 12, 3), workout_day: day(2026, 12, 3), total_volume: 14000,
    exercise_count: 5, total_sets: 20, muscle_groups: { main: ['chest'], secondary: ['arms'] }, pr_count: 1 },
  { id: 3, name: 'Leg Workout', date: at(2026, 11, 30, 7), workout_day: day(2026, 11, 30), total_volume: 6200,
    exercise_count: 4, total_sets: 16, muscle_groups: { main: ['legs'], secondary: [] }, pr_count: 0 },
  // old cached summary without the card fields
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
  const { back } = useNav();
  return <div><span>{label}{id ? `:${id}` : ''}</span><button type="button" onClick={() => back({ slide: false })}>Back</button></div>;
}

const tree = (path = '/') => (
    <MemoryRouter initialEntries={[path]}><NavigationProvider seed={false}>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<WorkoutListPage />} />
          <Route path="analytics" element={<Probe label="progress" />} />
        </Route>
        <Route path="/workouts/:id" element={<Probe label="detail" />} />
        <Route path="/workout/exercise-selector" element={<Probe label="selector" />} />
        <Route path="/auth" element={<Probe label="auth" />} />
        <Route path="/body-weight" element={<Probe label="body-weight" />} />
      </Routes>
    </NavigationProvider></MemoryRouter>
);
const renderAt = (path = '/') => render(tree(path));

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 11, 5, 12));
  localStorage.clear();
  jest.clearAllMocks();
  clearKept();
  getBodyWeightEntries.mockResolvedValue([]);
  // CRA resets mock implementations between tests
  mockDeleteWorkout.mockResolvedValue();
  mockLoadWorkouts.mockResolvedValue();
  mockUsername = 'noah';
  mockGender = null;
  setCtx();
});
afterEach(() => jest.useRealTimers());

test('workouts are grouped under week headers; the current week has no total (the hero says it)', () => {
  renderAt();
  const thisWeek = screen.getByRole('region', { name: 'This week' });
  expect(within(thisWeek).getByRole('heading').textContent).toBe('This week');
  expect(within(thisWeek).getAllByTestId('workout-row').map((r) => r.textContent)).toEqual([
    expect.stringContaining('Arm Workout'),
    expect.stringContaining('Chest and Arms'),
    expect.stringContaining('Leg Workout'),
  ]);
  const lastWeek = screen.getByRole('region', { name: 'Last week' });
  expect(within(lastWeek).getByRole('heading')).toHaveTextContent(/^Last week · 1 workout$/);
});

test('header greets the user; hero shows this week vs last week and the days trained', () => {
  renderAt();
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Good afternoon, noah');
  const hero = screen.getByTestId('week-hero');
  expect(within(hero).getByTestId('hero-count')).toHaveTextContent('3');
  expect(within(hero).getByTestId('hero-volume')).toHaveTextContent('22.1k');
  expect(within(hero).getByTestId('hero-delta')).toHaveTextContent('2 more than last week');
  // Mon, Thu, Sat trained
  expect(within(hero).getAllByRole('listitem').map((d) => String(/, trained$/.test(d.getAttribute('aria-label'))))).toEqual(
    ['true', 'false', 'false', 'true', 'false', 'true', 'false']
  );
  expect(within(hero).getByLabelText(/^Saturday, (today, )?trained$/)).toBeInTheDocument();
});

test('the hero opens the This week sheet: a workout opens its page, back reopens the sheet', async () => {
  renderAt('/');
  fireEvent.click(screen.getByRole('button', { name: 'This week' }));
  const sheet = await screen.findByRole('dialog');
  expect(sheet).toHaveTextContent('This week');
  expect(sheet).toHaveTextContent(/3\s*workouts/);
  fireEvent.click(within(sheet).getAllByRole('link').find((a) => a.getAttribute('href') === '/workouts/2'));
  expect(await screen.findByText('detail:2')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(await screen.findByRole('dialog')).toHaveTextContent('This week');
});

test('no hero in the empty state', () => {
  setCtx({ workouts: [] });
  renderAt();
  expect(screen.queryByTestId('week-hero')).not.toBeInTheDocument();
});

test('each week is one grouped list of rows', () => {
  renderAt();
  const thisWeek = screen.getByRole('region', { name: 'This week' });
  const lists = within(thisWeek).getAllByRole('list');
  expect(lists).toHaveLength(1);
  expect(within(lists[0]).getAllByTestId('workout-row')).toHaveLength(3);
});

test('rows show a day column, the short workout title and one meta line; end-of-list marker', () => {
  renderAt();
  const rows = screen.getAllByTestId('workout-row');
  expect(within(rows[0]).getByTestId('workout-day')).toHaveTextContent('SAT5');
  expect(within(rows[0]).getByTestId('workout-title').textContent).toBe('Arm');
  // a renamed workout shows as typed
  expect(within(rows[1]).getByTestId('workout-name').textContent).toBe('Chest and Arms with a really long name that should truncate');
  expect(within(rows[1]).queryByTestId('workout-title')).not.toBeInTheDocument();
  // one line each: the title is cut with an ellipsis, a fact never breaks inside
  expect(within(rows[1]).getByTestId('workout-name')).toHaveClass('truncate');
  expect(within(rows[0]).getByTestId('workout-volume')).toHaveClass('whitespace-nowrap');
  expect(within(rows[0]).getByTestId('workout-volume').textContent).toBe('1.9k lb');
  expect(rows[0].textContent).not.toMatch(/exercise|sets/);
  expect(within(rows[1]).getByTestId('workout-day')).toHaveTextContent('THU3');
  expect(within(rows[3]).getByTestId('workout-row-stats').textContent).toBe('5.0k lb');
  expect(within(rows[3]).getByTestId('workout-day')).toHaveTextContent('THU26');
  // the full name and the removed words stay in the accessible name
  const open = screen.getByRole('link', { name: 'Arm Workout' });
  expect(open).toHaveAccessibleDescription('Today 1.9k lb 2 PRs');
  expect(screen.getByTestId('end-of-list')).toHaveTextContent('4 workouts');
});

test('records show as a trophy and the count (read as "N PRs"), none at 0', () => {
  renderAt();
  const rows = screen.getAllByTestId('workout-row');
  expect(within(rows[0]).getByTestId('pr-count').textContent).toBe('2');
  expect(within(rows[0]).getByTestId('pr-count')).toHaveAttribute('aria-hidden', 'true');
  expect(within(rows[0]).getByTestId('pr-badge')).toHaveTextContent('2 PRs');
  expect(within(rows[0]).getByTestId('pr-trophy')).toBeInTheDocument();
  expect(within(rows[1]).getByTestId('pr-count').textContent).toBe('1');
  expect(within(rows[1]).getByTestId('pr-badge')).toHaveTextContent('1 PR');
  expect(within(rows[2]).queryByTestId('pr-badge')).not.toBeInTheDocument();
  expect(within(rows[3]).queryByTestId('pr-badge')).not.toBeInTheDocument();
});

test('mini body map when a gender is set and the workout has main muscles', () => {
  mockGender = 'male';
  const { unmount } = renderAt();
  const rows = screen.getAllByTestId('workout-row');
  expect(within(rows[0]).getByTestId('workout-body-map')).toBeInTheDocument();
  expect(within(rows[0]).getByTestId('workout-body-map')).toHaveClass('[@media(max-width:22.4em)]:hidden'); // decorative: gone below 360 px
  expect(within(rows[3]).queryByTestId('workout-body-map')).not.toBeInTheDocument();
  unmount();
  mockGender = null;
  renderAt();
  expect(screen.queryByTestId('workout-body-map')).not.toBeInTheDocument();
});

test('one Resume entry on Home: the draft list, no bottom resume bar', () => {
  saveDraft({ ...newDraft('d1', new Date(Date.now() - 60000)), name: 'Leg Day', isCustomName: true,
    exercises: [{ id: 'x', exercise: 1, sets: 1, reps_per_set: [10], weights_per_set: [100] }] });
  renderAt();
  expect(screen.queryByTestId('resume-bar')).not.toBeInTheDocument();
  expect(screen.getAllByRole('link', { name: 'Resume Leg Day' })).toHaveLength(1);
});

test('tapping a row opens the workout detail page; no inline accordion', () => {
  renderAt();
  expect(screen.getByRole('link', { name: 'Leg Workout' })).toHaveAttribute('href', '/workouts/3');
  fireEvent.click(screen.getByRole('link', { name: 'Leg Workout' }));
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

test('profile button opens a sheet with username, theme toggle and Log out', () => {
  renderAt();
  expect(screen.queryByRole('button', { name: /settings/i })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Open profile' }));
  const sheet = screen.getByRole('dialog', { name: 'Profile' });
  expect(within(sheet).getByText('noah')).toBeInTheDocument();
  expect(within(sheet).queryByText('Signed in as')).not.toBeInTheDocument();

  const toggle = within(sheet).getByRole('switch', { name: 'Dark mode' });
  const wasDark = toggle.getAttribute('aria-checked') === 'true';
  fireEvent.click(toggle);
  expect(document.documentElement.classList.contains('dark')).toBe(!wasDark);
  expect(localStorage.getItem('theme')).toBe(wasDark ? 'light' : 'dark');

  fireEvent.click(within(sheet).getByRole('button', { name: 'Log out' }));
  expect(mockLogout).toHaveBeenCalled();
  expect(screen.getByText('auth')).toBeInTheDocument();
});

test('profile settings sit in named groups', () => {
  renderAt();
  fireEvent.click(screen.getByRole('button', { name: 'Open profile' }));
  const sheet = screen.getByRole('dialog', { name: 'Profile' });
  for (const name of ['Appearance', 'Units', 'Body', 'Account']) {
    expect(within(sheet).getByRole('region', { name })).toBeInTheDocument();
  }
  const units = within(sheet).getByRole('region', { name: 'Units' });
  expect(within(units).getByRole('radiogroup', { name: 'Weight unit' })).toBeInTheDocument();
  const body = within(sheet).getByRole('region', { name: 'Body' });
  expect(within(body).getByRole('radiogroup', { name: 'Gender' })).toBeInTheDocument();
});

test('the body weight row shows the latest weigh-in and opens the body weight page', async () => {
  getBodyWeightEntries.mockResolvedValue([
    { id: 1, date: '2026-11-20', weight: '196.0', weight_unit: 'lb' },
    { id: 2, date: '2026-12-01', weight: '195.4', weight_unit: 'lb' },
  ]);
  renderAt();
  fireEvent.click(screen.getByRole('button', { name: 'Open profile' }));
  const row = await screen.findByRole('button', { name: 'Body weight, 195.4 lb · Dec 1' });
  fireEvent.click(row);
  expect(screen.getByText('body-weight')).toBeInTheDocument();
});

test('the body weight row offers Add with no weigh-ins', async () => {
  renderAt();
  fireEvent.click(screen.getByRole('button', { name: 'Open profile' }));
  expect(await screen.findByRole('button', { name: 'Body weight, Add' })).toBeInTheDocument();
});

test('the body weight row still opens the page when the weigh-ins fail to load', async () => {
  getBodyWeightEntries.mockRejectedValue(new Error('offline'));
  renderAt();
  fireEvent.click(screen.getByRole('button', { name: 'Open profile' }));
  await waitFor(() => expect(getBodyWeightEntries).toHaveBeenCalled());
  fireEvent.click(screen.getByRole('button', { name: 'Body weight' }));
  expect(screen.getByText('body-weight')).toBeInTheDocument();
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

test('empty state hint: "Tap + below", read out as "Start workout"', () => {
  setCtx({ workouts: [] });
  renderAt();
  expect(screen.getByText('No workouts yet')).toBeInTheDocument();
  expect(screen.queryByTestId('end-of-list')).not.toBeInTheDocument();
  const hint = screen.getByText(/below to log your first session/);
  expect(hint).toHaveTextContent('Tap +Start workout below to log your first session.');
  expect(within(hint).getByText('+')).toHaveAttribute('aria-hidden', 'true');
  expect(within(hint).getByText('Start workout')).toHaveClass('sr-only');
});

test('error state says the server when it answered with an error', () => {
  setCtx({ workouts: [], error: 'Server', errorCause: { response: { status: 500 } } });
  renderAt();
  expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong on our side.');
});

test('error state retries with a forced reload', () => {
  setCtx({ workouts: [], error: 'Network error', errorCause: new Error('Network Error') });
  renderAt();
  const alert = screen.getByRole('alert');
  expect(alert).toHaveTextContent("Couldn't load your workouts");
  expect(alert).toHaveTextContent('Check your connection and try again.');
  expect(alert.querySelector('[class*="destructive"]')).toBeNull();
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
  expect(alert.className).not.toMatch(/destructive/);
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

test('cardio without a time shows the icon alone, never "0 lb"', () => {
  setCtx({
    workouts: [
      { id: 13, name: 'Cardio Workout', date: at(2026, 12, 5, 8), workout_day: day(2026, 12, 5), total_volume: 0, cardio_duration_sec: 0 },
    ],
  });
  renderAt();
  const row = screen.getByTestId('workout-row');
  expect(within(row).queryByTestId('workout-volume')).not.toBeInTheDocument();
  expect(within(row).queryByTestId('cardio-time')).not.toBeInTheDocument();
  expect(within(row).getByTestId('workout-row-stats').textContent.trim()).toBe('Cardio');
  expect(screen.getByRole('link', { name: 'Cardio Workout' })).toHaveAccessibleDescription('Today Cardio');
});

test('narrow screens: an auto title may wrap; a renamed title stays one line', () => {
  renderAt();
  const rows = screen.getAllByTestId('workout-row');
  const names = rows.map((r) => within(r).getByTestId('workout-name'));
  const auto = names.find((n) => within(n).queryByTestId('workout-title'));
  const renamed = names.find((n) => !within(n).queryByTestId('workout-title'));
  expect(auto).toHaveClass('truncate', '[@media(max-width:22.4em)]:whitespace-normal');
  expect(auto).toHaveClass('[@container_(max-width:20.4em)]:whitespace-normal'); // large text: wraps at spaces
  expect(auto.className).not.toMatch(/break-(words|all)/); // never inside a word
  expect(renamed).toHaveClass('truncate');
  expect(renamed).not.toHaveClass('[@media(max-width:22.4em)]:whitespace-normal');
});

test('cardio shows as an icon and "Nm" (read as "N min cardio"), no Cardio chip', () => {
  setCtx({
    workouts: [
      // summary list shape (GET /api/workouts/?summary=1)
      { id: 10, name: 'Cardio Workout', date: at(2026, 12, 5, 8), workout_day: day(2026, 12, 5), total_volume: 0, cardio_duration_sec: 1830, exercise_count: 1, total_sets: 0 },
      { id: 11, name: 'Chest Workout', date: at(2026, 12, 4), workout_day: day(2026, 12, 4), total_volume: 1900, cardio_duration_sec: 600 },
      { id: 12, name: 'Leg Workout', date: at(2026, 12, 3), workout_day: day(2026, 12, 3), total_volume: 6200, cardio_duration_sec: 0 },
    ],
  });
  renderAt();
  const [cardioOnly, mixed, strength] = screen.getAllByTestId('workout-row');
  expect(screen.queryByTestId('cardio-chip')).not.toBeInTheDocument();
  // cardio only: the time alone
  expect(within(cardioOnly).getByTestId('workout-title').textContent).toBe('Cardio');
  expect(within(cardioOnly).queryByTestId('workout-volume')).not.toBeInTheDocument();
  expect(within(cardioOnly).getByTestId('cardio-time').textContent).toBe('31m');
  expect(within(cardioOnly).getByTestId('cardio-time')).toHaveAttribute('aria-hidden', 'true');
  expect(screen.getByRole('link', { name: 'Cardio Workout' })).toHaveAccessibleDescription('Today 31 min cardio');
  expect(within(mixed).getByTestId('workout-volume').textContent).toBe('1.9k lb');
  expect(within(mixed).getByTestId('cardio-time').textContent).toBe('10m');
  expect(screen.getByRole('link', { name: 'Chest Workout' })).toHaveAccessibleDescription('Yesterday 1.9k lb 10 min cardio');
  expect(within(strength).queryByTestId('cardio-time')).not.toBeInTheDocument();
  expect(within(strength).getByTestId('workout-row-stats').textContent).not.toMatch(/cardio/);
});

test.each([
  [2, /^Chest and Arms/], // next row
  [4, /^Leg Workout/], // last row: the previous one
])('after deleting workout %s, focus goes to the row beside it', async (id, target) => {
  const view = renderAt();
  const row = screen.getAllByTestId('workout-row').find((r) => r.querySelector(`[data-open-workout="${id}"]`));
  fireEvent.click(within(row).getByRole('button', { name: /more actions/i }));
  fireEvent.click(screen.getByRole('menuitem', { name: /delete workout/i }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }));
  setCtx({ workouts: workouts.filter((w) => w.id !== id) });
  view.rerender(tree());
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('link', { name: target })));
});

test('deleting the only workout focuses the page title', async () => {
  setCtx({ workouts: [workouts[0]] });
  const view = renderAt();
  fireEvent.click(screen.getByRole('button', { name: /more actions/i }));
  fireEvent.click(screen.getByRole('menuitem', { name: /delete workout/i }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }));
  setCtx({ workouts: [] });
  view.rerender(tree());
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 })));
});

function AuthWithBack() {
  const nav = useNav();
  return <button type="button" onClick={() => nav.back()}>auth</button>;
}

test('logout leaves no back step to Home', async () => {
  render(
    <MemoryRouter initialEntries={['/analytics', '/']} initialIndex={1}><NavigationProvider seed={false}>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<WorkoutListPage />} />
          <Route path="analytics" element={<Probe label="progress" />} />
        </Route>
        <Route path="/auth" element={<AuthWithBack />} />
      </Routes>
    </NavigationProvider></MemoryRouter>
  );
  fireEvent.click(screen.getByRole('button', { name: 'Open profile' }));
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Profile' })).getByRole('button', { name: 'Log out' }));
  fireEvent.click(await screen.findByRole('button', { name: 'auth' }));
  expect(await screen.findByText('progress')).toBeInTheDocument();
});
