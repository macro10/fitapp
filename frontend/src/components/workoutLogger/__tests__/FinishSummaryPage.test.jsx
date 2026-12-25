import { keepPlace, placeOf } from '../../../utils/keptPages';
import { StrictMode } from 'react';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import FinishSummaryPage from '../FinishSummaryPage';
import { getCrewDay, getExerciseRecords, getWorkoutDetail, createTemplate } from '../../../api';

import { NavigationProvider, useNav } from '../../../contexts/NavigationContext';
const BackStub = ({ label }) => {
  const { back } = useNav();
  return <button type="button" onClick={() => back({ slide: false })}>{label}</button>;
};
jest.mock('../../../api', () => ({
  getCrewDay: jest.fn(),
  getExerciseRecords: jest.fn(),
  getWorkoutDetail: jest.fn(),
  createTemplate: jest.fn(),
}));
let mockUnit = 'lb';
jest.mock('../../../contexts/PreferencesContext', () => ({
  useWeightUnit: () => mockUnit,
  usePreferences: () => ({ weightUnit: mockUnit, setWeightUnit: async () => true }),
}));
jest.mock('../../../hooks/use-toast', () => ({ useToast: () => ({ toast: jest.fn() }) }));

const bench = { id: 1, name: 'Bench Press', muscle_group: 'chest' };
const row = { id: 5, name: 'Renegade Row', muscle_group: 'back' };

const saved = {
  id: 20,
  name: 'Chest and Back Workout',
  date: '2026-12-05T18:00:00Z', workout_day: '2026-12-05',
  total_volume: 5000,
  performed_exercises: [
    { id: 41, exercise: row, sets: 2, reps_per_set: [10, 10], weights_per_set: [50, 50] },
    { id: 40, exercise: bench, sets: 3, reps_per_set: [8, 8, 6], weights_per_set: [145, 155, 165] },
  ],
};
const earlier = { id: 12, name: 'Chest and Back Workout', date: '2026-12-01T18:00:00Z', workout_day: '2026-12-01', total_volume: 4000 };
const older = { id: 9, name: 'Chest and Back Workout', date: '2026-11-20T18:00:00Z', workout_day: '2026-11-20', total_volume: 9000 };
const other = { id: 15, name: 'Leg Workout', date: '2026-12-03T18:00:00Z', workout_day: '2026-12-03', total_volume: 8000 };

let mockWorkoutCtx;
const mockExerciseCtx = { exerciseMap: { 1: bench, 5: row } };
jest.mock('../../../contexts/WorkoutContext', () => ({ useWorkouts: () => mockWorkoutCtx }));
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ username: 'demo' }) }));
jest.mock('../../../contexts/ExerciseContext', () => ({ useExercises: () => mockExerciseCtx }));

const setWorkouts = (workouts) => { mockWorkoutCtx = { workouts, loaded: true }; };

const pr = (workout_id, kind, value, previous_best, unit = 'lb') => ({
  workout_id, date: '2026-12-05T18:00:00Z', workout_day: '2026-12-05', kind, value, previous_best, unit,
});
const records = (prs) => ({ best_e1rm: null, prs, series: [], series_unit: 'lb' });
// Server-computed records: PRs of other workouts (an earlier one, and a later one) are ignored here
const recordsById = {
  1: records([pr(12, 'heaviest', 160, 150), pr(20, 'heaviest', 165, 160), pr(25, 'e1rm', 300, 200)]),
  5: records([pr(12, 'heaviest', 55, 50)]),
};

const renderAt = (state = { durationMs: 47 * 60000 }) =>
  render(
    <StrictMode>
      <MemoryRouter initialEntries={[{ pathname: '/workouts/20/summary', state }]}><NavigationProvider seed={false}>
        <Routes>
          <Route path="/" element={<div>home</div>} />
          <Route path="/workouts/:id/summary" element={<FinishSummaryPage />} />
          <Route path="/friends/crew" element={<BackStub label="crew page" />} />
        </Routes>
      </NavigationProvider></MemoryRouter>
    </StrictMode>
  );

beforeEach(() => {
  mockUnit = 'lb';
  sessionStorage.clear();
  localStorage.clear();
  getExerciseRecords.mockReset();
  getExerciseRecords.mockImplementation((id) => Promise.resolve(recordsById[id] || records([])));
  getWorkoutDetail.mockReset();
  getCrewDay.mockReset();
  getCrewDay.mockResolvedValue(null);
  createTemplate.mockReset();
  setWorkouts([saved, earlier, other, older]);
});

