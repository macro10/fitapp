import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { NavigationProvider } from '../../../contexts/NavigationContext';
import { MemoryRouter, Routes, Route, useLocation, useParams } from 'react-router-dom';
import ExerciseSelectorPage from '../ExerciseSelectorPage';
import { Toaster } from '../../ui/toaster';
import { createCustomExercise, updateCustomExercise, getTemplates } from '../../../api';
import { getDraft, listDrafts } from '../../../utils/workoutDrafts';
import { daysBefore, toDateKey } from '../../../utils/bodyWeight';

jest.mock('../../../api', () => ({
  createCustomExercise: jest.fn(),
  updateCustomExercise: jest.fn(),
  getTemplates: jest.fn(),
  deleteTemplate: jest.fn(),
}));

const DAY = 24 * 60 * 60 * 1000;
const mockExercises = [
  { id: 1, name: 'Squat', muscle_group: 'legs', equipment: 'barbell' },
  { id: 2, name: 'Bench Press', muscle_group: 'chest', equipment: 'barbell' },
  { id: 3, name: 'Barbell Curl', muscle_group: 'arms', equipment: 'barbell' },
  { id: 4, name: 'My Cable Fly', muscle_group: 'chest', equipment: null, is_custom: true },
];
const mockSetExercises = jest.fn();
const mockExerciseCtx = {
  exercises: mockExercises, loading: false, loadExercises: () => Promise.resolve(), setExercises: mockSetExercises,
};
const mockWorkoutCtx = {
  workouts: [
    { id: 10, date: new Date(Date.now() - 2 * DAY).toISOString(), workout_day: daysBefore(toDateKey(), 2), performed_exercises: [{ exercise: { id: 3 } }] },
    { id: 11, date: new Date(Date.now() - 9 * DAY).toISOString(), workout_day: daysBefore(toDateKey(), 9), performed_exercises: [{ exercise: 1 }] },
  ],
};
jest.mock('../../../contexts/ExerciseContext', () => ({ useExercises: () => mockExerciseCtx }));
jest.mock('../../../contexts/WorkoutContext', () => ({ useWorkouts: () => mockWorkoutCtx }));

function LoggerProbe() {
  const { draftId } = useParams();
  const { state } = useLocation();
  const pick = listDrafts().find((d) => d.pick)?.pick;
  const picked = pick && (pick.superset ? `partner=${pick.exercise.name}` : pick.exercise.name);
  return <div>logger:{draftId}:{picked ?? 'none'}</div>;
}

const renderAt = (path = '/workout/exercise-selector') =>
  render(
    <MemoryRouter initialEntries={[path]}><NavigationProvider seed={false}>
      <Routes>
        <Route path="/workout/exercise-selector" element={<ExerciseSelectorPage />} />
        <Route path="/log/:draftId/add" element={<ExerciseSelectorPage />} />
        <Route path="/log/:draftId" element={<LoggerProbe />} />
        <Route path="/log/:draftId/exercise/:itemKey" element={<LoggerProbe />} />
      </Routes>
      <Toaster />
    </NavigationProvider></MemoryRouter>
  );

const sectionRows = (name) =>
  within(screen.getByRole('region', { name })).getAllByRole('listitem').map((li) => li.textContent);

beforeEach(() => {
  localStorage.clear();
  createCustomExercise.mockReset();
  updateCustomExercise.mockReset();
  getTemplates.mockReset().mockResolvedValue([]);
  mockSetExercises.mockReset();
});

