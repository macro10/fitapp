// Logging a Bodyweight Exercise (body_weight_share set): added-weight wheel, "Using … (date)" line.
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import WorkoutLoggerPage from '../WorkoutLoggerPage';
import { Toaster } from '../../ui/toaster';
import { toast } from '../../../hooks/use-toast';
import { newDraft, saveDraft, getDraft } from '../../../utils/workoutDrafts';
import { getBodyWeightEntries, getExerciseHistory, saveBodyWeightEntry } from '../../../api';
import { daysBefore, toDateKey } from '../../../utils/bodyWeight';
import { formatShortDate } from '../../../utils/formatDate';

import { renderLogger } from '../../../testUtils/loggerRoutes';
import { NavigationProvider } from '../../../contexts/NavigationContext';
jest.mock('../../../api', () => ({
  createWorkoutWithExercises: jest.fn(),
  getExerciseHistory: jest.fn(),
  getBodyWeightEntries: jest.fn(),
  saveBodyWeightEntry: jest.fn(),
}));

const mockExercises = [
  { id: 1, name: 'Bench Press', muscle_group: 'chest' },
  { id: 5, name: 'Pullups', muscle_group: 'back', category: 'strength', body_weight_share: 100 },
];
const mockExerciseCtx = {
  exercises: mockExercises,
  exerciseMap: Object.fromEntries(mockExercises.map((e) => [e.id, e])),
  loading: false,
  loadExercises: () => Promise.resolve(),
};
const mockWorkoutCtx = { workouts: [], upsertWorkout: jest.fn() };
const mockAuthCtx = { user: { id: 1 } };
let mockUnit = 'lb';
jest.mock('../../../contexts/ExerciseContext', () => ({ useExercises: () => mockExerciseCtx }));
jest.mock('../../../contexts/WorkoutContext', () => ({ useWorkouts: () => mockWorkoutCtx }));
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => mockAuthCtx }));
jest.mock('../../../contexts/PreferencesContext', () => ({
  useWeightUnit: () => mockUnit,
  usePreferences: () => ({ weightUnit: mockUnit, setWeightUnit: async () => true }),
}));

// The exercise screen of the draft's current exercise, as the app has it (ticket 06: a URL step under the workout).
const renderAt = (path) => {
  const key = getDraft(path.split('/').pop())?.current?.exercise?.id;
  return renderLogger(key ? `${path}/exercise/${key}` : path, {
    routes: <Route path="/body-weight" element={<div>body weight screen</div>} />,
  });
};

const today = toDateKey(); // entries match the Workout Day (local date)
const yesterday = daysBefore(today, 2); // never the local "Today" (local and UTC dates differ by ≤ 1)
const tomorrow = daysBefore(today, -1);
const seedCurrent = (exercise, sets = [], weightUnit = mockUnit) =>
  saveDraft({ ...newDraft('bw'), current: { step: 1, exercise, sets, weightUnit } });
const loggedSets = () => screen.queryAllByTestId('logged-set').map((r) => r.textContent);
const pullups = mockExercises[1];

beforeEach(() => {
  act(() => { toast({ title: '' }).dismiss(); });
  localStorage.clear();
  mockUnit = 'lb';
  getExerciseHistory.mockResolvedValue([]);
  getBodyWeightEntries.mockReset();
  getBodyWeightEntries.mockResolvedValue([
    { id: 2, date: tomorrow, weight: 200, weight_unit: 'lb' }, // future: not counted
    { id: 1, date: yesterday, weight: 195, weight_unit: 'lb' },
  ]);
});

test('wheel is "Added weight", starts at 0 and shows the body weight used (on/before today)', async () => {
  seedCurrent(pullups);
  renderAt('/log/bw');
  expect(screen.getByText('Added weight (lb)')).toBeInTheDocument();
  expect(screen.getByTestId('weight-value')).toHaveTextContent(/^0$/);
  const using = await screen.findByTestId('body-weight-used');
  expect(using).toHaveTextContent(`Using 195 lb (${formatShortDate(yesterday)})`);
});

test('logged sets and the delete Undo read "BW" / "BW + added"', async () => {
  seedCurrent(pullups, [{ id: 's1', reps: 10, weight: 0 }, { id: 's2', reps: 6, weight: 25 }]);
  renderAt('/log/bw');
  await screen.findByTestId('body-weight-used');
  expect(loggedSets()).toEqual(['10 × BW', '6 × BW + 25 lb']);
  fireEvent.click(screen.getByRole('button', { name: 'Delete set 2' }));
  expect(await screen.findByText('6 × BW + 25 lb')).toBeInTheDocument();
});