const text = (el) => el.textContent.replace(/\u00A0/g, ' ');
const meta = () => text(screen.getByTestId('workout-meta'));
// the trophy lines, each with its lift's card: ["Bench Press: Heaviest 165 lb"]
const recordLines = async () => (await screen.findAllByTestId('records-line')).map((line) =>
  `${line.closest('li').querySelector('a').getAttribute('aria-label') || line.closest('li').querySelector('a').textContent}: ${text(line).replace('Personal records: ', '')}`);

test('short workout title (the full name stays its accessible name) and one meta line, no stat tiles', async () => {
  renderAt();
  const title = screen.getByRole('heading', { level: 1, name: 'Chest and Back Workout' });
  expect(title).toHaveTextContent(/^Chest \+ Back$/);
  expect(screen.getByText('Workout saved')).toBeInTheDocument();
  expect(meta()).toBe('47 min · 5,000 lb · 5 sets'); // just finished: the day is today, so it is left out
  expect(screen.getAllByText(/5,000 lb/)).toHaveLength(1);
  expect(screen.queryByText('Volume')).toBeNull();
  expect(screen.queryByText('Exercises')).toBeNull();
  expect(screen.queryByText('Duration')).toBeNull();
  await screen.findAllByTestId('records-line');
});

test('a renamed workout keeps its title as typed', async () => {
  setWorkouts([{ ...saved, name: 'Monday grind' }]);
  renderAt();
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Monday grind$/);
  await screen.findAllByTestId('records-line');
});

test('each lift is one card: short name, sets line, records inside; no separate PR section', async () => {
  renderAt();
  expect(await recordLines()).toEqual(['Bench Press: Heaviest 165 lb']);
  const cards = within(screen.getByRole('list', { name: 'Exercises' })).getAllByRole('listitem');
  expect(cards.map(text)).toEqual(['Bench Press8 × 145 · 8 × 155 · 6 × 165 lbPersonal records: Heaviest 165 lb', 'Renegade Row2 × 10 @ 50 lb']);
  expect(screen.getAllByText('Bench Press')).toHaveLength(1);
  expect(screen.queryByRole('region', { name: /personal records/i })).toBeNull();
  expect(screen.queryByText(/new prs?$/i)).toBeNull();
  expect(screen.queryByText(/prev/)).toBeNull();
  expect(screen.getByRole('link', { name: /Bench Press/ })).toHaveAttribute('href', '/exercises/1');
});

test('shows only the PR events of this workout from the records endpoint', async () => {
  renderAt();
  expect(await recordLines()).toEqual(['Bench Press: Heaviest 165 lb']);
  expect(getExerciseRecords).toHaveBeenCalledWith('1');
  expect(getExerciseRecords).toHaveBeenCalledWith('5');
});

test('one set earning both strength kinds shows Heaviest and Est. 1RM rows', async () => {
  getExerciseRecords.mockImplementation((id) => Promise.resolve(
    String(id) === '1'
      ? records([pr(20, 'e1rm', 192.5, 180.33), pr(20, 'heaviest', 165, 160)])
      : records([])
  ));
  renderAt();
  expect(await recordLines()).toEqual(['Bench Press: Heaviest 165 lb · Est. 1RM 192.5 lb']); // one line per lift, both kinds in it
});

test('bodyweight PRs: Most reps, Heaviest added, Est. 1RM (in order, weights in the preference)', async () => {
  mockUnit = 'kg';
  getExerciseRecords.mockImplementation((id) => Promise.resolve(
    String(id) === '1'
      ? records([pr(20, 'e1rm', 263.64, 257.21), pr(20, 'added', 55.12, 44.09), pr(20, 'reps', 12, 10, 'reps')])
      : records([])
  ));
  renderAt();
  expect(await recordLines()).toEqual(['Bench Press: Most reps 12 reps · Heaviest added 25 kg · Est. 1RM 119.6 kg']);
});

test('PR weights shown in kg when the preference is kg', async () => {
  mockUnit = 'kg';
  getExerciseRecords.mockImplementation((id) => Promise.resolve(
    String(id) === '1'
      ? records([pr(20, 'heaviest', 225.97, 220.46), pr(20, 'e1rm', 263.64, 257.21)])
      : records([])
  ));
  renderAt();
  expect(await recordLines()).toEqual(['Bench Press: Heaviest 102.5 kg · Est. 1RM 119.6 kg']);
});

