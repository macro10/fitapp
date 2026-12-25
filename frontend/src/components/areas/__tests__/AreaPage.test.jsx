import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import AreaPage from '../AreaPage';
import { NavigationProvider } from '../../../contexts/NavigationContext';
import { getArea } from '../../../api';
import { START_WORKOUT_PATH } from '../../ui/BottomNav';
import { newDraft, saveDraft } from '../../../utils/workoutDrafts';

jest.mock('../../../api', () => ({ getArea: jest.fn() }));

const weeks = Array.from({ length: 8 }, (_, i) => ({ ends_on: `2026-12-${String(i + 1).padStart(2, '0')}`, sets: i }));
const legs = { muscle_group: 'legs', state: 'less', recent_sets: 1, usual_sets: 4, weeks };

const Selector = () => <div>Selector {useLocation().search}</div>;

const open = (path = '/areas/legs') => render(
  <MemoryRouter initialEntries={[path]}>
    <NavigationProvider>
      <Routes>
        <Route path="/areas/:group" element={<AreaPage />} />
        <Route path="/analytics" element={<div>Progress page</div>} />
        <Route path="/workouts/:id" element={<div>Workout view</div>} />
        <Route path={START_WORKOUT_PATH} element={<Selector />} />
      </Routes>
    </NavigationProvider>
  </MemoryRouter>
);

// Kept data is cleared after each test by setupTests
// A draft saved by one test must not turn the next test's button into "Add … exercises"
beforeEach(() => {
  getArea.mockReset();
  localStorage.clear();
  sessionStorage.clear();
});

test('the verdict is the only h1: the top bar title is not a heading then', async () => {
  getArea.mockResolvedValue(legs);
  open();
  // While loading there is no verdict yet, so the title names the page
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('legs');
  await screen.findByRole('heading', { level: 1, name: 'Less than your usual' });
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
});

test('shows the verdict and the sets behind it', async () => {
  getArea.mockResolvedValue(legs);
  open();
  expect(screen.getByRole('status')).toHaveTextContent('Loading');
  expect(await screen.findByRole('heading', { level: 1, name: 'Less than your usual' })).toBeInTheDocument();
  expect(screen.getByText('1 set in the last 7 days · you usually do 4')).toBeInTheDocument();
  expect(screen.getByText('legs')).toBeInTheDocument();
  expect(getArea).toHaveBeenCalledWith('legs', expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
});

test('a failed load can be retried', async () => {
  getArea.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ ...legs, state: 'new', usual_sets: null });
  open();
  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load this area");
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Just getting started' })).toBeInTheDocument();
  expect(screen.getByText('1 set in the last 7 days')).toBeInTheDocument();
});

test('an unknown area goes to Progress without asking the server', async () => {
  open('/areas/neck');
  expect(await screen.findByText('Progress page')).toBeInTheDocument();
  expect(getArea).not.toHaveBeenCalled();
});

test('charts the sets of the last 8 weeks against the usual, as one read-only picture', async () => {
  getArea.mockResolvedValue(legs);
  open();
  const chart = await screen.findByRole('img', {
    name: 'Sets per week for the last 8 weeks, oldest first: 0, 1, 2, 3, 4, 5, 6. Last 7 days: 7. Your usual is 4.',
  });
  expect(screen.getByText('Sets per week')).toBeInTheDocument();
  expect(screen.getByText('last 8 weeks')).toBeInTheDocument();
  expect(chart.querySelectorAll('[data-bar]')).toHaveLength(8);
  expect(chart.querySelectorAll('[data-bar="last"]')).toHaveLength(1);
  expect(chart).toHaveTextContent('usual 4');
  expect(chart).toHaveTextContent('Dec 1');
  expect(chart).toHaveTextContent('Dec 4');
  expect(chart).toHaveTextContent('Last 7 days');
  expect(chart.querySelector('a, button, [tabindex]')).toBeNull();
});

test('no usual line before there is a usual', async () => {
  getArea.mockResolvedValue({ ...legs, state: 'new', usual_sets: null });
  open();
  const chart = await screen.findByRole('img', { name: /^Sets per week for the last 8 weeks.*Last 7 days: 7\.$/ });
  expect(chart).not.toHaveTextContent('usual');
});

test.each(['less', 'none'])('offers to start a workout when the area is %s', async (state) => {
  getArea.mockResolvedValue({ ...legs, state });
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Start a legs workout' }));
  expect(await screen.findByText('Selector ?group=legs')).toBeInTheDocument();
});

