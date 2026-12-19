import { formatSet, formatSetWeight, loggedWeight, rowFromSets, rowVolume, setLoad } from '../setLoad';
import { KG_PER_LB } from '../weight';

const bench = { id: 1, name: 'Bench Press', category: 'strength' };
const run = { id: 2, name: 'Running', category: 'cardio' };
const lbRow = { sets: 3, reps_per_set: [10, 8, 6], weights_per_set: [135, 145, 155], weight_unit: 'lb' };
const kgRow = { sets: 2, reps_per_set: [5, 5], weights_per_set: [100, 102.5], weight_unit: 'kg' };
const cardioRow = { sets: 0, reps_per_set: [], weights_per_set: [], duration_sec: 1800, distance: 3, distance_unit: 'mi' };

describe('setLoad', () => {
  it('is the logged weight in lb for an lb row', () => {
    expect(setLoad(bench, lbRow, 0)).toBe(135);
    expect(setLoad(bench, lbRow, 2)).toBe(155);
  });

  it('converts a kg row to lb', () => {
    expect(setLoad(bench, kgRow, 0)).toBeCloseTo(100 / KG_PER_LB, 6);
  });

  it('treats a missing unit as lb and a missing/invalid weight as 0', () => {
    const row = { reps_per_set: [5, 5, 5], weights_per_set: [60, null, ''] };
    expect(setLoad(null, row, 0)).toBe(60);
    expect(setLoad(null, row, 1)).toBe(0);
    expect(setLoad(null, row, 2)).toBe(0);
    expect(setLoad(null, row, 9)).toBe(0);
  });
});

describe('loggedWeight', () => {
  it('is the weight as entered, null when none', () => {
    expect(loggedWeight(kgRow, 1)).toBe(102.5);
    expect(loggedWeight({ weights_per_set: ['80'] }, 0)).toBe(80);
    expect(loggedWeight({ weights_per_set: [null] }, 0)).toBeNull();
    expect(loggedWeight({}, 0)).toBeNull();
  });
});

describe('rowVolume', () => {
  it('sums reps × load in lb over the first `sets` sets', () => {
    expect(rowVolume(bench, lbRow)).toBe(10 * 135 + 8 * 145 + 6 * 155);
    expect(rowVolume(bench, { ...lbRow, sets: 1 })).toBe(1350);
  });

  it('converts kg rows to lb', () => {
    expect(rowVolume(bench, kgRow)).toBeCloseTo((5 * 100 + 5 * 102.5) / KG_PER_LB, 6);
  });

  it('adds nothing for a cardio row', () => {
    expect(rowVolume(run, cardioRow)).toBe(0);
  });
});

describe('formatSet', () => {
  it('reads "reps × weight unit" in the asked unit', () => {
    expect(formatSet(bench, lbRow, 0, 'lb')).toBe('10 × 135 lb');
    expect(formatSet(bench, kgRow, 1, 'kg')).toBe('5 × 102.5 kg');
    expect(formatSet(bench, kgRow, 0, 'lb')).toBe('5 × 220.5 lb');
  });

  it('can drop the unit label', () => {
    expect(formatSet(bench, lbRow, 1, 'lb', { label: false })).toBe('8 × 145');
  });

  it('works on in-progress sets via rowFromSets', () => {
    const row = rowFromSets([{ reps: 8, weight: 60 }], 'kg');
    expect(row).toEqual({ sets: 1, reps_per_set: [8], weights_per_set: [60], weight_unit: 'kg' });
    expect(formatSet(bench, row, 0, 'kg')).toBe('8 × 60 kg');
    expect(formatSetWeight(bench, row, 0, 'lb')).toBe('132.3 lb');
  });

  it('has an empty weight part without a weight', () => {
    expect(formatSetWeight(bench, { weights_per_set: [] }, 0, 'lb')).toBe('');
  });
});

