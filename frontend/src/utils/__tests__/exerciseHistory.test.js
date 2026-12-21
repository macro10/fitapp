import {
  sessionVolume,
  HISTORY_ROW_LIMIT,
} from '../exerciseHistory';

const NOW = new Date(2026, 11, 5);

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
