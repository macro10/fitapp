// Cards moved onto the shared tappable surfaces (ui/link-card): each still opens where it did, and back returns.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import WorkoutListPage from '../WorkoutListPage';
import DraftWorkoutList from '../DraftWorkoutList';
import BestLiftsCard from '../analytics/cards/BestLiftsCard';
import OverallProgressTab from '../analytics/tabs/OverallProgressTab';
import RecapCard from '../recap/RecapCard';
import RecapWeek from '../recap/RecapWeek';
import CrewLink from '../crew/CrewLink';
import CrewWeek from '../crew/CrewWeek';
import { FeedDays } from '../friends/FeedItem';
import TemplatePicker from '../workoutLogger/TemplatePicker';
import { newDraft, saveDraft } from '../../utils/workoutDrafts';
import { clearKept } from '../../utils/keptPages';
import { NavigationProvider, useNav } from '../../contexts/NavigationContext';

// api calls answer from mockApi, anything else never answers
const mockApi = {};
jest.mock('../../api', () => new Proxy({}, {
  get: (_, name) => (name === '__esModule' ? true
    : (...args) => (mockApi[name] ? Promise.resolve(mockApi[name](...args)) : new Promise(() => {}))),
}));
jest.mock('../../hooks/use-toast', () => ({ useToast: () => ({ toast: jest.fn() }) }));
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: 'tok', username: 'noah', logout: jest.fn() }) }));
const day = '2026-12-08';
const mockWorkouts = {
  workouts: [{ id: 2, name: 'Arm Workout', date: `${day}T12:00:00Z`, workout_day: day, total_volume: 1900, exercise_count: 3, total_sets: 12 }],
  loading: false, error: null, loadWorkouts: () => Promise.resolve(), deleteWorkout: jest.fn(), wasDeleted: () => false,
};
jest.mock('../../contexts/WorkoutContext', () => ({ useWorkouts: () => mockWorkouts }));
jest.mock('../analytics/cards/HabitGoalCard', () => () => null);
jest.mock('../analytics/cards/NextStepCard', () => () => null);
jest.mock('../analytics/cards/StrengthGoalsCard', () => () => null);
jest.mock('../analytics/cards/ConsistencyCard', () => () => null);
jest.mock('../analytics/cards/MuscleBalanceCard', () => () => null);

