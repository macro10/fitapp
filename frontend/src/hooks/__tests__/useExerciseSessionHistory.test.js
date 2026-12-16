import { renderHook, waitFor } from '@testing-library/react';
import useExerciseSessionHistory, { formatLastSession } from '../useExerciseSessionHistory';
import { getExerciseHistory } from '../../api';

jest.mock('../../api', () => ({ getExerciseHistory: jest.fn() }));

const NOW = new Date(2026, 11, 5); // Dec 5, 2026

describe('formatLastSession', () => {
  it('joins reps with / and shows the weight and short date', () => {
    const session = { date: '2026-11-28', workout_day: '2026-11-28', reps_per_set: [10, 8, 8], weights_per_set: [135, 135, 135] };
    expect(formatLastSession(session, NOW)).toBe('Last: 10/8/8 @ 135 · Nov 28');
  });

  it('shows mixed weights as a range and keeps decimals', () => {
    const session = { date: '2026-11-28', workout_day: '2026-11-28', reps_per_set: [10, 8], weights_per_set: [135, 137.5] };
    expect(formatLastSession(session, NOW)).toBe('Last: 10/8 @ 135–137.5 · Nov 28');
  });

  it('ignores non-numeric values', () => {
    const session = { date: '2026-11-28', workout_day: '2026-11-28', reps_per_set: [10, null, 8], weights_per_set: ['135', 'abc'] };
    expect(formatLastSession(session, NOW)).toBe('Last: 10/8 @ 135 · Nov 28');
  });

  it('adds the year for sessions from another year', () => {
    const session = { date: '2025-11-28', workout_day: '2025-11-28', reps_per_set: [5], weights_per_set: [225] };
    expect(formatLastSession(session, NOW)).toBe('Last: 5 @ 225 · Nov 28, 2025');
  });

  it('omits the weight when none was recorded', () => {
    const session = { date: '2026-11-28', workout_day: '2026-11-28', reps_per_set: [12, 12], weights_per_set: null };
    expect(formatLastSession(session, NOW)).toBe('Last: 12/12 · Nov 28');
  });

  it('returns null when there is no session', () => {
    expect(formatLastSession(undefined, NOW)).toBeNull();
    expect(formatLastSession({ reps_per_set: [] }, NOW)).toBeNull();
  });
});

describe('useExerciseSessionHistory', () => {
  beforeEach(() => getExerciseHistory.mockReset());

  it('fetches history and exposes the newest session as the line', async () => {
    const year = new Date().getFullYear();
    getExerciseHistory.mockResolvedValue([
      { date: `${year}-11-28`, workout_day: `${year}-11-28`, reps_per_set: [10, 8, 8], weights_per_set: [135, 135, 135] },
      { date: `${year}-11-20`, workout_day: `${year}-11-20`, reps_per_set: [10], weights_per_set: [125] },
    ]);
    const { result } = renderHook(() => useExerciseSessionHistory(7));

    await waitFor(() => expect(result.current.lastSessionLine).toBe('Last: 10/8/8 @ 135 · Nov 28'));
    expect(getExerciseHistory).toHaveBeenCalledWith(7);
    expect(result.current.sessions).toHaveLength(2);
  });

  it('has no line when the exercise has no history', async () => {
    getExerciseHistory.mockResolvedValue([]);
    const { result } = renderHook(() => useExerciseSessionHistory(7));

    await waitFor(() => expect(getExerciseHistory).toHaveBeenCalled());
    expect(result.current.lastSessionLine).toBeNull();
  });

  it('swallows request failures', async () => {
    getExerciseHistory.mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => useExerciseSessionHistory(7));

    await waitFor(() => expect(getExerciseHistory).toHaveBeenCalled());
    expect(result.current.lastSessionLine).toBeNull();
    expect(result.current.sessions).toEqual([]);
    await waitFor(() => expect(result.current.error).toBe(true));
    expect(result.current.loading).toBe(false);
  });

  it('reports loading until the fetch settles', async () => {
    getExerciseHistory.mockResolvedValue([]);
    const { result } = renderHook(() => useExerciseSessionHistory(7));
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe(false);
  });

  it('never shows the previous exercise\'s line after switching', async () => {
    const year = new Date().getFullYear();
    getExerciseHistory.mockImplementation((id) =>
      id === 1
        ? Promise.resolve([{ date: `${year}-11-28`, workout_day: `${year}-11-28`, reps_per_set: [10], weights_per_set: [135] }])
        : new Promise(() => {})
    );
    const { result, rerender } = renderHook(({ id }) => useExerciseSessionHistory(id), {
      initialProps: { id: 1 },
    });
    await waitFor(() => expect(result.current.lastSessionLine).toBe('Last: 10 @ 135 · Nov 28'));

    rerender({ id: 2 });
    expect(result.current.lastSessionLine).toBeNull();
  });

  it('does not fetch without an exercise', () => {
    const { result } = renderHook(() => useExerciseSessionHistory(undefined));
    expect(getExerciseHistory).not.toHaveBeenCalled();
    expect(result.current.lastSessionLine).toBeNull();
  });
});

describe('formatLastSession (cardio)', () => {
  test('cardio session reads duration · distance · pace · date', () => {
    expect(formatLastSession(
      { date: '2026-11-28T15:00:00Z', workout_day: '2026-11-28', duration_sec: 1800, distance: 5, distance_unit: 'km', reps_per_set: [], weights_per_set: [] },
      NOW
    )).toBe('Last: 30:00 · 5 km · 6:00/km · Nov 28');
  });
  test('cardio without distance', () => {
    expect(formatLastSession({ date: '2026-11-28T15:00:00Z', workout_day: '2026-11-28', duration_sec: 600, reps_per_set: [] }, NOW)).toBe('Last: 10:00 · Nov 28');
  });
});
