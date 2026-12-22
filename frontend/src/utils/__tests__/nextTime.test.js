import { lastSession, nextTime, nextTimeNote, nextTimeTarget } from '../nextTime';

const session = (reps, weights, extra = {}) => ({ sets: reps.length, reps_per_set: reps, weights_per_set: weights, weight_unit: 'lb', ...extra });
const one = (reps, weight, unit = 'lb') => nextTime(session([reps], [weight], { weight_unit: unit }));
const dip = { id: 4, category: 'strength', body_weight_share: 100 };
const bw = { body_weight_used: 180, body_weight_used_unit: 'lb' };

describe('nextTime', () => {
  test('top set is the heaviest weight, then the most reps at it', () => {
    const t = nextTime(session([12, 8, 7, 8], [100, 140, 140, 140]));
    expect(t.last).toEqual({ reps: 8, weight: 140 });
    expect(nextTimeTarget(t)).toBe('Try 9 × 140 lb');
    expect(nextTimeNote(t)).toBe('8 of 6-12 reps · add weight at 12');
  });

  test.each([
    [5, 'Try 6 × 140 lb', 'Under 6-12 reps · one more rep'],
    [6, 'Try 7 × 140 lb', '6 of 6-12 reps · add weight at 12'],
    [11, 'Try 12 × 140 lb', '11 of 6-12 reps · add weight at 12'],
    [12, 'Try 6 × 150 lb', 'Top of the range: more weight, back to 6'],
    [15, 'Try 6 × 150 lb', 'Top of the range: more weight, back to 6'],
  ])('%i reps × 140 lb', (reps, target, note) => {
    const t = one(reps, 140);
    expect(nextTimeTarget(t)).toBe(target);
    expect(nextTimeNote(t)).toBe(note);
  });

  test('kg: 12 × 60 goes to 6 × 65 (63 rounded up to 2.5)', () => {
    expect(nextTimeTarget(one(12, 60, 'kg'))).toBe('Try 6 × 65 kg');
    expect(nextTimeTarget(one(8, 60, 'kg'))).toBe('Try 9 × 60 kg');
  });

  test('more weight is at least one step, also when 5% is less', () => {
    expect(one(12, 20).weight).toBe(25);
    expect(one(12, 42.5).weight).toBe(47.5);
    expect(one(12, 100).weight).toBe(105);
    expect(one(12, 200).weight).toBe(210);
    expect(one(12, 10, 'kg').weight).toBe(12.5);
  });

  test('the target stays in the unit the session was entered in, with that unit\'s step', () => {
    expect(one(8, 60, 'kg')).toMatchObject({ unit: 'kg', reps: 9, weight: 60 });
    expect(one(12, 135, 'lb')).toMatchObject({ unit: 'lb', reps: 6, weight: 145 }); // 141.75 rounded up to 5
    expect(one(8, 135, undefined).unit).toBe('lb'); // a missing unit is lb
  });

  test('more weight stops at the wheel max of the unit; at the max it adds a rep', () => {
    expect(one(12, 990)).toMatchObject({ kind: 'weight', reps: 6, weight: 1000 });
    expect(one(12, 495, 'kg')).toMatchObject({ kind: 'weight', reps: 6, weight: 500 });
    const top = one(12, 1000);
    expect(top).toMatchObject({ kind: 'rep', reps: 13, weight: 1000 });
    expect(nextTimeNote(top)).toBe('One more rep than last time');
    expect(one(12, 500, 'kg')).toMatchObject({ kind: 'rep', reps: 13, weight: 500 });
  });

  test('several rows of one workout: the top set is taken across them', () => {
    const t = nextTime([session([6, 6], [150, 150]), session([8, 8], [140, 140])]);
    expect(t.last).toEqual({ reps: 6, weight: 150 });
    expect(nextTimeTarget(t)).toBe('Try 7 × 150 lb');
    // rows in different units are compared by what they weigh: 70 kg (154.3 lb) beats 150 lb
    const mixed = nextTime([session([8], [150]), session([8], [70], { weight_unit: 'kg' })]);
    expect(nextTimeTarget(mixed)).toBe('Try 9 × 70 kg');
  });

  test('bodyweight without added weight always adds a rep', () => {
    const t = nextTime(session([10, 9], [0, 0], bw), dip);
    expect(nextTimeTarget(t)).toBe('Try 11 × BW');
    expect(nextTimeNote(t)).toBe('One more rep than last time');
    expect(nextTimeTarget(nextTime(session([14], [null], bw), dip))).toBe('Try 15 × BW');
  });

  test('bodyweight with added weight: the rule applies to the added weight', () => {
    expect(nextTimeTarget(nextTime(session([10, 8], [0, 25], bw), dip))).toBe('Try 9 × BW + 25 lb');
    const top = nextTime(session([12], [25], bw), dip);
    expect(nextTimeTarget(top)).toBe('Try 6 × BW + 30 lb');
    expect(nextTimeNote(top)).toBe('Top of the range: more weight, back to 6');
    expect(nextTimeTarget(nextTime(session([12], [10], { ...bw, weight_unit: 'kg' }), dip))).toBe('Try 6 × BW + 12.5 kg');
  });

  test('a set without weight on another exercise adds a rep', () => {
    expect(nextTimeTarget(one(20, 0))).toBe('Try 21 reps');
    expect(nextTimeTarget(one(20, null))).toBe('Try 21 reps');
  });

  test('no countable set: null', () => {
    expect(nextTime(null)).toBeNull();
    expect(nextTime(undefined)).toBeNull();
    expect(nextTime([])).toBeNull();
    expect(nextTime(session([], []))).toBeNull();
    expect(nextTime(session([0, null], [140, 140]))).toBeNull();
    expect(nextTime({ duration_sec: 600, sets: 0, reps_per_set: [], weights_per_set: [] })).toBeNull();
  });
});

describe('lastSession', () => {
  const row = (id, workout_id, extra = {}) => ({ id, workout_id, ...session([8], [140]), ...extra });
  test('every row of the newest workout, in the order they were logged', () => {
    expect(lastSession([row(31, 9), row(30, 9), row(20, 8)]).map((r) => r.id)).toEqual([30, 31]);
    expect(lastSession([row(31, 9), row(20, 8), row(19, 8)]).map((r) => r.id)).toEqual([31]);
  });
  test('nothing without sessions', () => {
    expect(lastSession([])).toEqual([]);
    expect(lastSession(undefined)).toEqual([]);
  });
});
