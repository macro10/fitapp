import api from '../apiClient';
import { createWorkoutWithExercises } from '../api';

jest.mock('../apiClient', () => ({ post: jest.fn(), delete: jest.fn(), get: jest.fn(), patch: jest.fn() }));

const ex = (exercise) => ({ exercise, sets: 1, reps_per_set: [5], weights_per_set: [100] });

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  api.post.mockReset();
  api.delete.mockReset();
});
afterEach(() => jest.restoreAllMocks());

test('creates the workout then its performed exercises', async () => {
  api.post.mockImplementation((url, body) =>
    Promise.resolve({ data: url.includes('/api/workouts/') ? { id: 7, ...body } : { id: body.exercise_id * 10 } })
  );
  const w = await createWorkoutWithExercises('2026-12-05', [ex(1), ex(2)], 'Push', 1000);
  expect(w.id).toBe(7);
  expect(w.performed_exercises).toEqual([{ id: 10 }, { id: 20 }]);
  expect(api.delete).not.toHaveBeenCalled();
});

test('a failed performed exercise deletes the half-saved workout and rethrows', async () => {
  const boom = new Error('500');
  api.post.mockImplementation((url, body) => {
    if (url.includes('/api/workouts/')) return Promise.resolve({ data: { id: 7 } });
    return body.exercise_id === 2 ? Promise.reject(boom) : Promise.resolve({ data: { id: 10 } });
  });
  api.delete.mockResolvedValue({ data: null });
  await expect(createWorkoutWithExercises('2026-12-05', [ex(1), ex(2)], 'Push', 1000)).rejects.toBe(boom);
  expect(api.delete).toHaveBeenCalledWith(expect.stringMatching(/\/api\/workouts\/7\/$/));
});

test('cleanup failure still surfaces the original error', async () => {
  const boom = new Error('500');
  api.post.mockImplementation((url) =>
    url.includes('/api/workouts/') ? Promise.resolve({ data: { id: 7 } }) : Promise.reject(boom)
  );
  api.delete.mockRejectedValue(new Error('offline'));
  await expect(createWorkoutWithExercises('2026-12-05', [ex(1)], 'Push', 1000)).rejects.toBe(boom);
});