test('the line converts the entry into the preference', async () => {
  mockUnit = 'kg';
  getBodyWeightEntries.mockResolvedValue([{ id: 1, date: yesterday, weight: 88.5, weight_unit: 'kg' }]);
  seedCurrent(pullups, [], 'kg');
  renderAt('/log/bw');
  expect(screen.getByText('Added weight (kg)')).toBeInTheDocument();
  expect(await screen.findByTestId('body-weight-used')).toHaveTextContent(`Using 88.5 kg (${formatShortDate(yesterday)})`);
});

test('tapping the line opens the body weight screen and keeps the draft', async () => {
  seedCurrent(pullups, [{ id: 's1', reps: 10, weight: 0 }]);
  renderAt('/log/bw');
  fireEvent.click(await screen.findByTestId('body-weight-used'));
  expect(screen.getByText('body weight screen')).toBeInTheDocument();
  expect(getDraft('bw').current.sets).toHaveLength(1);
});

test('an entry dated today reads "(Today)"', async () => {
  getBodyWeightEntries.mockResolvedValue([{ id: 1, date: toDateKey(), weight: 190, weight_unit: 'lb' }]);
  seedCurrent(pullups);
  renderAt('/log/bw');
  expect(await screen.findByTestId('body-weight-used')).toHaveTextContent('Using 190 lb (Today)');
});

test('no entry on/before today: no line', async () => {
  getBodyWeightEntries.mockResolvedValue([{ id: 2, date: tomorrow, weight: 200, weight_unit: 'lb' }]);
  seedCurrent(pullups);
  renderAt('/log/bw');
  await act(async () => {});
  expect(getBodyWeightEntries).toHaveBeenCalled();
  expect(screen.queryByTestId('body-weight-used')).toBeNull();
});

test('a legacy last session (no Body Weight Used) does not prefill the added weight', async () => {
  getExerciseHistory.mockResolvedValue([
    { id: 9, date: yesterday, workout_day: yesterday, sets: 1, reps_per_set: [8], weights_per_set: [195], weight_unit: 'lb', body_weight_used: null },
  ]);
  seedCurrent(pullups);
  renderAt('/log/bw');
  await screen.findByTestId('body-weight-used');
  expect(screen.getByTestId('weight-value')).toHaveTextContent(/^0$/);
});

test('a last session with a Body Weight Used prefills its added weight', async () => {
  getExerciseHistory.mockResolvedValue([
    { id: 9, date: yesterday, workout_day: yesterday, sets: 1, reps_per_set: [8], weights_per_set: [20], weight_unit: 'lb', body_weight_used: 195, body_weight_used_unit: 'lb' },
  ]);
  seedCurrent(pullups);
  renderAt('/log/bw');
  await screen.findByTestId('body-weight-used');
  await waitFor(() => expect(screen.getByTestId('weight-value')).toHaveTextContent(/^20$/));
});

test('a regular exercise is unchanged: Weight label, no body weight fetch', async () => {
  seedCurrent(mockExercises[0]);
  renderAt('/log/bw');
  expect(screen.getByText('Weight (lb)')).toBeInTheDocument();
  await act(async () => {});
  expect(getBodyWeightEntries).not.toHaveBeenCalled();
  expect(screen.queryByTestId('body-weight-used')).toBeNull();
});

test('workout screen: a done bodyweight row reads "BW" and its volume counts body weight', async () => {
  saveDraft({
    ...newDraft('bw'),
    exercises: [{ id: 'd1', exercise: 5, sets: 2, reps_per_set: [10, 10], weights_per_set: [0, 25], weight_unit: 'lb' }],
  });
  renderAt('/log/bw');
  const row = await screen.findByTestId('workout-exercise');
  await waitFor(() => expect(row).toHaveTextContent('2 × BW + 0–25'));
  expect(row).toHaveTextContent('4.2k lb'); // 10×195 + 10×220 = 4150
});

