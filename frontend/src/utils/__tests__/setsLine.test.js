import { setsLine } from '../setsLine';

const sets = (...pairs) => pairs.map(([reps, weight]) => ({ reps, weight }));

describe('setsLine', () => {
  it('equal reps and weight fold to "N × reps @ weight"', () => {
    expect(setsLine(sets([8, '195'], [8, '195'], [8, '195']))).toBe('3 × 8 @ 195');
  });
  it('one set folds too', () => {
    expect(setsLine(sets([5, '225']))).toBe('1 × 5 @ 225');
  });
  it('uneven reps stay a dotted list with the weight once', () => {
    expect(setsLine(sets([8, '195'], [8, '195'], [6, '195']))).toBe('8 · 8 · 6 @ 195');
  });
  it('uneven weights: each run of one weight', () => {
    expect(setsLine(sets([8, '195'], [8, '195'], [8, '185']))).toBe('8 · 8 @ 195 · 8 @ 185');
  });
  it('with a unit: once, glued to the last number', () => {
    expect(setsLine(sets([8, '195'], [8, '195']), { unit: 'lb' })).toBe('2 × 8 @ 195\u00a0lb');
    expect(setsLine(sets([8, '90'], [6, '100']), { unit: 'kg' })).toBe('8 @ 90 · 6 @ 100\u00a0kg');
  });
  it('bodyweight: "BW + 25" keeps its unit, bare "BW" has none', () => {
    expect(setsLine(sets([10, 'BW + 25'], [10, 'BW + 25']))).toBe('2 × 10 @ BW + 25');
    expect(setsLine(sets([10, 'BW + 25'], [8, 'BW']), { unit: 'lb' })).toBe('10 @ BW + 25\u00a0lb · 8 @ BW');
    expect(setsLine(sets([12, 'BW'], [12, 'BW']), { unit: 'lb' })).toBe('2 × 12 @ BW');
  });
  it('no weight at all: reps only', () => {
    expect(setsLine(sets([12, ''], [12, null]))).toBe('2 × 12');
    expect(setsLine(sets([12, ''], [10, '']))).toBe('12 · 10');
  });
  it('a set without weight beside weighted ones reads "@ 0"', () => {
    expect(setsLine(sets([8, '100'], [8, '']), { unit: 'lb' })).toBe('8 @ 100 · 8 @ 0\u00a0lb');
    expect(setsLine(sets([8, ''], [8, '100']))).toBe('8 @ 0 · 8 @ 100');
  });
  it('numbers work as weights; no sets is empty', () => {
    expect(setsLine(sets([8, 195], [8, 195]))).toBe('2 × 8 @ 195');
    expect(setsLine([])).toBe('');
    expect(setsLine(null)).toBe('');
  });
});
