import { act, render, renderHook, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import AreaPage from '../AreaPage';
import { NavigationProvider } from '../../../contexts/NavigationContext';
import { getArea, getMuscleBalance, saveSetGoal } from '../../../api';
import { useAreas } from '../../../hooks/useAreas';
import { START_WORKOUT_PATH } from '../../ui/BottomNav';
import { setKept } from '../../../utils/keptPages';
import { newDraft, saveDraft } from '../../../utils/workoutDrafts';

jest.mock('../../../api', () => ({ getArea: jest.fn(), getMuscleBalance: jest.fn(), saveSetGoal: jest.fn() }));
jest.mock('../../../utils/setGoals', () => ({ ...jest.requireActual('../../../utils/setGoals'), withLevel: (balance) => balance }));

const day = (i) => new Date(Date.UTC(2026, 8, 24 + i)).toISOString().slice(0, 10);
const weeks = Array.from({ length: 12 }, (_, i) => ({ starts_on: day(7 * i), ends_on: day(7 * i + 6), sets: i }));
const legs = {
  muscle_group: 'legs', strength: { main_lift: {}, lifts: [] }, weekly_sets: { level: 'normal', goal: 10, met: 2, weeks },
};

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

test('a failed load can be retried', async () => {
  getArea.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(legs);
  open();
  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load this area");
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByRole('heading', { name: 'No lifts yet' })).toBeInTheDocument();
});

test('an unknown area goes to Progress without asking the server', async () => {
  open('/areas/neck');
  expect(await screen.findByText('Progress page')).toBeInTheDocument();
  expect(getArea).not.toHaveBeenCalled();
});

test('shows the weekly sets against the Set Goal, and nothing of the usual or the sessions', async () => {
  // what the server still sends for older pages
  getArea.mockResolvedValue({
    ...legs, state: 'less', recent_sets: 1, usual_sets: 4, weeks: weeks.slice(4), sessions_total: 1, last_vs_previous: null,
    sessions: [{ workout_id: 40, workout_day: '2026-12-15', name: 'Legs Workout', area_volume: 5880 }],
  });
  open();
  expect(await screen.findByRole('heading', { name: 'Weekly sets' })).toBeInTheDocument();
  expect(screen.getAllByTestId('week-bar')).toHaveLength(12);
  expect(screen.getByText('Goal 10')).toBeInTheDocument();
  expect(screen.queryByText(/usual|Sets per week|sessions/i)).toBeNull();
  expect(screen.queryByRole('img', { name: /usual/i })).toBeNull();
});

test.each(['strength', 'weekly_sets'])('a kept answer without %s waits for the new one', async (field) => {
  const { [field]: _, ...older } = legs;
  setKept('area:legs', older);
  getArea.mockResolvedValue(legs);
  open();
  expect(screen.getByRole('status')).toHaveTextContent('Loading');
  expect(await screen.findByRole('heading', { name: 'Weekly sets' })).toBeInTheDocument();
});

test('the start button is there from the first moment, below the content, and opens the selector for the area', async () => {
  getArea.mockResolvedValue(legs);
  open();
  const button = screen.getByRole('button', { name: 'Start a legs workout' });
  expect(screen.getByRole('status')).toHaveTextContent('Loading');
  const title = await screen.findByRole('heading', { name: 'Weekly sets' });
  expect(screen.getByRole('button', { name: 'Start a legs workout' })).toBe(button);
  expect(title.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getByRole('main')).not.toContainElement(button);
  fireEvent.click(button);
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

test('a brand-new user: no lifts, no sets, and the start button', async () => {
  getArea.mockResolvedValue({ ...legs, weekly_sets: { ...legs.weekly_sets, met: 0, weeks: weeks.map((week) => ({ ...week, sets: 0 })) } });
  open();
  expect(await screen.findByRole('heading', { name: 'No lifts yet' })).toBeInTheDocument();
  expect(screen.getByText('No sets in the last 12 weeks')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Start a legs workout' })).toBeInTheDocument();
});

describe('opened while a new Set Goal for the area is being saved', () => {
  const balance = { groups: [{ muscle_group: 'legs', level: 'normal', goal: 10 }] };
  let answerSave;

  beforeEach(async () => {
    setKept('area:legs', legs); // with the old goal
    getMuscleBalance.mockResolvedValue(balance);
    saveSetGoal.mockReturnValue(new Promise((resolve, reject) => { answerSave = { resolve, reject }; }));
    const { result } = renderHook(() => useAreas());
    await waitFor(() => expect(result.current.data).toBeDefined());
    await act(async () => { result.current.saveLevel('legs', 'focus'); });
  });

  test('it loads until the save is answered, then shows the new goal', async () => {
    getArea.mockResolvedValue({ ...legs, weekly_sets: { ...legs.weekly_sets, goal: 15 } });
    open();
    expect(screen.getByRole('status')).toHaveTextContent('Loading');
    expect(screen.queryByText('Goal 10')).toBeNull();
    expect(getArea).not.toHaveBeenCalled(); // the server would still answer the old goal
    await act(async () => answerSave.resolve(balance));
    expect(await screen.findByText('Goal 15')).toBeInTheDocument();
    expect(getArea).toHaveBeenCalledTimes(1);
  });

  test('a failed save brings the stored goal', async () => {
    getArea.mockResolvedValue(legs);
    open();
    expect(screen.queryByText('Goal 10')).toBeNull();
    await act(async () => answerSave.reject(new Error('offline')));
    expect(await screen.findByText('Goal 10')).toBeInTheDocument();
  });

  test('another area does not wait', async () => {
    getArea.mockResolvedValue({ ...legs, muscle_group: 'chest' });
    open('/areas/chest');
    expect(await screen.findByText('Goal 10')).toBeInTheDocument();
  });
});

test('the start button text stops growing on a narrow screen, so it never fills it', () => {
  getArea.mockResolvedValue(legs);
  open();
  expect(screen.getByRole('button', { name: 'Start a legs workout' })).toHaveClass('text-[length:min(1rem,5.5vw)]', 'min-h-[48px]');
});