test('shows Recent (most recent first) then All A–Z, with muscle · equipment · last done subtitles', () => {
  renderAt();
  expect(sectionRows('Recent')).toEqual(['Barbell CurlArms · Barbell · 2d', 'SquatLegs · Barbell · 1w']);
  expect(sectionRows('All A–Z')).toEqual([
    'Barbell CurlArms · Barbell · 2d',
    'Bench PressChest · Barbell',
    'My Cable FlyCustomChest',
    'SquatLegs · Barbell · 1w',
  ]);
  expect(screen.getByRole('button', { name: 'Edit My Cable Fly' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Edit Squat' })).not.toBeInTheDocument();
});

test('chips filter by muscle group; All resets', () => {
  renderAt();
  const chips = screen.getByRole('group', { name: 'Muscle group filter' });
  expect(within(chips).getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(within(chips).getByRole('button', { name: 'Chest' }));
  expect(within(chips).getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'false');
  expect(sectionRows('All A–Z')).toHaveLength(2);
  expect(screen.queryByRole('region', { name: 'Recent' })).not.toBeInTheDocument();
  fireEvent.click(within(chips).getByRole('button', { name: 'All' }));
  expect(sectionRows('All A–Z')).toHaveLength(4);
});

test('?group= starts filtered; the chip clears like a tapped one and search still works', () => {
  renderAt('/workout/exercise-selector?group=legs');
  const legs = screen.getByRole('button', { name: 'Legs' });
  expect(legs).toHaveAttribute('aria-pressed', 'true');
  expect(sectionRows('All A–Z')).toHaveLength(1);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'bench' } });
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(legs).toHaveAttribute('aria-pressed', 'false');
  expect(sectionRows('All A–Z')).toEqual(['Bench PressChest · Barbell']);
});

test('an unknown ?group= is ignored', () => {
  renderAt('/workout/exercise-selector?group=wings');
  expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
  expect(sectionRows('All A–Z')).toHaveLength(4);
});

test('search has a clear button that empties it', () => {
  renderAt();
  const input = screen.getByRole('searchbox', { name: 'Search exercises' });
  expect(screen.queryByRole('button', { name: 'Clear search' })).not.toBeInTheDocument();
  fireEvent.change(input, { target: { value: 'bench' } });
  expect(sectionRows('All A–Z')).toEqual(['Bench PressChest · Barbell']);
  fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
  expect(input).toHaveValue('');
  expect(sectionRows('All A–Z')).toHaveLength(4);
});

test('selecting an exercise opens it in the logger for a new draft', () => {
  renderAt();
  fireEvent.click(within(screen.getByRole('region', { name: 'All A–Z' })).getByText('Squat'));
  expect(screen.getByText(/^logger:.+:Squat$/)).toBeInTheDocument();
});

test('empty search offers Clear search and Create, which opens the custom sheet prefilled', () => {
  renderAt();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Zercher Squat' } });
  expect(screen.getByText('No exercises match “Zercher Squat”')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Create “Zercher Squat”' }));
  const sheet = screen.getByRole('dialog');
  expect(within(sheet).getByLabelText(/exercise name/i)).toHaveValue('Zercher Squat');
  fireEvent.click(within(sheet).getByRole('button', { name: 'Cancel' }));

  // the Clear search action (not the inline ×)
  const clearButtons = screen.getAllByRole('button', { name: 'Clear search' });
  fireEvent.click(clearButtons[clearButtons.length - 1]);
  expect(screen.getByRole('searchbox')).toHaveValue('');
  expect(sectionRows('All A–Z')).toHaveLength(4);
});

test('when chips hide the matches, the empty state offers Clear filters instead of Create', () => {
  renderAt();
  fireEvent.click(within(screen.getByRole('group', { name: 'Muscle group filter' })).getByRole('button', { name: 'Chest' }));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'curl' } });
  expect(screen.getByText('No “curl” in the selected muscle groups')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Create “curl”' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(sectionRows('All A–Z')).toEqual(['Barbell CurlArms · Barbell · 2d']);
});

test('double-tapping Save creates the custom exercise once', async () => {
  let resolve;
  createCustomExercise.mockImplementation(() => new Promise((r) => { resolve = r; }));
  renderAt();
  fireEvent.click(screen.getByRole('button', { name: 'Custom exercise' }));
  fireEvent.change(screen.getByLabelText(/exercise name/i), { target: { value: 'Thing' } });
  fireEvent.click(screen.getByRole('radio', { name: 'Core' }));
  const save = screen.getByRole('button', { name: /^create$/i });
  fireEvent.click(save);
  fireEvent.click(save);
  resolve({ id: 50, name: 'Thing', muscle_group: 'core', is_custom: true });
  expect(await screen.findByText(/^logger:.+:Thing$/)).toBeInTheDocument();
  expect(createCustomExercise).toHaveBeenCalledTimes(1);
});

test('a custom bodyweight exercise is created with its body weight share', async () => {
  createCustomExercise.mockResolvedValue({ id: 98, name: 'Ring Row', muscle_group: 'back', is_custom: true, body_weight_share: 60 });
  renderAt('/workout/exercise-selector?draft=d1');
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Ring Row' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create “Ring Row”' }));
  fireEvent.click(screen.getByRole('radio', { name: 'Back' }));
  fireEvent.click(screen.getByRole('switch', { name: /uses body weight/i }));
  fireEvent.change(screen.getByRole('slider', { name: /body weight share/i }), { target: { value: '60' } });
  fireEvent.click(screen.getByRole('button', { name: /^create$/i }));

  expect(await screen.findByText('logger:d1:Ring Row')).toBeInTheDocument();
  expect(createCustomExercise).toHaveBeenCalledWith({ name: 'Ring Row', muscle_group: 'back', category: 'strength', body_weight_share: 60 });
});

