import { bestSetLabel, liftVerdict, sessionBestSet, spanWords, bestSetChart } from '../liftVerdict';

const TODAY = '2026-12-22';
// a strength point: the session's best set (weight as logged, load = what Est. 1RM counts, both lb)
const lift = (x, weight, reps, extra = {}) => ({ x, weight, load: weight, reps, ...extra });
const verdict = (points, options = {}) => liftVerdict(points, { today: TODAY, ...options });

describe('spanWords', () => {
  test('weeks up to 12, then months, then years', () => {
    expect(spanWords('2026-11-14', '2026-12-19')).toBe('5 weeks');
    expect(spanWords('2026-12-12', '2026-12-19')).toBe('1 week');
    expect(spanWords('2026-12-19', '2026-12-19')).toBe('1 week');
    expect(spanWords('2026-06-20', '2026-12-19')).toBe('6 months');
    expect(spanWords('2023-12-19', '2026-12-19')).toBe('3 years');
  });
});

describe('liftVerdict: strength', () => {
  test('same reps: the weight difference in the Weight Unit', () => {
    const v = verdict([lift('2026-11-14', 170, 8), lift('2026-12-01', 180, 8), lift('2026-12-19', 195, 8)]);
    expect(v.title).toBe('Up 25 lb in 5 weeks');
    expect(v.subline).toBe('Best set 195 lb × 8 · Dec 19');
  });

  test('same reps in kg', () => {
    const kg = (n) => n / 0.45359237;
    const v = verdict([lift('2026-11-14', kg(80), 5), lift('2026-12-19', kg(90), 5)], { unit: 'kg' });
    expect(v.title).toBe('Up 10 kg in 5 weeks');
    expect(v.subline).toBe('Best set 90 kg × 5 · Dec 19');
  });

  test('same reps, lower: the weight difference, plain words', () => {
    expect(verdict([lift('2026-11-14', 195, 8), lift('2026-12-19', 185, 8)]).title).toBe('Down 10 lb in 5 weeks');
  });

  test('different reps: percent from Est. 1RM, never lb', () => {
    // 170×8 → 215.33 ; 195×10 → 260 : +20.7%
    expect(verdict([lift('2026-11-14', 170, 8), lift('2026-12-19', 195, 10)]).title).toBe('Up 21% in 5 weeks');
  });

  test('different reps, lower', () => {
    // 200×8 → 253.33 ; 200×6 → 240 : -5.3%
    expect(verdict([lift('2026-11-14', 200, 8), lift('2026-12-19', 200, 6)]).title).toBe('Down 5% in 5 weeks');
  });

  test('within 1% either way: holding steady', () => {
    expect(verdict([lift('2026-11-14', 195, 8), lift('2026-12-19', 195, 8)]).title).toBe('Holding steady for 5 weeks');
    // 200×8 → 253.33 ; 215×5 → 250.83 : -0.99%
    expect(verdict([lift('2026-11-14', 200, 8), lift('2026-12-19', 215, 5)]).title).toBe('Holding steady for 5 weeks');
  });

  test('the subline is the best set of the range, not the latest', () => {
    const v = verdict([lift('2026-11-14', 170, 8), lift('2026-12-01', 200, 8), lift('2026-12-19', 185, 8)]);
    expect(v.subline).toBe('Best set 200 lb × 8 · Dec 1');
  });

  test('one session in range', () => {
    const v = verdict([lift('2026-12-19', 195, 8)]);
    expect(v.title).toBe('First session logged');
    expect(v.subline).toBe('Best set 195 lb × 8 · Dec 19');
  });

  test('none in range: the month of the last session (with the year when it is long ago)', () => {
    expect(verdict([], { lastDay: '2026-08-03' })).toEqual({ title: 'Not done since Aug', subline: null });
    expect(verdict([], { lastDay: '2025-08-03' }).title).toBe('Not done since Aug 2025');
  });

  test('never done: nothing', () => {
    expect(verdict([])).toBeNull();
    expect(verdict(undefined)).toBeNull();
  });
});

