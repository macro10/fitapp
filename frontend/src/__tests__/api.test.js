import api from '../apiClient';
import { createWorkoutWithExercises } from '../api';

jest.mock('../apiClient', () => ({ post: jest.fn(), delete: jest.fn(), get: jest.fn(), patch: jest.fn() }));

const ex = (exercise, extra = {}) => ({ exercise, sets: 1, reps_per_set: [5], weights_per_set: [100], ...extra });

beforeEach(() => {
  api.post.mockReset();
  api.delete.mockReset();
});

test('creates the workout with its performed exercises in one request', async () => {
  api.post.mockImplementation((url, body) => Promise.resolve({ data: { id: 7, ...body } }));
  const w = await createWorkoutWithExercises('2026-12-05', [ex(1), ex(2, { superset_group: 3 })], 'Push', 1000);
  expect(api.post).toHaveBeenCalledTimes(1);
  const [url, body] = api.post.mock.calls[0];
  expect(url).toMatch(/\/api\/workouts\/$/);
  expect(body).toEqual({
    date: '2026-12-05',
    name: 'Push',
    total_volume: 1000,
    performed_exercises: [
      { exercise_id: 1, sets: 1, reps_per_set: [5], weights_per_set: [100], superset_group: null },
      { exercise_id: 2, sets: 1, reps_per_set: [5], weights_per_set: [100], superset_group: 3 },
    ],
  });
  expect(w.id).toBe(7);
});

test('a failed save rethrows and leaves nothing to clean up', async () => {
  const boom = new Error('500');
  api.post.mockRejectedValue(boom);
  await expect(createWorkoutWithExercises('2026-12-05', [ex(1)], 'Push', 1000)).rejects.toBe(boom);
  expect(api.delete).not.toHaveBeenCalled();
});