function Elsewhere() {
  const { pathname } = useLocation();
  const nav = useNav();
  return <><p>at {pathname}</p><button type="button" onClick={() => nav.back()}>Back</button></>;
}

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const show = async (element, start = '/') => {
  render(
    <MemoryRouter initialEntries={[start]}><NavigationProvider seed={false}>
      <Routes>
        <Route path={start} element={element} />
        <Route path="*" element={<Elsewhere />} />
      </Routes>
    </NavigationProvider></MemoryRouter>
  );
  await settle();
};
const link = (href) => {
  const a = document.querySelector(`a[href="${href}"]`);
  if (!a) throw new Error(`no link to ${href}`);
  return a;
};
// tap lands on `to`; back returns to the start page (`stillThere` is on it again)
const tapAndBack = async (opener, to, stillThere) => {
  fireEvent.click(opener);
  await settle();
  expect(screen.getByText(`at ${to}`)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  await settle();
  expect(screen.queryByText(/^at \//)).toBeNull();
  expect(stillThere()).toBeInTheDocument();
};

beforeEach(() => {
  localStorage.clear();
  clearKept();
  for (const k of Object.keys(mockApi)) delete mockApi[k];
});

test('Home workout card opens the workout', async () => {
  await show(<WorkoutListPage />);
  await tapAndBack(screen.getByRole('link', { name: 'Arm Workout' }), '/workouts/2', () => screen.getByRole('link', { name: 'Arm Workout' }));
});

test('Home draft card resumes the draft', async () => {
  saveDraft({ ...newDraft('d1'), name: 'Leg Workout', exercises: [{ id: 'a', exercise: 1, sets: 1, reps_per_set: [10], weights_per_set: [100] }] });
  await show(<DraftWorkoutList />);
  await tapAndBack(screen.getByRole('link', { name: 'Resume Leg Workout' }), '/log/d1', () => screen.getByRole('link', { name: 'Resume Leg Workout' }));
});

test('a template row starts that template', async () => {
  const push = { id: 1, name: 'Push Day', exercises: [] };
  mockApi.getTemplates = () => [push];
  const onPick = jest.fn();
  await show(<TemplatePicker onPick={onPick} />);
  fireEvent.click(screen.getByRole('button', { name: 'Start Push Day' }));
  expect(onPick).toHaveBeenCalledWith(push);
});

test('a best lift row opens its exercise', async () => {
  mockApi.getBestLifts = () => ({
    lifts: [{ exercise_id: 1, exercise_name: 'Deadlift', set: { weight: 315, reps: 5, weight_unit: 'lb' }, workout_day: day, is_new: false }],
    bodyweight: [], cardio: [],
  });
  await show(<BestLiftsCard />);
  await tapAndBack(link('/exercises/1'), '/exercises/1', () => screen.getByText('Deadlift'));
});

test('"Earlier weeks" opens the recaps', async () => {
  await show(<OverallProgressTab />, '/analytics');
  await tapAndBack(link('/recap'), '/recap', () => screen.getByText('Earlier weeks'));
});

test('the Home recap card opens its week', async () => {
  const card = { starts_on: '2026-12-14', finished: false, trained_days: 3, lead: { kind: 'days', trained_days: 3 } };
  await show(<RecapCard card={card} onDismissed={() => {}} />);
  await tapAndBack(screen.getByRole('link', { name: 'Your week' }), '/recap/2026-12-14', () => screen.getByText('Your week'));
});

test('a recap record row opens its exercise', async () => {
  const none = { value: 0, usual: null };
  const record = { exercise_id: 4, exercise_name: 'Bench Press', kind: 'heaviest', value: 225, previous_best: 215, unit: 'lb', set: null, workout_id: 1, workout_day: day };
  const recap = {
    starts_on: '2026-12-07', ends_on: '2026-12-13', finished: true, lead: { kind: 'days', trained_days: 1 },
    workout_days: [day], trained_days: { value: 1, usual: null }, workouts: { value: 1, usual: null },
    sets: none, volume: none, cardio_seconds: none, records: [record], more_records: 0, goals_reached: [],
    habit_goal: null, streak: null, trained_groups: { main: [], secondary: [] },
  };
  await show(<RecapWeek recap={recap} unit="lb" gender="male" />, '/recap/2026-12-07');
  await tapAndBack(link('/exercises/4'), '/exercises/4', () => screen.getByText('Bench Press'));
});

test('a recap reached-goal (top lift) row opens its exercise', async () => {
  const none = { value: 0, usual: null };
  const goal = { id: 9, exercise_id: 5, exercise_name: 'Squat', kind: 'weight', target_weight: 315, target_reps: 1, target_value: 315, weight_unit: 'lb', unit: 'lb' };
  const recap = {
    starts_on: '2026-12-07', ends_on: '2026-12-13', finished: true, lead: { kind: 'days', trained_days: 1 },
    workout_days: [day], trained_days: { value: 1, usual: null }, workouts: { value: 1, usual: null },
    sets: none, volume: none, cardio_seconds: none, records: [], more_records: 0, goals_reached: [goal],
    habit_goal: null, streak: null, trained_groups: { main: [], secondary: [] },
  };
  await show(<RecapWeek recap={recap} unit="lb" gender="male" />, '/recap/2026-12-07');
  await tapAndBack(link('/exercises/5'), '/exercises/5', () => screen.getByText('Squat'));
});

test('the crew link and the crew week open the crew page', async () => {
  mockApi.getCrew = () => ({ crew: null, invitations: [], suggest_start: false });
  await show(<CrewLink />, '/friends');
  await tapAndBack(screen.getByRole('link', { name: 'Start a crew' }), '/friends/crew', () => screen.getByText('Start a crew'));
});

test('the crew week card opens the crew page', async () => {
  const crew = { id: 5, name: 'Iron Crew', members: [], invited: [], week: null, challenge: null };
  await show(<CrewWeek crew={crew} today="2026-12-22" challengeActions={{}} />, '/friends');
  await tapAndBack(screen.getByRole('link', { name: 'Iron Crew' }), '/friends/crew', () => screen.getByText('Iron Crew'));
});

test('a Feed item opens the workout', async () => {
  const item = {
    workout_id: 7, user: { id: 2, username: 'noah' }, date: `${day}T15:00:00Z`, workout_day: day, name: 'Chest Workout',
    exercise_count: 4, total_sets: 12, total_volume: 10000, cardio_duration_sec: 0, kudos_count: 0, kudoed_by_me: false, is_own: false,
  };
  await show(<FeedDays items={[item]} moments={[]} more={false} />, '/friends');
  await tapAndBack(link('/friends/workouts/7'), '/friends/workouts/7', () => screen.getByText('Chest Workout'));
});