describe('weigh-in prompt', () => {
  beforeEach(() => sessionStorage.clear());

  test('with an entry on/before today there is no card', async () => {
    seedCurrent(pullups);
    renderAt('/log/bw');
    await screen.findByTestId('body-weight-used');
    expect(screen.queryByTestId('weigh-in-card')).toBeNull();
  });

  test('never for a non-bodyweight exercise', async () => {
    getBodyWeightEntries.mockResolvedValue([]);
    seedCurrent(mockExercises[0]);
    renderAt('/log/bw');
    await act(async () => {});
    expect(screen.queryByTestId('weigh-in-card')).toBeNull();
  });

  test('not shown when the entries fail to load', async () => {
    getBodyWeightEntries.mockRejectedValue(new Error('down'));
    seedCurrent(pullups);
    renderAt('/log/bw');
    await act(async () => {});
    expect(getBodyWeightEntries).toHaveBeenCalled();
    expect(screen.queryByTestId('weigh-in-card')).toBeNull();
  });

  test('the weigh-in card takes the place kept for the "Last time" card, even while the history loads', async () => {
    getBodyWeightEntries.mockResolvedValue([]);
    getExerciseHistory.mockReturnValue(new Promise(() => {}));
    seedCurrent(pullups);
    renderAt('/log/bw');
    await screen.findByTestId('weigh-in-card');
    expect(screen.queryByTestId('last-time-slot')).toBeNull();
  });

  test('no entry on/before today: card with wheels at the wheel start, Today, preference unit', async () => {
    getBodyWeightEntries.mockResolvedValue([]);
    mockUnit = 'kg';
    seedCurrent(pullups, [], 'kg');
    renderAt('/log/bw');
    const card = await screen.findByTestId('weigh-in-card');
    expect(card).toHaveTextContent('Today');
    expect(screen.getByTestId('weigh-in-readout')).toHaveTextContent('70.0');
    expect(card).toHaveTextContent('kg');
    expect(screen.getByTestId('bw-wheels')).toBeInTheDocument();
    expect(screen.queryByTestId('body-weight-used')).toBeNull();
  });

  test('Save posts the entry and swaps the card for the "Using" line', async () => {
    getBodyWeightEntries.mockResolvedValue([{ id: 2, date: tomorrow, weight: 182.5, weight_unit: 'lb' }]);
    saveBodyWeightEntry.mockImplementation(async (e) => ({ id: 7, ...e }));
    seedCurrent(pullups);
    renderAt('/log/bw');
    await screen.findByTestId('weigh-in-card');
    expect(screen.getByTestId('weigh-in-readout')).toHaveTextContent('182.5'); // prefilled from the latest entry
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(saveBodyWeightEntry).toHaveBeenCalledWith({ date: toDateKey(), weight: 182.5, weight_unit: 'lb' });
    const using = await screen.findByTestId('body-weight-used');
    expect(using).toHaveTextContent(/^Using 182\.5 lb \(/);
    expect(screen.queryByTestId('weigh-in-card')).toBeNull();
  });

  test('a failed save keeps the card and says so', async () => {
    getBodyWeightEntries.mockResolvedValue([]);
    saveBodyWeightEntry.mockRejectedValue(new Error('nope'));
    seedCurrent(pullups);
    renderAt('/log/bw');
    await screen.findByTestId('weigh-in-card');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText("Couldn't save body weight")).toBeInTheDocument();
    expect(screen.getByTestId('weigh-in-card')).toBeInTheDocument();
    expect(screen.queryByTestId('body-weight-used')).toBeNull();
  });

  test('Skip hides the card; sets log without body weight', async () => {
    getBodyWeightEntries.mockResolvedValue([]);
    seedCurrent(pullups);
    renderAt('/log/bw');
    await screen.findByTestId('weigh-in-card');
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(screen.queryByTestId('weigh-in-card')).toBeNull();
    expect(saveBodyWeightEntry).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Log set 1' }));
    expect(loggedSets()).toEqual(['10 × 0 lb']);
  });

  test('Skip lasts for this workout across a remount', async () => {
    getBodyWeightEntries.mockResolvedValue([]);
    seedCurrent(pullups);
    const { unmount } = renderAt('/log/bw');
    fireEvent.click((await screen.findByTestId('weigh-in-card')).querySelector('button'));
    unmount();
    renderAt('/log/bw');
    await act(async () => {});
    expect(screen.queryByTestId('weigh-in-card')).toBeNull();
  });

  test('a prefill outside the wheel range is clamped', async () => {
    getBodyWeightEntries.mockResolvedValue([{ id: 2, date: tomorrow, weight: 650, weight_unit: 'lb' }]);
    seedCurrent(pullups);
    renderAt('/log/bw');
    await screen.findByTestId('weigh-in-card');
    expect(screen.getByTestId('weigh-in-readout')).toHaveTextContent('600.9') // the wheels' top;
  });

  test('an entry dated the local today never re-prompts', async () => {
    getBodyWeightEntries.mockResolvedValue([{ id: 3, date: today, weight: 180, weight_unit: 'lb' }]);
    seedCurrent(pullups);
    renderAt('/log/bw');
    await act(async () => {});
    expect(screen.queryByTestId('weigh-in-card')).toBeNull();
  });
});
