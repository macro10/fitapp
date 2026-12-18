import { act, render, screen } from '@testing-library/react';
import { WorkoutProvider, useWorkouts } from '../WorkoutContext';
import { getWorkoutDetail, getWorkoutSummaries, updateWorkout } from '../../api';
import { clearKept, getKept, setKept } from '../../utils/keptPages';
import { FEED_KEY, friendWorkoutKey } from '../../utils/keptFriends';
import { workoutKey } from '../../utils/keptWorkouts';

jest.mock('../../api', () => ({
  getWorkoutSummaries: jest.fn(), deleteWorkout: jest.fn(), getWorkoutDetail: jest.fn(), updateWorkout: jest.fn(),
}));
let mockUser;
jest.mock('../AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }));

let ctx;
const List = () => {
  ctx = useWorkouts();
  return <ul>{ctx.workouts.map((w) => <li key={w.id}>{w.name}</li>)}</ul>;
};
const app = () => <WorkoutProvider><List /></WorkoutProvider>;
const summary = { id: 1, name: 'Leg day', date: '2026-12-10' };
const full = { ...summary, version: 'v1', performed_exercises: [{ id: 5 }] };
const renamed = { ...full, name: 'Squats', version: 'v2' };
const later = () => {
  let arrive;
  return [new Promise((resolve) => { arrive = resolve; }), (value) => act(async () => arrive(value))];
};

beforeEach(async () => {
  localStorage.clear();
  clearKept();
  mockUser = { token: 'a' };
  getWorkoutSummaries.mockResolvedValue([summary]);
  getWorkoutDetail.mockResolvedValue(full);
  updateWorkout.mockResolvedValue(renamed);
});

const open = async () => {
  const view = render(app());
  await screen.findByText('Leg day');
  await act(async () => {});
  return view;
};

test('the new name is in the list, its cache and every kept page at once', async () => {
  await open();
  setKept(workoutKey(1), full);
  setKept(friendWorkoutKey(1), { workout_id: 1, name: 'Leg day', kudos: [] });
  setKept(FEED_KEY, { items: [{ workout_id: 1, name: 'Leg day' }, { workout_id: 2, name: 'Other' }] });
  setKept('muscle-group:legs', { last_trained: { workout_id: 1, workout_name: 'Leg day' } });

  await act(() => ctx.renameWorkout(1, 'Squats'));

  expect(updateWorkout).toHaveBeenCalledWith(1, { name: 'Squats' });
  expect(ctx.workouts[0]).toEqual(renamed);
  expect(JSON.stringify(localStorage)).toContain('Squats');
  expect(getKept(workoutKey(1))).toEqual(renamed);
  expect(getKept(friendWorkoutKey(1))).toEqual({ workout_id: 1, name: 'Squats', kudos: [] });
  expect(getKept(FEED_KEY).items.map((i) => i.name)).toEqual(['Squats', 'Other']);
  expect(getKept('muscle-group:legs')).toBeUndefined();
});

test('a list asked for before the rename does not bring the old name back', async () => {
  await open();
  const [answer, arrive] = later();
  getWorkoutSummaries.mockReturnValueOnce(answer);
  let refresh;
  act(() => { refresh = ctx.refresh(); });
  await act(() => ctx.renameWorkout(1, 'Squats'));
  await arrive([summary]);
  await refresh;
  expect(ctx.workouts[0]).toEqual(renamed);

  getWorkoutSummaries.mockResolvedValueOnce([{ ...summary, name: 'Named elsewhere' }]);
  await act(() => ctx.refresh());
  expect(ctx.workouts[0].name).toBe('Named elsewhere');
});

test('details asked for before the rename do not bring the old name back', async () => {
  const [answer, arrive] = later();
  getWorkoutDetail.mockReturnValue(answer);
  await open();
  await act(() => ctx.renameWorkout(1, 'Squats'));
  await arrive(full);
  expect(ctx.workouts[0]).toEqual(renamed);
});

test('a refresh keeps the version with the rows it belongs to', async () => {
  await open();
  await act(() => ctx.refresh());
  expect(ctx.workouts[0]).toEqual(full);
});

test('a failed rename changes nothing', async () => {
  await open();
  updateWorkout.mockRejectedValue(new Error('offline'));
  await act(() => expect(ctx.renameWorkout(1, 'Squats')).rejects.toThrow('offline'));
  expect(ctx.workouts[0]).toEqual(full);
});

test('an answer after logout reaches nobody', async () => {
  const { rerender } = await open();
  const [answer, arrive] = later();
  updateWorkout.mockReturnValue(answer);
  let done;
  act(() => { done = ctx.renameWorkout(1, 'Squats'); });
  mockUser = null;
  clearKept();
  rerender(app());
  await arrive(renamed);
  await done;
  expect(ctx.workouts).toEqual([]);
  expect(JSON.stringify(localStorage)).not.toContain('Squats');
});
