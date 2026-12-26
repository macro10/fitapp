import { chipIsUp, chipText, changeWords, liftOf, liftRowLabel, trendPoints, CHIP_ROOM } from './sessionGlance';

const change = (kind, by = null, amount = null, unit = null) => ({ kind, by, amount, unit });

describe('chipText', () => {
  test.each([
    [change('up', 'weight', 5, 'lb'), 'lb', '+5 lb'],
    [change('up', 'weight', 2.5, 'kg'), 'kg', '+2.5 kg'],
    [change('up', 'reps', 3, 'reps'), 'lb', '+3 reps'],
    [change('up', 'reps', 1, 'reps'), 'lb', '+1 rep'],
    [change('up', 'pct', 2, null), 'lb', '+2%'],
    [change('same'), 'lb', 'Same'],
    [change('lower', 'reps', -2, 'reps'), 'lb', '-2 reps'],
    [change('lower', 'weight', -10, 'lb'), 'lb', '-10 lb'],
    [change('lower', 'pct', -3, null), 'lb', '-3%'],
    [change('best', 'weight', 5, 'lb'), 'lb', 'Best'],
    [change('best'), 'lb', 'Best'],
    [change('new'), 'lb', 'New'],
  ])('%j for a %s viewer reads %s', (c, unit, text) => {
    expect(chipText(c, unit)).toBe(text);
  });

  test('a weight change shows in the viewer\'s unit', () => {
    expect(chipText(change('up', 'weight', 5, 'lb'), 'kg')).toBe('+2.3 kg');
    expect(chipText(change('lower', 'weight', -2.5, 'kg'), 'lb')).toBe('-5.5 lb');
  });

  test('the minus is a plain hyphen', () => {
    expect(chipText(change('lower', 'reps', -2, 'reps'), 'lb').charCodeAt(0)).toBe(45);
  });

  test('a change without an amount still has a word; nothing without a change', () => {
    expect(chipText(change('up'), 'lb')).toBe('Up');
    expect(chipText(change('lower'), 'lb')).toBe('Lower');
    expect(chipText(null, 'lb')).toBe('');
    expect(chipText({ kind: 'odd' }, 'lb')).toBe('');
  });

  test('the room kept for a chip is as long as any usual chip', () => {
    expect(CHIP_ROOM.length).toBeGreaterThanOrEqual('+3 reps'.length);
  });
});

describe('chipIsUp', () => {
  test('green only for up and best', () => {
    expect(['up', 'best', 'same', 'lower', 'new'].map((kind) => chipIsUp({ kind }))).toEqual([true, true, false, false, false]);
    expect(chipIsUp(null)).toBe(false);
  });
});

describe('changeWords / liftRowLabel', () => {
  test.each([
    [change('up', 'weight', 5, 'lb'), 'up 5 lb vs last time'],
    [change('up', 'reps', 3, 'reps'), 'up 3 reps vs last time'],
    [change('up', 'reps', 1, 'reps'), 'up 1 rep vs last time'],
    [change('up', 'pct', 2, null), 'up 2% vs last time'],
    [change('same'), 'same as last time'],
    [change('lower', 'reps', -2, 'reps'), 'down 2 reps vs last time'],
    [change('lower', 'weight', -10, 'lb'), 'down 10 lb vs last time'],
    [change('best', 'weight', 5, 'lb'), 'a new best, up 5 lb vs last time'],
    [change('best'), 'a new best'],
    [change('new'), 'first time'],
    [change('up'), 'up vs last time'],
    [change('lower'), 'down vs last time'],
  ])('%j reads "%s"', (c, words) => {
    expect(changeWords(c, 'lb')).toBe(words);
  });

  test('weights in words follow the viewer\'s unit', () => {
    expect(changeWords(change('up', 'weight', 5, 'lb'), 'kg')).toBe('up 2.3 kg vs last time');
  });

  test('the row is named by the lift and its change', () => {
    expect(liftRowLabel('Bench Press', change('up', 'weight', 5, 'lb'), 'lb')).toBe('Bench Press, up 5 lb vs last time');
    expect(liftRowLabel('Bench Press', null, 'lb')).toBe('Bench Press');
  });
});

