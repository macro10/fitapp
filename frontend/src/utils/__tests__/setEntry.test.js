import {
  prefillSet, lastSetLabel, snapWeight, clampReps, stepFor, nudgeWeight,
  weightSteps, defaultStep, maxWeight, defaultWeight, sessionInUnit,
} from '../setEntry';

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
    expect(snapWeight(101.3)).toBe(101.5);
    expect(snapWeight('146.4')).toBe(146.5);
    expect(snapWeight(146.4, 2.5)).toBe(147.5);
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

describe('per Weight Unit wheel', () => {
  it('lb: steps 0.5|2.5|5 (default 5), max 1000, starts at 45; missing unit = lb', () => {
    expect(weightSteps('lb')).toEqual([0.5, 2.5, 5]);
    expect(defaultStep('lb')).toBe(5);
    expect(maxWeight('lb')).toBe(1000);
    expect(defaultWeight('lb')).toBe(45);
    expect(weightSteps()).toEqual([0.5, 2.5, 5]);
    expect(defaultWeight(undefined)).toBe(45);
  });

  it('kg: steps 0.5|1.25|2.5 (default 2.5), max 500, starts at 20', () => {
    expect(weightSteps('kg')).toEqual([0.5, 1.25, 2.5]);
    expect(defaultStep('kg')).toBe(2.5);
    expect(maxWeight('kg')).toBe(500);
    expect(defaultWeight('kg')).toBe(20);
  });

  it('snapWeight in kg uses 0.5 by default and clamps to 500', () => {
    expect(snapWeight(61.2, undefined, 'kg')).toBe(61);
    expect(snapWeight(61.2, 1.25, 'kg')).toBe(61.25);
    expect(snapWeight(61.2, 2.5, 'kg')).toBe(60);
    expect(snapWeight(800, undefined, 'kg')).toBe(500);
    expect(snapWeight(-1, undefined, 'kg')).toBe(0);
  });

  it('stepFor in kg falls back to 1.25 off the 2.5 grid', () => {
    expect(stepFor(60, 2.5, 'kg')).toBe(2.5);
    expect(stepFor(61.25, 2.5, 'kg')).toBe(1.25);
  });

  it('nudgeWeight in kg clamps to 500', () => {
    expect(nudgeWeight(499, 2.5, 'kg')).toBe(500);
  });
});

describe('sessionInUnit', () => {
  it('converts an lb session into kg snapped to the kg step (135 lb → 60 kg)', () => {
    const s = { reps_per_set: [10, 8], weights_per_set: [135, null], weight_unit: 'lb' };
    expect(sessionInUnit(s, 'kg')).toEqual({ reps_per_set: [10, 8], weights_per_set: [60, null], weight_unit: 'kg' });
  });

  it('treats a missing unit as lb', () => {
    expect(sessionInUnit({ reps_per_set: [5], weights_per_set: [135] }, 'kg').weights_per_set).toEqual([60]);
  });

  it('converts kg into lb snapped to 5 (60 kg → 130 lb)', () => {
    expect(sessionInUnit({ reps_per_set: [5], weights_per_set: [60], weight_unit: 'kg' }, 'lb').weights_per_set).toEqual([130]);
  });

  it('returns the same session when units match, and passes through missing sessions', () => {
    const s = { reps_per_set: [5], weights_per_set: [61.25], weight_unit: 'kg' };
    expect(sessionInUnit(s, 'kg')).toBe(s);
    expect(sessionInUnit(undefined, 'kg')).toBeUndefined();
  });
});

describe('lastSetLabel across units', () => {
  it("shows last session's lb weight in kg", () => {
    expect(lastSetLabel({ reps_per_set: [10], weights_per_set: [135], weight_unit: 'lb' }, 0, 'kg')).toBe('last 10×61.2');
  });
});

describe('stepFor with three steps', () => {
  it('picks the largest step whose grid the weight is on', () => {
    expect(stepFor(147.5, 5, 'lb')).toBe(2.5);
    expect(stepFor(146.5, 5, 'lb')).toBe(0.5);
    expect(stepFor(61.25, 2.5, 'kg')).toBe(1.25);
    expect(stepFor(60.5, 2.5, 'kg')).toBe(0.5);
    expect(stepFor(60, 0.5, 'kg')).toBe(0.5);
  });
});
