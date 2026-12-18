import {
  convertWeight,
  formatVolume,
  formatVolumeFull,
  formatWeight,
  formatWeightNumber,
  normalizeUnit,
  snapToStep,
  weightFieldLabel,
} from '../weight';
import { otherUnit, formatOtherUnitHint } from '../weight';
import { snapWeight } from '../setEntry';

describe('convertWeight', () => {
  test('lb ↔ kg', () => {
    expect(convertWeight(100, 'kg', 'lb')).toBeCloseTo(220.462, 3);
    expect(convertWeight(135, 'lb', 'kg')).toBeCloseTo(61.235, 3);
    expect(convertWeight(convertWeight(61.2, 'kg', 'lb'), 'lb', 'kg')).toBeCloseTo(61.2, 10);
  });

  test('same unit and missing unit are unchanged (missing = lb)', () => {
    expect(convertWeight(135, 'lb', 'lb')).toBe(135);
    expect(convertWeight('62.5', 'kg', 'kg')).toBe(62.5);
    expect(convertWeight(135, undefined, 'lb')).toBe(135);
  });

  test('non-numbers are NaN', () => {
    expect(convertWeight(null, 'lb', 'kg')).toBeNaN();
    expect(convertWeight('', 'lb', 'kg')).toBeNaN();
    expect(convertWeight('abc', 'lb', 'kg')).toBeNaN();
  });
});

test('normalizeUnit defaults to lb', () => {
  expect(normalizeUnit('kg')).toBe('kg');
  expect(normalizeUnit('lb')).toBe('lb');
  expect(normalizeUnit(undefined)).toBe('lb');
});

describe('formatWeight', () => {
  test('rounds to 0.1 and trims trailing zeros', () => {
    expect(formatWeightNumber(135)).toBe('135');
    expect(formatWeightNumber(137.5)).toBe('137.5');
    expect(formatWeightNumber(61.25, 'kg')).toBe('61.3');
    expect(formatWeightNumber('135.00')).toBe('135');
    expect(formatWeightNumber(0)).toBe('0');
  });

  test('adds the unit label and converts from the stored unit', () => {
    expect(formatWeight(135, 'lb')).toBe('135 lb');
    expect(formatWeight(135, 'kg', 'lb')).toBe('61.2 kg');
    expect(formatWeight(100, 'lb', 'kg')).toBe('220.5 lb');
  });

  test('non-numbers format as empty', () => {
    expect(formatWeight(null)).toBe('');
    expect(formatWeightNumber(undefined)).toBe('');
  });

  test('field label', () => {
    expect(weightFieldLabel('lb')).toBe('Weight (lb)');
    expect(weightFieldLabel('kg')).toBe('Weight (kg)');
  });
});

describe('formatVolume', () => {
  test('short style (default)', () => {
    expect(formatVolume(14000)).toBe('14.0k');
    expect(formatVolume(950)).toBe('950');
    expect(formatVolume(949.6)).toBe('950');
    expect(formatVolume(null)).toBe('0');
    expect(formatVolume(14000, 'lb', { label: true })).toBe('14.0k lb');
  });

  test('full style', () => {
    expect(formatVolume(14000, 'lb', { style: 'full' })).toBe('14,000');
    expect(formatVolume(1234.56, 'lb', { style: 'full' })).toBe('1,234.6');
    expect(formatVolume(1234.56, 'lb', { style: 'full', digits: 3 })).toBe('1,234.56');
    expect(formatVolume(120000, 'lb', { style: 'full', compactFrom: 100000 })).toBe('120K');
  });

  test('k style', () => {
    expect(formatVolume(1460, 'lb', { style: 'k' })).toBe('1.5k');
    expect(formatVolume(1500, 'lb', { style: 'k', digits: 0 })).toBe('2k');
  });

  test('converts from lb into the shown unit', () => {
    expect(formatVolume(2204.62, 'kg', { label: true })).toBe('1000 kg');
    expect(formatVolume(4409.25, 'kg', { label: true })).toBe('2.0k kg');
    expect(formatVolume(1000, 'kg', { from: 'kg' })).toBe('1.0k');
  });
});

describe('formatVolumeFull', () => {
  test('whole number with thousands separator and the unit', () => {
    expect(formatVolumeFull(11240)).toBe('11,240 lb');
    expect(formatVolumeFull(11239.6)).toBe('11,240 lb');
    expect(formatVolumeFull(950)).toBe('950 lb');
    expect(formatVolumeFull(1234567)).toBe('1,234,567 lb');
    expect(formatVolumeFull(null)).toBe('0 lb');
  });

  test('converts from lb into the shown unit', () => {
    expect(formatVolumeFull(22046.2, 'kg')).toBe('10,000 kg');
    expect(formatVolumeFull(5000, 'kg', { from: 'kg' })).toBe('5,000 kg');
  });
});

describe('snapToStep', () => {
  test('snaps to 2.5 / 5 / 1.25 steps', () => {
    expect(snapToStep(136, 2.5)).toBe(135);
    expect(snapToStep(138, 2.5)).toBe(137.5);
    expect(snapToStep(137.5, 5)).toBe(140);
    expect(snapToStep(61.2, 1.25)).toBe(61.25);
    expect(snapToStep(61.3, 2.5)).toBe(62.5);
  });

  test('clamps and rejects non-numbers', () => {
    expect(snapToStep(-3, 2.5)).toBe(0);
    expect(snapToStep(2000, 2.5, { max: 1000 })).toBe(1000);
    expect(snapToStep('', 2.5)).toBeNull();
    expect(snapToStep(null, 2.5)).toBeNull();
  });

  test('snapWeight treats a missing weight as 0', () => {
    expect(snapWeight(null)).toBe(0);
    expect(snapWeight('')).toBeNull();
    expect(snapToStep('x', 2.5)).toBeNull();
  });
});

describe('other unit hint', () => {
  it('otherUnit swaps lb and kg', () => {
    expect(otherUnit('kg')).toBe('lb');
    expect(otherUnit('lb')).toBe('kg');
    expect(otherUnit()).toBe('kg');
  });

  it('formats the other unit with ≈, one decimal at most', () => {
    expect(formatOtherUnitHint(100, 'kg')).toBe('≈ 220.5 lb');
    expect(formatOtherUnitHint(135, 'lb')).toBe('≈ 61.2 kg');
    expect(formatOtherUnitHint(10, 'kg')).toBe('≈ 22 lb');
  });

  it('is empty for no or zero weight', () => {
    expect(formatOtherUnitHint(0, 'kg')).toBe('');
    expect(formatOtherUnitHint(null, 'lb')).toBe('');
    expect(formatOtherUnitHint(undefined, 'lb')).toBe('');
  });
});