describe('formatSetGroup with a row', () => {
  const { formatSetGroup, groupSets } = require('../workoutDetail');
  it('reads a set without a weight as 0', () => {
    const row = { sets: 2, reps_per_set: [10, 10], weights_per_set: [], weight_unit: 'lb' };
    const [g] = groupSets(row);
    expect(formatSetGroup(g, 'lb', 'lb', null, row)).toBe('10 × 0 ×2');
  });
  it('reads a logged set through formatSet', () => {
    const row = { sets: 1, reps_per_set: [5], weights_per_set: [100], weight_unit: 'kg' };
    expect(formatSetGroup(groupSets(row)[0], 'lb', 'kg', null, row)).toBe('5 × 220.5');
  });
});

describe('Bodyweight Exercise rows', () => {
  const pullups = { id: 3, name: 'Pullups', category: 'strength', body_weight_share: 100 };
  const pushups = { id: 4, name: 'Pushups', category: 'strength', body_weight_share: 70 };
  const bwOnly = { sets: 2, reps_per_set: [10, 8], weights_per_set: [0, 0], weight_unit: 'lb', body_weight_used: 195, body_weight_used_unit: 'lb' };
  const bwAdded = { sets: 1, reps_per_set: [6], weights_per_set: [25], weight_unit: 'lb', body_weight_used: 195, body_weight_used_unit: 'lb' };

  it('BW only: load = share × body weight; reads "BW"', () => {
    expect(setLoad(pullups, bwOnly, 0)).toBe(195);
    expect(setLoad(pushups, bwOnly, 0)).toBeCloseTo(136.5, 6);
    expect(rowVolume(pullups, bwOnly)).toBe(18 * 195);
    expect(formatSet(pullups, bwOnly, 0, 'lb')).toBe('10 × BW');
  });

  it('BW + added: load = body weight + added; reads "BW + 25 lb"', () => {
    expect(setLoad(pullups, bwAdded, 0)).toBe(220);
    expect(formatSet(pullups, bwAdded, 0, 'lb')).toBe('6 × BW + 25 lb');
    expect(formatSetWeight(pullups, bwAdded, 0, 'kg')).toBe('BW + 11.3 kg');
  });

  it('legacy row (no Body Weight Used): counts and reads the logged weight', () => {
    const legacy = { sets: 1, reps_per_set: [10], weights_per_set: [195], weight_unit: 'lb' };
    expect(setLoad(pullups, legacy, 0)).toBe(195);
    expect(formatSet(pullups, legacy, 0, 'lb')).toBe('10 × 195 lb');
  });

  it('a non-bodyweight exercise ignores a Body Weight Used', () => {
    expect(setLoad(bench, bwAdded, 0)).toBe(25);
    expect(formatSet(bench, bwAdded, 0, 'lb')).toBe('6 × 25 lb');
  });

  it('mixes a kg body weight entry with lb sets', () => {
    const row = { sets: 1, reps_per_set: [5], weights_per_set: [10], weight_unit: 'lb', body_weight_used: 90, body_weight_used_unit: 'kg' };
    expect(setLoad(pullups, row, 0)).toBeCloseTo(90 / KG_PER_LB + 10, 6);
    expect(rowVolume(pullups, row)).toBeCloseTo(5 * (90 / KG_PER_LB + 10), 6);
  });

  it('rowFromSets with a body weight entry stands in for Body Weight Used', () => {
    const row = rowFromSets([{ reps: 10, weight: 0 }, { reps: 8, weight: 5 }], 'kg', { weight: 195, weight_unit: 'lb' });
    expect(row).toEqual({
      sets: 2, reps_per_set: [10, 8], weights_per_set: [0, 5], weight_unit: 'kg',
      body_weight_used: 195, body_weight_used_unit: 'lb',
    });
    expect(formatSet(pullups, row, 0, 'kg')).toBe('10 × BW');
    expect(formatSet(pullups, row, 1, 'kg')).toBe('8 × BW + 5 kg');
    expect(setLoad(pullups, row, 1)).toBeCloseTo(195 + 5 / KG_PER_LB, 6);
    expect(rowFromSets([{ reps: 10, weight: 0 }], 'lb', null)).not.toHaveProperty('body_weight_used');
  });
});