test('shows the volume change vs the most recent workout with the same name', async () => {
  renderAt();
  const section = screen.getByRole('region', { name: /compared with last time/i });
  expect(section).toHaveTextContent('+1,000 lb (+25%)');
  expect(section).toHaveTextContent('vs last Chest and Back Workout · Dec 1');
  await screen.findAllByTestId('records-line');
});

test('no PRs and no previous workout: no trophy lines, no PR section, neutral comparison copy', async () => {
  getExerciseRecords.mockImplementation(() => Promise.resolve(records([])));
  setWorkouts([saved, other]);
  renderAt();
  await waitFor(() => expect(getExerciseRecords).toHaveBeenCalled());
  await waitFor(() => expect(screen.getByRole('region', { name: /compared with last time/i }))
    .toHaveTextContent(/first time logging this workout/i));
  expect(screen.queryByRole('region', { name: /personal records/i })).toBeNull();
  expect(screen.queryByTestId('records-line')).toBeNull();
  expect(screen.queryByText(/\bPRs?\b/)).toBeNull();
  expect(screen.getAllByTestId('sets-line')).toHaveLength(2);
});

test('the first-time sentence shows once per user, then the empty comparison card stays away', async () => {
  setWorkouts([saved, other]);
  const { unmount } = renderAt();
  expect(await screen.findByText(/first time logging this workout/i)).toBeInTheDocument();
  expect(localStorage.getItem('firstSummaryHint:demo')).toBe('1');
  unmount();
  renderAt();
  expect(await screen.findByTestId('workout-meta')).toBeInTheDocument(); // the summary is up
  expect(screen.queryByText(/first time logging this workout/i)).toBeNull();
  expect(screen.queryByRole('region', { name: /compared with last time/i })).toBeNull();
});

test('a workout with something to compare does not use up the first-time sentence', async () => {
  renderAt();
  expect(await screen.findByRole('region', { name: /compared with last time/i })).toHaveTextContent(/vs last/i);
  expect(localStorage.getItem('firstSummaryHint:demo')).toBeNull();
});

test('while the workout list is loading, the comparison shows a neutral loading state', async () => {
  mockWorkoutCtx = { workouts: [saved], loading: true, loaded: true };
  renderAt();
  expect(screen.getByRole('region', { name: /compared with last time/i })).toHaveTextContent(/loading comparison/i);
  await screen.findAllByTestId('records-line');
});

test('after the first-time sentence was seen, no loading card is drawn and taken away again', async () => {
  localStorage.setItem('firstSummaryHint:demo', '1');
  mockWorkoutCtx = { workouts: [saved], loading: true, loaded: true };
  renderAt();
  expect(await screen.findByTestId('workout-meta')).toBeInTheDocument();
  expect(screen.queryByText(/loading comparison/i)).toBeNull();
  expect(screen.queryByRole('region', { name: /compared with last time/i })).toBeNull();
});

test('a summary opened before the workout list is known (reload) does not use up the first-time sentence', async () => {
  mockWorkoutCtx = { workouts: [], loading: false, loaded: false };
  getWorkoutDetail.mockResolvedValue(saved);
  renderAt(null);
  expect(await screen.findByTestId('workout-meta')).toBeInTheDocument();
  expect(screen.queryByText(/first time logging this workout/i)).toBeNull();
  expect(localStorage.getItem('firstSummaryHint:demo')).toBeNull();
});

test('records failures just hide PRs', async () => {
  getExerciseRecords.mockRejectedValue(new Error('down'));
  renderAt();
  await waitFor(() => expect(getExerciseRecords).toHaveBeenCalled());
  await new Promise((r) => setTimeout(r, 0));
  expect(screen.queryByTestId('records-line')).toBeNull();
  expect(screen.getByText('Workout saved')).toBeInTheDocument();
});

test('deep link without duration state: no duration stat, details fetched', async () => {
  setWorkouts([{ ...saved, performed_exercises: undefined }, earlier]);
  getWorkoutDetail.mockResolvedValue(saved);
  renderAt(null);
  expect(await screen.findByText('Workout saved')).toBeInTheDocument();
  expect(screen.queryByText('Duration')).toBeNull();
  expect(meta()).toMatch(/^Sat, Dec 5(, 2026)? · 5,000 lb · 5 sets$/);
  await screen.findAllByTestId('records-line');
});