describe('liftVerdict: strength without an Est. 1RM (first or latest best set over 12 reps)', () => {
  test('same weight: the rep difference', () => {
    expect(verdict([lift('2026-11-21', 100, 13), lift('2026-12-19', 100, 15)]).title).toBe('Up 2 reps in 4 weeks');
    expect(verdict([lift('2026-11-21', 100, 15), lift('2026-12-19', 100, 14)]).title).toBe('Down 1 rep in 4 weeks');
    expect(verdict([lift('2026-11-21', 100, 15), lift('2026-12-19', 100, 15)]).title).toBe('Holding steady for 4 weeks');
  });

  test('only one of the two is over 12 reps: still the sets themselves', () => {
    expect(verdict([lift('2026-11-21', 100, 10), lift('2026-12-19', 100, 15)]).title).toBe('Up 5 reps in 4 weeks');
  });

  test('different weight: the weight difference in the Weight Unit', () => {
    expect(verdict([lift('2026-11-21', 100, 15), lift('2026-12-19', 110, 13)]).title).toBe('Up 10 lb in 4 weeks');
    expect(verdict([lift('2026-11-21', 110, 20), lift('2026-12-19', 100, 20)]).title).toBe('Down 10 lb in 4 weeks');
    const kg = (n) => n / 0.45359237;
    expect(verdict([lift('2026-11-21', kg(40), 15), lift('2026-12-19', kg(45), 15)], { unit: 'kg' }).title).toBe('Up 5 kg in 4 weeks');
  });
});

describe('liftVerdict: Bodyweight Exercise', () => {
  const bw = (x, reps, added = 0, body = 180) => ({ x, reps, weight: added, load: 0.7 * body + added });
  const options = { kind: 'bodyweight' };

  test('added weight unchanged: reps', () => {
    expect(verdict([bw('2026-11-14', 8), bw('2026-12-19', 10)], options).title).toBe('Up 2 reps in 5 weeks');
    expect(verdict([bw('2026-11-14', 8), bw('2026-12-19', 9)], options).title).toBe('Up 1 rep in 5 weeks');
    expect(verdict([bw('2026-11-14', 10), bw('2026-12-19', 8)], options).title).toBe('Down 2 reps in 5 weeks');
    expect(verdict([bw('2026-11-14', 10), bw('2026-12-19', 10)], options).title).toBe('Holding steady for 5 weeks');
  });

  test('reps count even when the body weight changed', () => {
    expect(verdict([bw('2026-11-14', 8, 0, 180), bw('2026-12-19', 10, 0, 170)], options).title).toBe('Up 2 reps in 5 weeks');
  });

  test('added weight changed: load percent', () => {
    // load 126×8 → 159.6 ; 151×8 → 191.27 : +19.8%
    expect(verdict([bw('2026-11-14', 8), bw('2026-12-19', 8, 25)], options).title).toBe('Up 20% in 5 weeks');
  });

  test('subline: reps, with the added weight when there is one', () => {
    expect(verdict([bw('2026-11-14', 8), bw('2026-12-19', 10)], options).subline).toBe('Best set 10 reps · Dec 19');
    expect(verdict([bw('2026-11-14', 8), bw('2026-12-19', 8, 25)], options).subline).toBe('Best set BW + 25 lb × 8 · Dec 19');
  });
});

describe('liftVerdict: cardio', () => {
  const run = (x, distance) => ({ x, distance }); // km
  const options = { kind: 'cardio', distanceUnit: 'km' };

  test('distance difference', () => {
    const v = verdict([run('2026-10-24', 5), run('2026-12-19', 5.5)], options);
    expect(v.title).toBe('Up 0.5 km in 8 weeks');
    expect(v.subline).toBe('Longest 5.5 km · Dec 19');
  });

  test('lower, steady, one session, miles', () => {
    expect(verdict([run('2026-10-24', 6), run('2026-12-19', 5)], options).title).toBe('Down 1 km in 8 weeks');
    expect(verdict([run('2026-10-24', 5), run('2026-12-19', 5.04)], options).title).toBe('Holding steady for 8 weeks');
    expect(verdict([run('2026-12-19', 5)], options).title).toBe('First session logged');
    expect(verdict([run('2026-10-24', 1.609344), run('2026-12-19', 3.218688)], { kind: 'cardio', distanceUnit: 'mi' }).title)
      .toBe('Up 1 mi in 8 weeks');
  });

  test('sessions without a distance are left out', () => {
    expect(verdict([run('2026-10-24', null), run('2026-12-19', 5)], options).title).toBe('First session logged');
  });
});

