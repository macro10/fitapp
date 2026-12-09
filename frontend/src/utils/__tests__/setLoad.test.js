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
