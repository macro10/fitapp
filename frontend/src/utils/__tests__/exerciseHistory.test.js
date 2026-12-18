import {
  formatHistoryRow,
  formatHistoryRows,
  sessionVolume,
  topSetWeight,
  HISTORY_ROW_LIMIT,
} from '../exerciseHistory';

const NOW = new Date(2026, 11, 5);

describe('topSetWeight', () => {
  it('is the max weight across sets', () => {
    expect(topSetWeight({ reps_per_set: [10, 8, 6], weights_per_set: [135, 155, 145] })).toBe(155);
  });

  it('keeps decimals and coerces strings', () => {
    expect(topSetWeight({ reps_per_set: [5, 5], weights_per_set: ['135', '137.5'] })).toBe(137.5);
  });

  it('is null when no weight was recorded', () => {
    expect(topSetWeight({ reps_per_set: [12], weights_per_set: null })).toBeNull();
  });
});

describe('sessionVolume', () => {
  it('sums reps × weight per set', () => {
    expect(sessionVolume({ reps_per_set: [10, 8, 8], weights_per_set: [135, 135, 135] })).toBe(3510);
  });

  it('pairs by index with mixed weights', () => {
    expect(sessionVolume({ reps_per_set: [10, 5], weights_per_set: [100, 137.5] })).toBe(1687.5);
  });

  it('counts sets without weight as 0 and skips invalid reps', () => {
    expect(sessionVolume({ reps_per_set: [10, null, 8], weights_per_set: [100, 200] })).toBe(1000);
    expect(sessionVolume({})).toBe(0);
  });
});

describe('formatHistoryRow', () => {
  it('formats date, grouped sets × reps @ weight, top set and volume', () => {
    const row = formatHistoryRow(
      { id: 3, date: '2026-11-28T10:00:00Z', workout_day: '2026-11-28', reps_per_set: [10, 8, 8], weights_per_set: [135, 145, 145] },
      NOW
    );
    expect(row).toEqual({ id: 3, date: 'Nov 28', sets: '1 × 10 @ 135 lb, 2 × 8 @ 145 lb', topSet: '145', volume: '3,670 lb' });
  });

  it('adds the year for older sessions and shows bare reps without weight', () => {
    const row = formatHistoryRow({ id: 1, date: '2025-01-02', workout_day: '2025-01-02', reps_per_set: [12, 12], weights_per_set: [] }, NOW);
    expect(row.date).toBe('Jan 2, 2025');
    expect(row.sets).toBe('2 × 12');
    expect(row.topSet).toBe('—');
    expect(row.volume).toBe('0 lb');
  });
});

describe('formatHistoryRows', () => {
  it('keeps order (newest first) and caps at 20', () => {
    const sessions = Array.from({ length: 25 }, (_, i) => ({
      id: i,
      date: '2026-11-01', workout_day: '2026-11-01',
      reps_per_set: [1],
      weights_per_set: [i],
    }));
    const rows = formatHistoryRows(sessions, NOW);
    expect(HISTORY_ROW_LIMIT).toBe(20);
    expect(rows).toHaveLength(20);
    expect(rows[0].id).toBe(0);
    expect(rows[19].id).toBe(19);
  });

  it('is empty for no / bad input', () => {
    expect(formatHistoryRows([], NOW)).toEqual([]);
    expect(formatHistoryRows(undefined, NOW)).toEqual([]);
  });
});

describe('cardio sessions', () => {
  const NOW_C = new Date(2026, 11, 5);
  test('row shows duration, distance and pace instead of sets/volume', () => {
    const row = formatHistoryRow(
      { id: 3, date: '2026-11-28T15:00:00Z', workout_day: '2026-11-28', duration_sec: 1800, distance: '3.10', distance_unit: 'mi', sets: 0, reps_per_set: [], weights_per_set: [] },
      NOW_C
    );
    expect(row).toMatchObject({ id: 3, date: 'Nov 28', cardio: true, duration: '30:00', distance: '3.1 mi', pace: '9:41/mi', topSet: '—', volume: '—' });
  });
  test('without a distance: duration only, distance/pace "—"', () => {
    const row = formatHistoryRow({ id: 4, date: '2026-11-28T15:00:00Z', workout_day: '2026-11-28', duration_sec: 3900, distance: null, distance_unit: null }, NOW_C);
    expect(row).toMatchObject({ cardio: true, duration: '1:05:00', distance: '—', pace: '—', sets: '1:05:00' });
  });
  test('a strength session is not cardio', () => {
    expect(formatHistoryRow({ id: 1, duration_sec: null, reps_per_set: [5], weights_per_set: [100] }).cardio).toBeUndefined();
  });
});

describe('kg sessions', () => {
  const kg = { id: 9, date: '2026-01-02', workout_day: '2026-01-02', reps_per_set: [10], weights_per_set: [100], weight_unit: 'kg' };

  it('sessionVolume is in lb', () => {
    expect(sessionVolume(kg)).toBeCloseTo(2204.62, 2);
  });

  it('formatHistoryRow shows a kg session in kg and in lb', () => {
    expect(formatHistoryRow(kg, new Date('2026-06-01'), 'kg')).toMatchObject({ sets: '1 × 10 @ 100 kg', topSet: '100', volume: '1,000 kg' });
    expect(formatHistoryRow(kg, new Date('2026-06-01'), 'lb')).toMatchObject({ sets: '1 × 10 @ 100 kg (220.5 lb)', topSet: '220.5' });
  });
});