describe('liftOf', () => {
  const glance = { lifts: [{ performed_exercise_id: 11, change: change('new') }, { performed_exercise_id: 12, change: change('same') }] };
  test('the glance lift of a performed exercise, by its id', () => {
    expect(liftOf(glance, { id: 12 }).change.kind).toBe('same');
    expect(liftOf(glance, { id: 99 })).toBeNull();
    expect(liftOf(null, { id: 12 })).toBeNull();
    expect(liftOf(glance, {})).toBeNull();
  });
});

describe('trendPoints', () => {
  const box = { width: 72, height: 26, pad: 4 };
  const series = (...values) => values.map((value, i) => ({ workout_day: `2026-12-0${i + 1}`, value }));

  test('oldest left, newest right, higher values higher up, inside the padding', () => {
    const points = trendPoints(series(100, 110, 120), box);
    expect(points).toEqual([{ x: 4, y: 22 }, { x: 36, y: 13 }, { x: 68, y: 4 }]);
  });

  test('a flat series is a level line in the middle', () => {
    expect(trendPoints(series(50, 50), box)).toEqual([{ x: 4, y: 13 }, { x: 68, y: 13 }]);
  });

  test('one point is a dot at the right, in the middle; none is nothing', () => {
    expect(trendPoints(series(50), box)).toEqual([{ x: 68, y: 13 }]);
    expect(trendPoints([], box)).toEqual([]);
    expect(trendPoints(null, box)).toEqual([]);
  });

  test('values that are not numbers are left out', () => {
    expect(trendPoints([{ value: null }, { value: 10 }, { value: '20' }], box)).toEqual([{ x: 4, y: 22 }, { x: 68, y: 4 }]);
  });
});

// Review + orchestrator decision (Dec 26): a best that is not a gain never says "up"; an amount that shows as 0 is "Same".
describe('lift rows: bests that are no gain and amounts that round to zero', () => {
  const { chipText, changeWords, chipIsUp, liftRowLabel } = require('./sessionGlance');
  const of = (kind, by, amount, unit = null) => ({ kind, by, amount, unit });

  test.each([
    ['lower by percent', of('best', 'pct', -21)],
    ['lower by reps', of('best', 'reps', -2)],
    ['zero', of('best', 'weight', 0, 'lb')],
    ['rounds to zero for a kg viewer', of('best', 'weight', 0.1, 'lb')],
  ])('a best that is %s reads only "a new best"', (_, change) => {
    expect(changeWords(change, 'kg')).toBe('a new best');
    expect(liftRowLabel('Bench Press', change, 'kg')).toBe('Bench Press, a new best');
    expect(chipText(change, 'kg')).toBe('Best');
    expect(chipIsUp(change, 'kg')).toBe(true);
  });

  test('a best that is a gain still says how much', () => {
    expect(changeWords(of('best', 'weight', 5, 'lb'), 'lb')).toBe('a new best, up 5 lb vs last time');
  });

  test.each([
    ['up', 'weight', 0.1, 'lb', 'kg'],
    ['lower', 'weight', -0.1, 'lb', 'kg'],
    ['up', 'reps', 0.4, null, 'lb'],
    ['lower', 'pct', -0.3, null, 'lb'],
  ])('%s by %s %s shows as Same', (kind, by, amount, unit, viewer) => {
    const change = of(kind, by, amount, unit);
    expect(chipText(change, viewer)).toBe('Same');
    expect(changeWords(change, viewer)).toBe('same as last time');
    expect(chipIsUp(change, viewer)).toBe(false);
  });

  test('a real gain keeps its chip and colour', () => {
    expect(chipText(of('up', 'weight', 5, 'lb'), 'kg')).toBe('+2.3 kg');
    expect(chipIsUp(of('up', 'weight', 5, 'lb'), 'kg')).toBe(true);
  });
});
