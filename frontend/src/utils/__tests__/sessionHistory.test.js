import { formatSetsByWeight, strengthRows, cardioRows, glueUnits, sessionSetsLine } from '../sessionHistory';
import { formatPace } from '../cardio';

const S = '\u00a0';
const session = (reps, weights, extra = {}) => ({ id: 1, workout_id: 9, workout_day: '2026-11-28', reps_per_set: reps, weights_per_set: weights, weight_unit: 'lb', sets: reps.length, ...extra });

describe('formatSetsByWeight', () => {
  it('groups one weight: reps then the weight once', () => {
    expect(formatSetsByWeight(session([12, 10, 10, 11], [120, 120, 120, 120]), 'lb')).toBe(`12 · 10 · 10 · 11 @ 120${S}lb`);
  });
  it('mixed weights: each run of one weight, unit on the last only', () => {
    expect(formatSetsByWeight(session([6, 12, 11, 12], [120, 100, 100, 100]), 'lb')).toBe(`6 @ 120 · 12 · 11 · 12 @ 100${S}lb`);
  });
  it("keeps the logged unit next to the preference", () => {
    expect(formatSetsByWeight(session([5], [100]), "kg")).toBe(`5 @ 100${S}lb (45.4${S}kg)`);
  });
  it('bodyweight reads BW and added weight', () => {
    const ex = { category: 'strength', body_weight_share: 70 };
    expect(formatSetsByWeight(session([10, 8, 8], [0, 25, 25], { body_weight_used: 180, body_weight_used_unit: 'lb' }), 'lb', ex)).toBe(`10 @ BW · 8 · 8 @ BW${S}+${S}25${S}lb`);
  });
  it('unit stays on an earlier group when the last has none', () => {
    const ex = { category: 'strength', body_weight_share: 70 };
    expect(formatSetsByWeight(session([10, 12], [25, 0], { body_weight_used: 180, body_weight_used_unit: 'lb' }), 'lb', ex)).toBe(`10 @ BW${S}+${S}25${S}lb · 12 @ BW`);
  });
  it('no weight: reps only', () => {
    expect(formatSetsByWeight(session([10, 10], [0, 0]), 'lb')).toBe('10 · 10');
  });
});

describe('sessionSetsLine', () => {
  it('equal sets fold, without a unit', () => {
    expect(sessionSetsLine(session([8, 8, 8], [195, 195, 195]), 'lb')).toBe('3 × 8 @ 195');
  });
  it('uneven sets stay a dotted list', () => {
    expect(sessionSetsLine(session([8, 8, 6], [195, 195, 195]), 'lb')).toBe('8 · 8 · 6 @ 195');
    expect(sessionSetsLine(session([10, 8], [135, 145]), 'lb')).toBe('10 @ 135 · 8 @ 145');
  });
  it('weights are in the Weight Unit; withUnit says it once', () => {
    expect(sessionSetsLine(session([5, 5], [100, 100], { weight_unit: 'kg' }), 'lb')).toBe('2 × 5 @ 220.5');
    expect(sessionSetsLine(session([5, 5], [100, 100]), 'lb', null, { withUnit: true })).toBe(`2 × 5 @ 100${S}lb`);
  });
  it('bodyweight reads BW and added weight', () => {
    const dips = { body_weight_share: 70 };
    const row = { body_weight_used: '180', body_weight_used_unit: 'lb' };
    expect(sessionSetsLine(session([10, 10], [25, 25], row), 'lb', dips)).toBe('2 × 10 @ BW + 25');
    expect(sessionSetsLine(session([10, 8], [0, 0], row), 'lb', dips)).toBe('10 · 8 @ BW');
  });
  it('no weight: reps only', () => {
    expect(sessionSetsLine(session([10, 10], [0, 0]), 'lb')).toBe('2 × 10');
  });
});

describe('strengthRows', () => {
  it('builds date, sets line, chart metrics and the Est. 1RM as a bare number', () => {
    const rows = strengthRows([session([8, 8, 8], [195, 195, 195])], 'lb');
    expect(rows).toEqual([{ id: 1, date: '2026-11-28', detail: '3 × 8 @ 195', metrics: { top: 195, volume: 4680 },
      value: '247', valueLabel: 'Est. 1RM', valueUnit: 'lb', rank: 247 }]);
  });
  it('the best set of the session counts, in the preference', () => {
    const [row] = strengthRows([session([10, 8], [135, 145])], 'kg');
    expect(row.valueUnit).toBe('kg');
    expect(row.value).toBe('83.3'); // 145 × (1 + 8/30) = 183.67 lb
    expect(row.detail).toBe('10 @ 61.2 · 8 @ 65.8');
  });
  it('no eligible set (over 12 reps): no value, no rank', () => {
    const [row] = strengthRows([session([15, 15], [95, 95])], 'lb');
    expect(row.value).toBeUndefined();
    expect(row.rank).toBeUndefined();
  });
  it('top set in the preference', () => {
    expect(strengthRows([session([5], [100], { weight_unit: 'kg' })], 'kg')[0].metrics.top).toBe(100);
  });
});

describe('cardioRows', () => {
  it('km session reads "30:00 · 5 km · 6:00/km"; strength rows of a cardio exercise are left out', () => {
    const rows = cardioRows([
      { id: 10, workout_day: '2026-11-30', duration_sec: null, sets: 1, reps_per_set: [10], weights_per_set: [0] },
      { id: 9, workout_day: '2026-11-28', duration_sec: 1800, distance: '5.00', distance_unit: 'km' },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: 9, value: `5${S}km`, detail: `30:00 · 5${S}km · 6:00/km`, metrics: { distance: 5 } });
  });
  it('without a distance: duration only, no value', () => {
    const [row] = cardioRows([{ id: 3, workout_day: '2026-11-20', duration_sec: 600, distance: null, distance_unit: null }]);
    expect(row.detail).toBe('10:00');
    expect(row.value).toBeUndefined();
  });

  it('distance value, duration and pace detail, distance metric', () => {
    const rows = cardioRows([{ id: 2, workout_id: 4, workout_day: '2026-11-20', duration_sec: 1920, distance: '5', distance_unit: 'mi' }]);
    expect(rows[0]).toMatchObject({ id: 2, date: '2026-11-20', value: `5${S}mi`, detail: `32:00 · 5${S}mi · ${formatPace(1920, '5', 'mi')}`, metrics: { distance: 5 } });
  });
});

it('glues units to numbers and "BW + 25 lb" around the +', () => {
  const N = '\u00a0';
  expect(glueUnits('10 @ BW + 25 lb')).toBe(`10 @ BW${N}+${N}25${N}lb`);
  expect(glueUnits('5 km · 6:00 /km')).toBe(`5${N}km · 6:00${N}/km`);
});