test('Save as template opens the shared sheet and saves the exercises', async () => {
  createTemplate.mockResolvedValue({ id: 3 });
  renderAt();
  fireEvent.click(screen.getByRole('button', { name: /save as template/i }));
  const sheet = await screen.findByRole('dialog');
  expect(within(sheet).getByText('Bench Press')).toBeInTheDocument();
  fireEvent.click(within(sheet).getByRole('button', { name: /save template/i }));
  await waitFor(() => expect(createTemplate).toHaveBeenCalledWith({
    name: 'Chest and Back Workout',
    exercises: [{ exercise_id: 1, target_sets: 3 }, { exercise_id: 5, target_sets: 2 }],
  }));
});

test('Done returns Home at the top', async () => {
  keepPlace('/', 500);
  renderAt();
  await screen.findAllByTestId('records-line');
  fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
  expect(screen.getByText('home')).toBeInTheDocument();
  expect(placeOf('/')).toBe(0);
});

describe('superset grouping', () => {
  const fly = { id: 7, name: 'Cable Fly', muscle_group: 'chest' };
  const withSuperset = {
    ...saved,
    performed_exercises: [
      { id: 40, exercise: bench, sets: 3, reps_per_set: [8, 8, 6], weights_per_set: [145, 155, 165], superset_group: 2 },
      { id: 41, exercise: fly, sets: 1, reps_per_set: [12], weights_per_set: [30] },
      { id: 42, exercise: row, sets: 2, reps_per_set: [10, 10], weights_per_set: [50, 50], superset_group: 2 },
    ],
  };
  const topItems = () => within(screen.getByRole('list', { name: 'Exercises' })).getAllByRole('listitem')
    .filter((li) => li.parentElement.getAttribute('aria-label') === 'Exercises');

  test('superset members show together under a Superset label, in member order; PRs/volume unchanged', async () => {
    setWorkouts([withSuperset, earlier]);
    renderAt();
    const items = topItems();
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveAttribute('data-testid', 'superset-group');
    expect(within(items[0]).getByText('Superset')).toBeInTheDocument();
    const members = within(items[0]).getAllByTestId('superset-member');
    expect(members.map((m) => m.textContent)).toEqual([
      expect.stringMatching(/^Bench Press8 × 145/),
      expect.stringMatching(/^Renegade Row2 × 10/),
    ]);
    expect(items[1]).toHaveTextContent(/^Cable Fly1 × 12/);
    expect(meta()).toBe('47 min · 5,000 lb · 6 sets');
    expect(await recordLines()).toEqual(['Bench Press: Heaviest 165 lb']);
  });

  test('a workout without supersets lists each exercise on its own, no Superset label', async () => {
    renderAt();
    const items = topItems();
    expect(items.map((li) => li.textContent)).toEqual([
      expect.stringMatching(/^Bench Press8 × 145/),
      expect.stringMatching(/^Renegade Row2 × 10/),
    ]);
    expect(screen.queryByTestId('superset-group')).toBeNull();
    await screen.findAllByTestId('records-line');
  });
});