describe('bodyweight summaries', () => {
  const pullups = { id: 3, name: 'Pullups', category: 'strength', body_weight_share: 100 };
  const { formatSetSummary, setsVolume } = require('../workoutSummary');
  const { lastSetLabel } = require('../setEntry');
  const { formatLastSession } = require('../../hooks/useExerciseSessionHistory');
  const session = { date: '2026-12-01', workout_day: '2026-12-01', sets: 2, reps_per_set: [10, 8], weights_per_set: [0, 25], weight_unit: 'lb', body_weight_used: 195, body_weight_used_unit: 'lb' };
  const legacy = { date: '2026-12-01', workout_day: '2026-12-01', sets: 1, reps_per_set: [10], weights_per_set: [195], weight_unit: 'lb' };
  const now = new Date(2026, 11, 8);

  it('formatSetSummary reads BW for a bodyweight row', () => {
    expect(formatSetSummary([10, 10], [0, 0], 2, 'lb', 'lb', { bodyweight: true })).toBe('2 × BW');
    expect(formatSetSummary([10], [25], 1, 'lb', 'lb', { bodyweight: true })).toBe('1 × BW + 25');
    expect(formatSetSummary([10], [0], 1, 'lb', 'lb')).toBe('1 set');
  });

  it('setsVolume counts a body weight entry', () => {
    expect(setsVolume([{ reps: 10, weight: 0 }], 'lb', pullups, { weight: 195, weight_unit: 'lb' })).toBe(1950);
    expect(setsVolume([{ reps: 10, weight: 0 }], 'lb', pullups)).toBe(0);
  });

  it('formatLastSession / lastSetLabel read BW; legacy sessions keep the logged weight', () => {
    expect(formatLastSession(session, now, 'lb', pullups)).toBe('Last: 10/8 @ BW + 0–25 · Dec 1');
    expect(formatLastSession({ ...session, weights_per_set: [0, 0] }, now, 'lb', pullups)).toBe('Last: 10/8 @ BW · Dec 1');
    expect(formatLastSession(legacy, now, 'lb', pullups)).toBe('Last: 10 @ 195 · Dec 1');
    expect(lastSetLabel(session, 0, 'lb', pullups)).toBe('last 10×BW');
    expect(lastSetLabel(session, 1, 'lb', pullups)).toBe('last 8×BW+25');
    expect(lastSetLabel(legacy, 0, 'lb', pullups)).toBe('last 10×195');
  });
});

describe('formatSet other unit', () => {
  it('shows the entered unit first and the asked unit in parens when they differ', () => {
    expect(formatSet(bench, kgRow, 0, 'lb', { other: true })).toBe('5 × 100 kg (220.5 lb)');
    expect(formatSet(bench, lbRow, 0, 'kg', { other: true, label: false })).toBe('10 × 135 lb (61.2 kg)');
  });

  it('is unchanged when the row is in the asked unit', () => {
    expect(formatSet(bench, lbRow, 0, 'lb', { other: true })).toBe('10 × 135 lb');
    expect(formatSet(bench, kgRow, 1, 'kg', { other: true, label: false })).toBe('5 × 102.5');
  });

  it('bodyweight added weight', () => {
    const pullUp = { id: 9, name: 'Pull Up', category: 'strength', body_weight_share: 100 };
    const row = { reps_per_set: [8], weights_per_set: [10], weight_unit: 'kg', body_weight_used: 80, body_weight_used_unit: 'kg' };
    expect(formatSet(pullUp, row, 0, 'lb', { other: true })).toBe('8 × BW + 10 kg (22 lb)');
  });
});