test('saving a custom exercise shows a toast and opens it in the logger', async () => {
  createCustomExercise.mockResolvedValue({ id: 99, name: 'Zercher Squat', muscle_group: 'legs', is_custom: true });
  renderAt('/workout/exercise-selector?draft=d1');
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Zercher Squat' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create “Zercher Squat”' }));
  fireEvent.click(screen.getByRole('radio', { name: 'Legs' }));
  fireEvent.click(screen.getByRole('button', { name: /^create$/i }));

  expect(await screen.findByText('logger:d1:Zercher Squat')).toBeInTheDocument();
  expect(createCustomExercise).toHaveBeenCalledWith({ name: 'Zercher Squat', muscle_group: 'legs', category: 'strength', body_weight_share: null });
  expect(mockSetExercises).toHaveBeenCalled();
  expect(screen.getByText('“Zercher Squat” added')).toBeInTheDocument();
});

test('creating a custom Cardio exercise sends category cardio and opens it in the logger', async () => {
  createCustomExercise.mockResolvedValue({ id: 98, name: 'Assault Bike', muscle_group: 'legs', category: 'cardio', is_custom: true });
  renderAt('/workout/exercise-selector?draft=d1');
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Assault Bike' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create “Assault Bike”' }));
  const sheet = screen.getByRole('dialog');
  fireEvent.click(within(sheet).getByRole('radio', { name: 'Cardio' }));
  fireEvent.click(within(sheet).getByRole('button', { name: /^create$/i }));

  expect(await screen.findByText('logger:d1:Assault Bike')).toBeInTheDocument();
  expect(createCustomExercise).toHaveBeenCalledWith({ name: 'Assault Bike', muscle_group: 'legs', category: 'cardio', body_weight_share: null });
});

test('failed custom save stays on the selector with an error toast', async () => {
  createCustomExercise.mockRejectedValue(new Error('boom'));
  jest.spyOn(console, 'error').mockImplementation(() => {});
  renderAt();
  fireEvent.click(screen.getByRole('button', { name: 'Custom exercise' }));
  fireEvent.change(screen.getByLabelText(/exercise name/i), { target: { value: 'Thing' } });
  fireEvent.click(screen.getByRole('radio', { name: 'Core' }));
  fireEvent.click(screen.getByRole('button', { name: /^create$/i }));
  expect(await screen.findByText("Couldn't save the exercise. Please try again.")).toBeInTheDocument();
  // sheet stays open with the input kept, Save usable again
  expect(screen.getByLabelText(/exercise name/i)).toHaveValue('Thing');
  expect(screen.getByRole('button', { name: /^create$/i })).toBeEnabled();
  console.error.mockRestore();
});