test('adds to the workout in progress instead, like the resume bar', async () => {
  const draft = newDraft();
  saveDraft({ ...draft, exercises: [{ id: 'x', exercise: 1, sets: 1, reps_per_set: [10], weights_per_set: [100], weight_unit: 'lb' }] });
  getArea.mockResolvedValue(legs);
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Add legs exercises' }));
  expect(await screen.findByText(`Selector ?draft=${draft.id}&group=legs`)).toBeInTheDocument();
});

test.each(['above', 'usual', 'resting', 'new'])('no start button when the area is %s', async (state) => {
  getArea.mockResolvedValue({ ...legs, state });
  open();
  await screen.findByRole('heading', { level: 1 });
  expect(screen.queryByRole('button', { name: /workout|exercises/ })).toBeNull();
});

test('a brand-new user: not trained yet, empty bars without numbers, and the Start button', async () => {
  getArea.mockResolvedValue({
    muscle_group: 'legs', state: 'none', recent_sets: 0, usual_sets: null,
    weeks: weeks.map((week) => ({ ...week, sets: 0 })),
  });
  open();
  expect(await screen.findByRole('heading', { level: 1, name: 'Not trained yet' })).toBeInTheDocument();
  expect(screen.getByText('0 sets in the last 7 days')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Start a legs workout' })).toBeInTheDocument();
  expect(screen.getByRole('img', { name: /^Sets per week/ })).toBeInTheDocument();
  expect(screen.queryByText('0')).not.toBeInTheDocument();
  expect(screen.queryByText(/usual/)).not.toBeInTheDocument();
});

describe('sessions card', () => {
  const session = (i) => ({
    workout_id: 40 + i, workout_day: `2026-12-${String(19 - i).padStart(2, '0')}`, name: 'Chest and Arms Workout', area_volume: 5880 - i,
  });
  const chest = (count, extra = {}) => ({
    ...legs, muscle_group: 'chest', sessions: Array.from({ length: count }, (_, i) => session(i)), sessions_total: count,
    last_vs_previous: null, ...extra,
  });
  const openChest = async (area) => {
    getArea.mockResolvedValue(area);
    open('/areas/chest');
    await screen.findByRole('heading', { level: 1, name: 'Less than your usual' });
  };

  test('lists date, short title and the area volume; a row opens the workout', async () => {
    await openChest(chest(2));
    expect(screen.getByText('Chest sessions')).toBeInTheDocument();
    const rows = screen.getAllByRole('link', { name: /Chest \+ Arms/ });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent(/Dec 19/);
    expect(rows[0]).toHaveTextContent('5,880 lb');
    expect(rows[1]).toHaveTextContent(/Dec 18/);
    expect(rows[0]).toHaveAttribute('href', '/workouts/40');
    fireEvent.click(rows[0]);
    expect(await screen.findByText('Workout view')).toBeInTheDocument();
  });

  test.each([
    [{ direction: 'more', percent: 6 }, 'Last session: 6% more than the one before'],
    [{ direction: 'same', percent: 1 }, 'Last session: about the same as the one before'],
    [{ direction: 'less', percent: 8 }, 'Last session: 8% less than the one before'],
  ])('top line for %j', async (last_vs_previous, line) => {
    await openChest(chest(2, { last_vs_previous }));
    expect(screen.getByText(line)).toBeInTheDocument();
  });

  test('no top line without a comparison', async () => {
    await openChest(chest(1));
    expect(screen.getAllByRole('link', { name: /Chest \+ Arms/ })).toHaveLength(1);
    expect(screen.queryByText(/Last session/)).not.toBeInTheDocument();
  });

  test('hidden without sessions, and with an answer that has none', async () => {
    await openChest(chest(0));
    expect(screen.queryByText('Chest sessions')).not.toBeInTheDocument();
  });

  test('an answer kept from before sessions existed still shows the page', async () => {
    await openChest({ ...legs, muscle_group: 'chest' });
    expect(screen.queryByText('Chest sessions')).not.toBeInTheDocument();
  });

  test('three sessions, then Show all N', async () => {
    await openChest(chest(5));
    expect(screen.getAllByRole('link', { name: /Chest \+ Arms/ })).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 5' }));
    expect(screen.getAllByRole('link', { name: /Chest \+ Arms/ })).toHaveLength(5);
    expect(screen.getByRole('button', { name: 'Show fewer' })).toHaveAttribute('aria-expanded', 'true');
  });

  test('more sessions than the 20 listed: "Show latest 20", then a quiet line with the total', async () => {
    await openChest(chest(20, { sessions_total: 37 }));
    expect(screen.queryByRole('button', { name: /Show all/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Latest 20 of 37 sessions')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show latest 20' }));
    expect(screen.getAllByRole('link', { name: /Chest \+ Arms/ })).toHaveLength(20);
    expect(screen.getByText('Latest 20 of 37 sessions')).toHaveClass('text-muted-foreground');
    fireEvent.click(screen.getByRole('button', { name: 'Show fewer' }));
    expect(screen.queryByText('Latest 20 of 37 sessions')).not.toBeInTheDocument();
  });

  test('exactly 20 sessions: "Show all 20" and no line', async () => {
    await openChest(chest(20));
    fireEvent.click(screen.getByRole('button', { name: 'Show all 20' }));
    expect(screen.queryByText(/Latest 20 of/)).not.toBeInTheDocument();
  });

  test('three or fewer need no toggle', async () => {
    await openChest(chest(3));
    expect(screen.queryByRole('button', { name: /Show all/ })).not.toBeInTheDocument();
  });
});

test('the top bar title stops growing at 6vw, so "Shoulders" stays whole at 320 px with large text', async () => {
  getArea.mockResolvedValue({ ...legs, muscle_group: 'shoulders' });
  open('/areas/shoulders');
  expect(await screen.findByText('shoulders', { selector: 'span' })).toHaveClass('text-[length:min(1.125rem,6vw)]');
});

describe('lifts card', () => {
  const set = (weight, reps, extra = {}) => ({ weight, weight_unit: 'lb', reps, uses_body_weight: false, ...extra });
  const lifts = [
    { exercise_id: 1, name: 'Barbell Bench Press - Medium Grip', is_custom: false, best_set: set(195, 8), last_done: '2026-12-14', trend: 'rising' },
    { exercise_id: 2, name: 'Dumbbell Flyes', is_custom: false, best_set: set(40, 12), last_done: '2026-12-10', trend: 'stalled' },
    { exercise_id: 3, name: 'Dips - Chest Version', is_custom: false, best_set: set(0, 10, { uses_body_weight: true }), last_done: '2026-12-01', trend: 'unknown' },
    { exercise_id: 4, name: 'my Odd press - wide', is_custom: true, best_set: null, last_done: '2026-11-30', trend: 'falling' },
    { exercise_id: 5, name: 'Cable Crossover', is_custom: false, best_set: set(50, 10), last_done: `${new Date().getFullYear()}-01-05`, trend: 'old' },
  ];
  const openChest = async (extra) => {
    getArea.mockResolvedValue({ ...legs, muscle_group: 'chest', sessions: [], sessions_total: 0, last_vs_previous: null, ...extra });
    open('/areas/chest');
    await screen.findByRole('heading', { level: 1, name: 'Less than your usual' });
  };
  const card = () => screen.getByRole('region', { name: 'Chest lifts' });

  test('rows in the given order: short name, best set, trend word; a row opens the exercise page', async () => {
    await openChest({ lifts });
    const rows = within(card()).getAllByRole('link');
    expect(rows.map((row) => row.getAttribute('href'))).toEqual(
      ['/exercises/1', '/exercises/2', '/exercises/3', '/exercises/4', '/exercises/5']);
    expect(rows.map((row) => row.getAttribute('aria-label'))).toEqual([
      'Bench Press, 195 lb × 8, rising',
      'Dumbbell Flyes, 40 lb × 12, steady',
      'Dips - Chest Version, 10 × BW', // shortLiftName only drops a grip or an equipment word
      'my Odd press - wide, easing',
      'Cable Crossover, 50 lb × 10, not since Jan',
    ]);
    expect(within(card()).getByText('195 lb × 8')).toBeInTheDocument();
    expect(within(card()).getByText('10 × BW')).toBeInTheDocument();
    expect(card().querySelectorAll('[data-chevron]')).toHaveLength(5);
  });

  test('only Rising is green; the other words are plain', async () => {
    await openChest({ lifts });
    expect(within(card()).getByText('Rising')).toHaveClass('text-primary');
    ['Steady', 'Easing', 'Not since Jan'].forEach((word) => {
      expect(within(card()).getByText(word)).toHaveClass('text-muted-foreground');
      expect(within(card()).getByText(word)).not.toHaveClass('text-primary');
    });
  });

  test('sits under the sessions card', async () => {
    await openChest({
      lifts, sessions: [{ workout_id: 40, workout_day: '2026-12-14', name: 'Chest Workout', area_volume: 5000 }], sessions_total: 1 });
    const sessions = screen.getByText('Chest sessions');
    expect(sessions.compareDocumentPosition(card()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test('hidden without lifts, and with an answer kept from before lifts existed', async () => {
    await openChest({ lifts: [] });
    expect(screen.queryByText('Chest lifts')).not.toBeInTheDocument();
  });

  test('an answer without lifts still shows the page', async () => {
    await openChest();
    expect(screen.queryByText('Chest lifts')).not.toBeInTheDocument();
  });
});
