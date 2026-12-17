import { act, render, screen } from '@testing-library/react';
import { WorkoutProvider, useWorkouts } from '../WorkoutContext';
import { getWorkoutSummaries } from '../../api';
import { clearKept } from '../../utils/keptPages';

jest.mock('../../api', () => ({ getWorkoutSummaries: jest.fn(), deleteWorkout: jest.fn(), getWorkoutDetail: jest.fn(() => new Promise(() => {})) }));
let mockUser;
jest.mock('../AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }));

const List = () => <ul>{useWorkouts().workouts.map((w) => <li key={w.id}>{w.name}</li>)}</ul>;
const app = () => <WorkoutProvider><List /></WorkoutProvider>;

test("a list that arrives after logout never reaches the next user", async () => {
  localStorage.clear();
  let arrive;
  getWorkoutSummaries.mockReturnValueOnce(new Promise((resolve) => { arrive = resolve; }));
  mockUser = 'first';
  const { rerender } = render(app());
  mockUser = null;
  clearKept(); // as AuthContext does
  rerender(app());
  await act(async () => { arrive([{ id: 1, name: 'Leg day', date: '2026-12-10' }]); });
  getWorkoutSummaries.mockResolvedValue([]);
  mockUser = 'second';
  clearKept();
  rerender(app());
  await act(async () => {});
  expect(screen.queryByText('Leg day')).not.toBeInTheDocument();
  expect(JSON.stringify(localStorage)).not.toContain('Leg day');
});
