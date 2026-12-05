import { prefillSet, lastSetLabel, snapWeight, clampReps, stepFor, nudgeWeight } from '../setEntry';

const fallback = { reps: 8, weight: 135 };
const session = { reps_per_set: [10, 8, 6], weights_per_set: [145, 150, 155] };

describe('prefillSet', () => {
  it("uses last session's set at the same index", () => {
    expect(prefillSet(session, 1, fallback)).toEqual({ reps: 8, weight: 150 });
  });

  it("falls back to last session's last set past its length", () => {
    expect(prefillSet(session, 5, fallback)).toEqual({ reps: 6, weight: 155 });
  });

  it('falls back to the given defaults with no last session', () => {
    expect(prefillSet(undefined, 0, fallback)).toEqual(fallback);
    expect(prefillSet({ reps_per_set: [], weights_per_set: [] }, 0, fallback)).toEqual(fallback);
  });

  it('keeps the fallback weight when the past set has none', () => {
    expect(prefillSet({ reps_per_set: [12], weights_per_set: [null] }, 0, fallback)).toEqual({ reps: 12, weight: 135 });
  });

  it('coerces string values', () => {
    expect(prefillSet({ reps_per_set: ['5'], weights_per_set: ['137.5'] }, 0, fallback)).toEqual({ reps: 5, weight: 137.5 });
  });
});

describe('lastSetLabel', () => {
  it('formats the matching set', () => {
    expect(lastSetLabel(session, 0)).toBe('last 10×145');
  });
  it('is null when last session has no set at that index, or no session', () => {
    expect(lastSetLabel(session, 3)).toBeNull();
    expect(lastSetLabel(undefined, 0)).toBeNull();
  });
  it('omits a missing weight', () => {
    expect(lastSetLabel({ reps_per_set: [12], weights_per_set: [] }, 0)).toBe('last 12');
  });
});

describe('weight helpers', () => {
  it('snapWeight rounds to the step and clamps', () => {
    expect(snapWeight(101)).toBe(100);
    expect(snapWeight('146.4')).toBe(147.5);
    expect(snapWeight(147.5, 5)).toBe(150);
    expect(snapWeight(-10)).toBe(0);
    expect(snapWeight(1500)).toBe(1000);
    expect(snapWeight('')).toBeNull();
    expect(snapWeight('abc')).toBeNull();
  });

  it('clampReps keeps reps on the wheel', () => {
    expect(clampReps(45)).toBe(30);
    expect(clampReps(0)).toBe(1);
    expect(clampReps('x')).toBeNull();
  });

  it('stepFor keeps the preferred step only when the weight is on its grid', () => {
    expect(stepFor(145, 5)).toBe(5);
    expect(stepFor(147.5, 5)).toBe(2.5);
    expect(stepFor(145, 2.5)).toBe(2.5);
  });

  it('nudgeWeight clamps', () => {
    expect(nudgeWeight(145, 5)).toBe(150);
    expect(nudgeWeight(2.5, -5)).toBe(0);
    expect(nudgeWeight(997.5, 5)).toBe(1000);
  });
});
