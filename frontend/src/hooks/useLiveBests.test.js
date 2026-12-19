import { renderHook, waitFor, act } from '@testing-library/react';
import useLiveBests from './useLiveBests';
import * as api from '../api';

jest.mock('../api');

const bench = { id: 1, category: 'strength', body_weight_share: null };
const fly = { id: 2, category: 'strength', body_weight_share: null };
const noRecords = { prs: [], best_e1rm: null, series: [] };

beforeEach(() => {
  jest.resetAllMocks();
  api.getExerciseHistory.mockResolvedValue([]);
});

test('an exercise in flight when the list changes still loads, fetched once', async () => {
  let resolveBench;
  api.getExerciseRecords.mockImplementation((id) => (id === 1
    ? new Promise((resolve) => { resolveBench = resolve; })
    : Promise.resolve(noRecords)));
  const { result, rerender } = renderHook(({ ex }) => useLiveBests(ex), { initialProps: { ex: [bench] } });
  await act(async () => {});
  rerender({ ex: [bench, fly] });
  await act(async () => { resolveBench(noRecords); });
  await waitFor(() => expect(result.current[2]).toBeTruthy());
  expect(result.current[1]).toBeTruthy();
  expect(api.getExerciseRecords.mock.calls.filter(([id]) => id === 1)).toHaveLength(1);
});

test('a failure in flight when the list changes is retried on the next change', async () => {
  let rejectBench;
  api.getExerciseRecords.mockImplementationOnce(() => new Promise((_, reject) => { rejectBench = reject; }));
  const { result, rerender } = renderHook(({ ex }) => useLiveBests(ex), { initialProps: { ex: [bench] } });
  await act(async () => {});
  api.getExerciseRecords.mockResolvedValue(noRecords);
  rerender({ ex: [bench, fly] });
  await act(async () => { rejectBench(new Error('offline')); });
  expect(result.current[1]).toBeUndefined();
  rerender({ ex: [bench] });
  await waitFor(() => expect(result.current[1]).toBeTruthy());
});

test('no state update after unmount', async () => {
  let resolveBench;
  api.getExerciseRecords.mockImplementation(() => new Promise((resolve) => { resolveBench = resolve; }));
  const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
  const { result, unmount } = renderHook(() => useLiveBests([bench]));
  await act(async () => {});
  unmount();
  await act(async () => { resolveBench(noRecords); });
  expect(result.current[1]).toBeNull();
  expect(spy).not.toHaveBeenCalled();
  spy.mockRestore();
});

test('disabled fetches nothing and gives no bests', () => {
  const { result } = renderHook(() => useLiveBests([bench], false));
  expect(result.current).toEqual({});
  expect(api.getExerciseRecords).not.toHaveBeenCalled();
});