describe('sessionBestSet', () => {
  const session = (rows) => ({ workout_day: '2026-12-19', weight_unit: 'lb', ...rows });

  test('the set with the highest Est. 1RM', () => {
    const s = session({ reps_per_set: [8, 8, 5], weights_per_set: [185, 195, 200] });
    expect(sessionBestSet(s)).toEqual({ x: '2026-12-19', weight: 195, load: 195, reps: 8 });
  });

  test('kg rows come back in lb', () => {
    const s = session({ weight_unit: 'kg', reps_per_set: [5], weights_per_set: [100] });
    expect(sessionBestSet(s).weight).toBeCloseTo(220.46, 1);
  });

  test('Bodyweight Exercise: load counts the Body Weight Used; without weight the most reps win', () => {
    const dip = { category: 'strength', body_weight_share: 70 };
    const s = session({ reps_per_set: [8, 10], weights_per_set: [0, 0], body_weight_used: '180.0', body_weight_used_unit: 'lb' });
    const best = sessionBestSet(s, dip);
    expect(best).toMatchObject({ x: '2026-12-19', weight: 0, reps: 10 });
    expect(best.load).toBeCloseTo(126, 5);
    const legacy = session({ reps_per_set: [8, 12, 10], weights_per_set: [0, 0, 0] });
    expect(sessionBestSet(legacy, dip)).toEqual({ x: '2026-12-19', weight: 0, load: 0, reps: 12 });
  });

  test('no sets: null', () => {
    expect(sessionBestSet(session({ reps_per_set: [], weights_per_set: [] }))).toBeNull();
  });
});

describe('bestSetLabel', () => {
  test('"170 × 8" in the Weight Unit, no unit word', () => {
    expect(bestSetLabel(lift('2026-11-14', 170, 8))).toBe('170 × 8');
    expect(bestSetLabel(lift('2026-11-14', 100 / 0.45359237, 5), 'kg')).toBe('100 × 5');
  });
});

describe('bestSetChart', () => {
  const { bestSetChart } = require('../liftVerdict');
  const pts = [{ x: '2026-11-20', reps: 8, weight: 170, load: 170 }, { x: '2026-12-15', reps: 8, weight: 195, load: 195 }];
  test('strength: the weight of the best set in the Weight Unit, labelled "170 × 8"', () => {
    const chart = bestSetChart(pts, pts, { unit: 'lb' });
    expect(chart.data).toEqual([
      { workout_day: '2026-11-20', value: 170, label: '170 × 8', spoken: '170 lb × 8', held: '170 lb × 8' },
      { workout_day: '2026-12-15', value: 195, label: '195 × 8', spoken: '195 lb × 8', held: '195 lb × 8' },
    ]);
    expect([chart.label, chart.unit, chart.formatValue(195)]).toEqual(['Best set', 'lb', '195 lb']);
    expect(bestSetChart(pts, pts, { unit: 'kg' }).data[0].value).toBeCloseTo(77.1, 1);
  });
  test('bodyweight: reps while the added weight stays the same in the shown range, else the load', () => {
    const bw = [{ x: '2026-11-20', reps: 8, weight: 0, load: 140 }, { x: '2026-12-01', reps: 10, weight: 0, load: 140 }, { x: '2026-12-15', reps: 8, weight: 25, load: 165 }];
    const reps = bestSetChart(bw, bw.slice(0, 2), { bodyweight: true, unit: 'lb' });
    expect([reps.label, reps.unit, reps.formatValue(10)]).toEqual(['Reps', 'reps', '10 reps']);
    expect(reps.data.slice(0, 2).map((d) => [d.value, d.label])).toEqual([[8, 'BW × 8'], [10, 'BW × 10']]);
    const load = bestSetChart(bw, bw, { bodyweight: true, unit: 'lb' });
    expect([load.label, load.unit]).toEqual(['Load', 'lb']);
    expect(load.data.map((d) => [d.value, d.label])).toEqual([[140, 'BW × 8'], [140, 'BW × 10'], [165, 'BW + 25 × 8']]);
  });
});

test('a held bodyweight point reads in the short form, a screen reader gets the full words', () => {
  const points = [
    { x: '2026-11-20', reps: 6, weight: 0, load: 130 },
    { x: '2026-12-29', reps: 11, weight: 127.5, load: 257.5 },
  ];
  const { data } = bestSetChart(points, points, { bodyweight: true, unit: 'lb' });
  expect(data.map((d) => d.held)).toEqual(['6 reps', 'BW + 127.5 lb × 11']);
  expect(data.map((d) => d.spoken)).toEqual(['6 reps', 'body weight + 127.5 lb × 11']);
});