test('editing a custom exercise prefills the sheet and saves via update', async () => {
  updateCustomExercise.mockResolvedValue({ id: 4, name: 'Cable Fly', muscle_group: 'chest', is_custom: true });
  renderAt();
  fireEvent.click(screen.getByRole('button', { name: 'Edit My Cable Fly' }));
  const sheet = screen.getByRole('dialog');
  expect(within(sheet).getByText('Edit custom exercise')).toBeInTheDocument();
  const nameInput = within(sheet).getByLabelText(/exercise name/i);
  expect(nameInput).toHaveValue('My Cable Fly');
  expect(within(sheet).getByRole('radio', { name: 'Chest' })).toHaveAttribute('aria-checked', 'true');
  fireEvent.change(nameInput, { target: { value: 'Cable Fly' } });
  fireEvent.click(within(sheet).getByRole('switch', { name: 'Uses a barbell' }));
  fireEvent.click(within(sheet).getByRole('button', { name: /^save$/i }));
  await waitFor(() => expect(updateCustomExercise).toHaveBeenCalledWith(
    4, { name: 'Cable Fly', muscle_group: 'chest', equipment: 'barbell' }));
  expect(await screen.findByText('Exercise updated')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Add exercise' })).toBeInTheDocument();
});

test('Templates tab lists templates and starts a workout from one', async () => {
  getTemplates.mockResolvedValue([
    { id: 7, name: 'Push Day', exercises: [{ id: 1, order: 0, target_sets: 3, exercise: mockExercises[1] }] },
  ]);
  renderAt();
  expect(screen.getByRole('tab', { name: 'Exercises' })).toHaveAttribute('aria-selected', 'true');
  fireEvent.click(screen.getByRole('tab', { name: 'Templates' }));
  expect(screen.getByRole('tab', { name: 'Templates' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();

  const start = await screen.findByRole('button', { name: 'Start Push Day' });
  expect(start).toHaveTextContent('Bench Press');
  fireEvent.click(start);
  const probe = screen.getByText(/^logger:/);
  const draftId = probe.textContent.split(':')[1];
  expect(getDraft(draftId)).toEqual(expect.objectContaining({ templateName: 'Push Day' }));
});

test('adding to an existing draft hides the Templates tab', () => {
  renderAt('/workout/exercise-selector?draft=d1');
  expect(screen.queryByRole('tab', { name: 'Templates' })).not.toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'All A–Z' })).toBeInTheDocument();
});

test('superset mode hides current members, is titled "Add to superset" and returns the pick as a partner', () => {
  renderAt('/workout/exercise-selector?draft=d1&superset=1&exclude=1,2');
  expect(screen.getByRole('heading', { name: 'Add to superset' })).toBeInTheDocument();
  const all = sectionRows('All A–Z').join('|');
  expect(all).not.toMatch(/Squat|Bench Press/);
  expect(all).toMatch(/Barbell Curl/);
  fireEvent.click(within(screen.getByRole('region', { name: 'All A–Z' })).getByText('Barbell Curl'));
  expect(screen.getByText('logger:d1:partner=Barbell Curl')).toBeInTheDocument();
});

describe('with a cardio exercise', () => {
  const running = { id: 5, name: 'Running', muscle_group: 'legs', category: 'cardio', equipment: null };
  beforeEach(() => { mockExerciseCtx.exercises = [...mockExercises, running]; });
  afterEach(() => { mockExerciseCtx.exercises = mockExercises; });
  const chips = () => within(screen.getByRole('group', { name: 'Muscle group filter' }))
    .getAllByRole('button').map((b) => b.textContent);

  test('Cardio is the last chip, filters to cardio only, and the row subtitle says Cardio', () => {
    renderAt();
    expect(chips()).toEqual(['All', 'Chest', 'Arms', 'Legs', 'Cardio']);
    fireEvent.click(screen.getByRole('button', { name: 'Cardio' }));
    expect(sectionRows('All A–Z')).toEqual(['RunningCardio']);
    fireEvent.click(screen.getByRole('button', { name: 'Cardio' }));
    fireEvent.click(screen.getByRole('button', { name: 'Legs' }));
    expect(sectionRows('All A–Z')).toEqual(['SquatLegs · Barbell · 1w']);
  });

  test('superset mode hides cardio exercises and the Cardio chip', () => {
    renderAt('/workout/exercise-selector?draft=d1&superset=1');
    expect(screen.queryByText('Running')).not.toBeInTheDocument();
    expect(chips()).not.toContain('Cardio');
  });
});

test('a failed load shows what failed and Retry, never "No exercises found"', () => {
  const loadExercises = jest.fn(() => Promise.resolve());
  const saved = { ...mockExerciseCtx };
  Object.assign(mockExerciseCtx, { exercises: [], error: { message: 'Network Error' }, loadExercises });
  try {
    renderAt();
    expect(screen.getByRole('heading', { name: "Couldn't load exercises" })).toBeInTheDocument();
    expect(screen.queryByText('No exercises found')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(loadExercises).toHaveBeenLastCalledWith({ force: true });
  } finally {
    Object.assign(mockExerciseCtx, saved, { error: undefined });
  }
});

test('the title follows the tab: "Start from a template" on Templates', async () => {
  renderAt();
  fireEvent.click(screen.getByRole('tab', { name: 'Templates' }));
  expect(screen.getByRole('heading', { name: 'Start from a template' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: 'Exercises' }));
  expect(screen.getByRole('heading', { name: 'Add exercise' })).toBeInTheDocument();
  await waitFor(() => expect(getTemplates).toHaveBeenCalled());
});

test('Recent and All A–Z rows each sit in one rounded group', () => {
  renderAt();
  for (const name of ['Recent', 'All A–Z']) {
    const section = screen.getByRole('region', { name });
    expect(within(section).getAllByRole('list')).toHaveLength(1);
    expect(within(section).getByRole('list')).toHaveClass('divide-y', 'rounded-xl');
  }
});
