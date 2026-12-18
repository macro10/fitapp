import { act, render, screen } from '@testing-library/react';
import { WorkoutProvider, useWorkouts } from '../WorkoutContext';
import { getWorkoutSummaries } from '../../api';
import { clearKept } from '../../utils/keptPages';

jest.mock('../../api', () => ({ getWorkoutSummaries: jest.fn(), deleteWorkout: jest.fn(), getWorkoutDetail: jest.fn(() => new Promise(() => {})) }));
let mockUser = 'demo';
jest.mock('../AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }));

const Probe = () => {
  const { workouts, error, loadWorkouts } = useWorkouts();
  return (
    <div>
      <p data-testid="error">{error || ''}</p>
      <p data-testid="count">{workouts.length}</p>
      <button onClick={() => loadWorkouts({ force: true }).catch(() => {})}>retry</button>
    </div>
  );
};

beforeEach(() => { localStorage.clear(); getWorkoutSummaries.mockReset(); mockUser = 'demo'; });

test('a failed load reports what failed instead of looking like no workouts', async () => {
  getWorkoutSummaries.mockRejectedValue({ response: { status: 500 } });
  render(<WorkoutProvider><Probe /></WorkoutProvider>);
  await act(async () => {});
  expect(screen.getByTestId('error')).toHaveTextContent(/server/i);
  expect(screen.getByTestId('count')).toHaveTextContent('0');
});

test('no connection says so; a later success clears the error', async () => {
  getWorkoutSummaries.mockRejectedValue(new Error('Network Error'));
  render(<WorkoutProvider><Probe /></WorkoutProvider>);
  await act(async () => {});
  expect(screen.getByTestId('error')).toHaveTextContent(/connection/i);
  getWorkoutSummaries.mockResolvedValue([]);
  await act(async () => { screen.getByText('retry').click(); });
  expect(screen.getByTestId('error')).toHaveTextContent('');
});

test("a load failing after logout never shows its error to the next user", async () => {
  let fail;
  getWorkoutSummaries.mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
  mockUser = 'first';
  const app = () => <WorkoutProvider><Probe /></WorkoutProvider>;
  const { rerender } = render(app());
  await act(async () => {});
  mockUser = null;
  clearKept(); // as AuthContext does
  rerender(app());
  getWorkoutSummaries.mockReturnValue(new Promise(() => {})); // next user's load still on its way
  mockUser = 'second';
  clearKept();
  rerender(app());
  await act(async () => { fail({ response: { status: 500 } }); });
  expect(screen.getByTestId('error')).toHaveTextContent('');
});

test('a failed check behind a fresh kept list says so and keeps the list', async () => {
  localStorage.setItem('WORKOUTS_CACHE_v4_anon', JSON.stringify({ ts: Date.now(),
    data: [{ id: 1, name: 'Leg Workout', date: '2026-12-01T12:00:00Z', total_volume: 100, performed_exercises: [] }] }));
  getWorkoutSummaries.mockRejectedValue({ response: { status: 500 } });
  const Loader = () => { const { loadWorkouts } = useWorkouts(); return <button onClick={() => loadWorkouts().catch(() => {})}>load</button>; };
  render(<WorkoutProvider><Probe /><Loader /></WorkoutProvider>);
  await act(async () => {}); // the provider's own first load
  expect(screen.getByTestId('count')).toHaveTextContent('1');
  expect(screen.getByTestId('error')).toHaveTextContent(/server/i);
  const calls = getWorkoutSummaries.mock.calls.length;
  await act(async () => { screen.getByText('load').click(); }); // a later visit: no second check
  expect(getWorkoutSummaries.mock.calls.length).toBe(calls);
});
