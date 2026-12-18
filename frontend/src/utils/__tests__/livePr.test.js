import { beatsWeight, liveBests, rowPrKinds, setPrKinds } from '../livePr';

const bench = { id: 1, category: 'strength', body_weight_share: null };
const pullup = { id: 2, category: 'strength', body_weight_share: 100 };
const run = { id: 3, category: 'cardio', body_weight_share: null };
const row = (reps, weights, unit = 'lb', extra = {}) => ({ sets: reps.length, reps_per_set: reps, weights_per_set: weights, weight_unit: unit, ...extra });
const records = (prs = [], extra = {}) => ({ best_e1rm: null, prs, series: [], series_unit: 'lb', ...extra });

describe('beatsWeight', () => {
  it('needs a visible gain in both lb and kg', () => {
    expect(beatsWeight(225.1, 225)).toBe(false); // 102.1 kg both
    expect(beatsWeight(225.3, 225)).toBe(true);
    expect(beatsWeight(225, 225)).toBe(false);
  });
});

describe('liveBests', () => {
  it('is null without records (not loaded: no mark)', () => {
    expect(liveBests(bench, null, [row([5], [200])], true)).toBeNull();
  });

  it('takes the latest PR of each kind and best_e1rm, ignoring a short history window', () => {
    const recs = records([{ kind: 'heaviest', value: 200 }, { kind: 'heaviest', value: 250 }], { best_e1rm: { value: 280 } });
    const b = liveBests(bench, recs, [row([5], [150])], false);
    expect(b.heaviest).toBe(250);
    expect(b.e1rm).toBe(280);
  });

  it('a kind with no PR yet counts history only when complete', () => {
    const sessions = [row([5], [200])];
    expect(liveBests(bench, records(), sessions, false).heaviest).toBeNull();
    expect(liveBests(bench, records(), sessions, true).heaviest).toBe(200);
  });

  it('no earlier session: nothing to beat (a first workout never has a PR)', () => {
    const b = liveBests(bench, records(), [], true);
    expect(rowPrKinds(bench, row([5], [500]), b)).toEqual([]);
  });

  it('cardio distance from the series (km) and pace from the latest PR', () => {
    const recs = records([{ kind: 'pace', value: 480, unit: 'mi' }], { series: [{ value: 5 }, { value: 8 }], series_unit: 'km' });
    const b = liveBests(run, recs, [], false);
    expect(b.km).toBe(8);
    expect(b.spk).toBeCloseTo(480 / 1.609344);
  });
});

describe('rowPrKinds / setPrKinds', () => {
  const bests = { heaviest: 225, reps: null, added: null, e1rm: 250, km: null, spk: null };

  it('strength: heaviest and e1rm, ties are not PRs', () => {
    expect(rowPrKinds(bench, row([1], [230]), bests)).toEqual(['heaviest']);
    expect(rowPrKinds(bench, row([5], [225]), bests)).toEqual(['e1rm']); // 262.5 e1rm
    expect(rowPrKinds(bench, row([1], [225]), bests)).toEqual([]);
  });

  it('kg sets compare in lb', () => {
    expect(rowPrKinds(bench, row([1], [105], 'kg'), bests)).toEqual(['heaviest']); // 231.5 lb
    expect(rowPrKinds(bench, row([1], [102], 'kg'), bests)).toEqual([]); // 224.9 lb
  });

  it('more than 12 reps gives no e1rm', () => {
    expect(rowPrKinds(bench, row([13], [220]), bests)).toEqual([]);
  });

  it('marks each set on its own', () => {
    const r = row([5, 1, 5], [100, 230, 225]);
    expect([0, 1, 2].map((i) => setPrKinds(bench, r, i, bests))).toEqual([[], ['heaviest'], ['e1rm']]);
  });

  it('bodyweight: reps, added only with a Body Weight Used, never heaviest', () => {
    const bw = { heaviest: null, reps: 10, added: 25, e1rm: 300, km: null, spk: null };
    const used = { body_weight_used: 180, body_weight_used_unit: 'lb' };
    expect(rowPrKinds(pullup, row([11], [0], 'lb', used), bw)).toEqual(['reps']);
    expect(rowPrKinds(pullup, row([3], [30], 'lb', used), bw)).toEqual(['added']); // e1rm 231
    expect(rowPrKinds(pullup, row([3], [30]), bw)).toEqual([]); // no Body Weight Used: no added
    expect(rowPrKinds(pullup, row([1], [130], 'lb', used), bw)).toEqual(['added', 'e1rm']); // load 310
  });

  it('cardio: distance at 2 dp in the entry unit and pace in whole seconds, needs both', () => {
    const cb = { km: 5, spk: 300 };
    expect(rowPrKinds(run, { distance: 5.01, distance_unit: 'km', duration_sec: 1600 }, cb)).toEqual(['distance']);
    expect(rowPrKinds(run, { distance: 5, distance_unit: 'km', duration_sec: 1400 }, cb)).toEqual(['pace']);
    expect(rowPrKinds(run, { distance: 6, distance_unit: 'km', duration_sec: null }, cb)).toEqual([]);
    expect(rowPrKinds(run, { distance: 3.11, distance_unit: 'mi', duration_sec: 1600 }, cb)).toEqual([]); // 3.11 mi ties 5 km shown in mi
  });

  it('no bests: no kinds', () => {
    expect(rowPrKinds(bench, row([1], [999]), null)).toEqual([]);
  });
});