describe('cardio', () => {
  const running = { id: 4, name: 'Running', muscle_group: 'legs', category: 'cardio' };
  const run = (id, duration_sec, distance = null, distance_unit = null) => ({
    id, exercise: running, sets: 0, reps_per_set: [], weights_per_set: [], duration_sec, distance, distance_unit,
  });
  const cardioSaved = {
    id: 20, name: 'Cardio Workout', date: '2026-12-05T18:00:00Z', workout_day: '2026-12-05', total_volume: 0,
    performed_exercises: [run(60, 1800, 5, 'km')],
  };
  const cardioEarlier = {
    id: 12, name: 'Cardio Workout', date: '2026-12-01T18:00:00Z', workout_day: '2026-12-01', total_volume: 0, cardio_duration_sec: 1500,
  };
  const cardioEarlierDetail = { ...cardioEarlier, performed_exercises: [run(50, 1500, 3, 'mi')] };

  beforeEach(() => {
    mockExerciseCtx.exerciseMap = { 1: bench, 5: row, 4: running };
    getExerciseRecords.mockImplementation(() => Promise.resolve(records([pr(20, 'distance', 5, 4.83, 'km')])));
    getWorkoutDetail.mockImplementation((id) => Promise.resolve(id === 12 ? cardioEarlierDetail : null));
    setWorkouts([cardioSaved, cardioEarlier]);
  });

  test('cardio PRs: longest distance', async () => {
    renderAt();
    expect(await recordLines()).toEqual(['Running: Longest distance 5 km']);
    // cardio-only: the day and the time it took; no "0 lb", no sets
    expect(meta()).toMatch(/^Sat, Dec 5(, 2026)? · 47 min$/);
    expect(screen.getByTestId('cardio-line')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Cardio Workout' })).toHaveTextContent(/^Cardio$/);
  });

  test('cardio PRs: fastest pace', async () => {
    getExerciseRecords.mockImplementation(() => Promise.resolve(records([pr(20, 'pace', 360, 400, 'km')])));
    renderAt();
    expect(await recordLines()).toEqual(['Running: Fastest pace 6:00/km']);
  });

  test('cardio-only vs cardio-only compares total duration and distance, not volume', async () => {
    renderAt();
    const section = screen.getByRole('region', { name: /compared with last time/i });
    await waitFor(() => expect(section).toHaveTextContent('+5:00 (+20%) · +0.17 km'));
    expect(section).toHaveTextContent('vs last Cardio Workout · Dec 1');
    expect(section).not.toHaveTextContent(/lb/);
    expect(getWorkoutDetail).toHaveBeenCalledWith(12);
  });

  test('previous same-name workout with strength: compares volume as before', async () => {
    getWorkoutDetail.mockResolvedValue({ ...cardioEarlier, performed_exercises: [run(50, 1500), { id: 51, exercise: bench, sets: 1, reps_per_set: [5], weights_per_set: [100] }] });
    renderAt();
    const section = screen.getByRole('region', { name: /compared with last time/i });
    await waitFor(() => expect(section).toHaveTextContent('vs last Cardio Workout'));
    await waitFor(() => expect(section).toHaveTextContent(/lb/));
    expect(screen.queryByTestId('cardio-comparison')).toBeNull();
  });

  test('previous details fail to load: no "0 lb" volume fallback', async () => {
    getWorkoutDetail.mockRejectedValue(new Error('down'));
    renderAt();
    const section = screen.getByRole('region', { name: /compared with last time/i });
    await waitFor(() => expect(section).toHaveTextContent(/couldn’t load the comparison/i));
    expect(section).not.toHaveTextContent(/lb/);
    await screen.findAllByTestId('records-line');
  });

  test('mixed workout: volume comparison, previous details not fetched', async () => {
    const mixed = { ...saved, performed_exercises: [...saved.performed_exercises, run(61, 600)] };
    setWorkouts([mixed, { ...earlier, cardio_duration_sec: 600 }]);
    renderAt();
    const section = screen.getByRole('region', { name: /compared with last time/i });
    expect(section).toHaveTextContent('+1,000 lb (+25%)');
    await screen.findAllByTestId('records-line');
    expect(getWorkoutDetail).not.toHaveBeenCalled();
  });
});

describe('a Strength Goal reached by this workout', () => {
  const goal = { id: 3, exercise: { ...bench, body_weight_share: null }, weight: 225, weight_unit: 'lb', reps: 5 };
  const GoalForm = () => {
    const navigate = useNavigate();
    return <button onClick={() => navigate(-1)}>form for {useLocation().state.exercise.name}</button>;
  };
  const renderReached = (reachedGoals) => render(
    <StrictMode>
      <MemoryRouter initialEntries={[{ pathname: '/workouts/20/summary', state: { durationMs: 47 * 60000, reachedGoals } }]}><NavigationProvider seed={false}>
        <Routes>
          <Route path="/goals/new" element={<GoalForm />} />
          <Route path="/goals/reached" element={<BackStub label="reached goals page" />} />
          <Route path="/" element={<div>home</div>} />
          <Route path="/workouts/:id/summary" element={<FinishSummaryPage />} />
        </Routes>
      </NavigationProvider></MemoryRouter>
    </StrictMode>
  );
  const block = () => screen.queryByRole('region', { name: 'Strength goals reached' });

  test('is celebrated once, with a link to set the next one', async () => {
    renderReached([goal]);
    await screen.findAllByTestId('records-line');
    expect(block()).toHaveTextContent('You did it: Bench Press 225 lb × 5');
    // motion only without prefers-reduced-motion
    expect(block().className.split(' ').filter((c) => /animate|fade|zoom/.test(c)).every((c) => c.startsWith('motion-safe:'))).toBe(true);
    fireEvent.click(screen.getByRole('link', { name: 'Set the next one for Bench Press' }));
    fireEvent.click(screen.getByRole('button', { name: 'form for Bench Press' }));
    await screen.findAllByTestId('records-line');
    expect(block()).not.toBeInTheDocument();
    expect(meta()).toContain('47 min · '); // the rest of the state stays
  });

  test('the whole banner opens the reached goals (tappable 03)', async () => {
    renderReached([goal]);
    await screen.findAllByTestId('records-line');
    fireEvent.click(screen.getByRole('link', { name: /You did it: Bench Press/ }));
    expect(await screen.findByText('reached goals page')).toBeInTheDocument();
  });

  test('two goals: one banner, one link to the reached goals, with a chevron', async () => {
    const squat = { id: 4, exercise: { id: 5, name: 'Squat', muscle_group: 'legs', category: 'strength', body_weight_share: null }, weight: 315, weight_unit: 'lb', reps: 3 };
    renderReached([goal, squat]);
    await screen.findAllByTestId('records-line');
    const links = within(block()).getAllByRole('link').filter((a) => a.getAttribute('href') === '/goals/reached');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAccessibleName(expect.stringMatching(/Bench Press.*Squat/));
    expect(block().querySelector('[data-chevron]')).not.toBeNull();
    expect(within(block()).getAllByRole('link', { name: /Set the next one/ })).toHaveLength(2);
  });

  test('banner -> reached goals -> back lands on the summary, not Home', async () => {
    renderReached([goal]);
    await screen.findAllByTestId('records-line');
    fireEvent.click(screen.getByRole('link', { name: /You did it: Bench Press/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'reached goals page' }));
    expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(screen.queryByText('home')).not.toBeInTheDocument();
  });

  test('nothing is shown without one', async () => {
    renderReached([]);
    await screen.findAllByTestId('records-line');
    expect(block()).not.toBeInTheDocument();
  });
});

describe('the Crew day', () => {
  const crewDay = (number, extra = {}) => ({ crew: { name: 'Iron Crew' }, number, target: 12, reached: number === 12, ...extra });
  const card = () => screen.findByRole('region', { name: 'Crew' });
  const loggedExercises = () => screen.getByRole('region', { name: 'Logged exercises' });
  const isBefore = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  test.each([
    [10, 'Day 10 of 12 for Iron Crew'],
    [12, 'Iron Crew reached its target'],
    [13, 'Day 13 for Iron Crew'],
  ])('day %i reads "%s"', async (number, words) => {
    getCrewDay.mockResolvedValue(crewDay(number));
    renderAt();
    expect((await card()).textContent).toBe(words);
    expect(getCrewDay).toHaveBeenCalledWith(20, expect.stringMatching(/^\d{4}-\d\d-\d\d$/));
    expect(isBefore(await card(), loggedExercises())).toBe(true);
  });

  test('the card opens the Crew page (tappable 03)', async () => {
    getCrewDay.mockResolvedValue(crewDay(10));
    renderAt();
    const link = (await card()).querySelector('a');
    expect(link).toHaveAttribute('href', '/friends/crew');
    expect(link).toHaveAccessibleName('Day 10 of 12 for Iron Crew');
  });

  test('crew card -> Crew page -> back lands on the summary, not Home', async () => {
    getCrewDay.mockResolvedValue(crewDay(10));
    renderAt();
    fireEvent.click((await card()).querySelector('a'));
    fireEvent.click(await screen.findByRole('button', { name: 'crew page' }));
    expect(await card()).toBeInTheDocument();
    expect(screen.queryByText('home')).not.toBeInTheDocument();
  });

  test('nothing when the day already counted, while loading, or when it fails', async () => {
    for (const answer of [async () => null, () => new Promise(() => {}), async () => { throw new Error('offline'); }]) {
      getCrewDay.mockImplementation(answer);
      const { unmount } = renderAt();
      await screen.findAllByTestId('records-line');
      expect(screen.queryByRole('region', { name: 'Crew' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Done' })).toBeEnabled();
      unmount();
    }
  });

  test('an answer that comes late goes below the exercises, so they stay where they are', async () => {
    let answer;
    getCrewDay.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    renderAt();
    await screen.findAllByTestId('records-line');
    const now = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now + 400);
    await act(async () => answer(crewDay(10)));
    clock.mockRestore();
    expect(isBefore(loggedExercises(), await card())).toBe(true);
  });
});

test('area chips under the meta line link to the areas trained', async () => {
  renderAt();
  const chips = await screen.findAllByRole('link', { name: / area$/ });
  expect(chips.map((chip) => chip.textContent)).toEqual(['Chest', 'Back']);
  expect(chips.map((chip) => chip.getAttribute('href'))).toEqual(['/areas/chest', '/areas/back']);
});
