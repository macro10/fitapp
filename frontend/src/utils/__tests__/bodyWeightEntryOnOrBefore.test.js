import { entryOnOrBefore } from '../bodyWeight';

const entries = [
  { id: 1, date: '2026-12-01', weight: 190, weight_unit: 'lb' },
  { id: 3, date: '2026-12-08', weight: 88, weight_unit: 'kg' },
  { id: 2, date: '2026-12-05', weight: 192, weight_unit: 'lb' },
];

test('entryOnOrBefore: the most recent entry on or before the date', () => {
  expect(entryOnOrBefore(entries, '2026-12-08').id).toBe(3);
  expect(entryOnOrBefore(entries, '2026-12-07').id).toBe(2);
  expect(entryOnOrBefore(entries, '2026-12-05').id).toBe(2);
  expect(entryOnOrBefore(entries, '2026-12-31').id).toBe(3);
});

test('entryOnOrBefore: null when every entry is later or there are none', () => {
  expect(entryOnOrBefore(entries, '2026-11-30')).toBeNull();
  expect(entryOnOrBefore([], '2026-12-08')).toBeNull();
  expect(entryOnOrBefore(null, '2026-12-08')).toBeNull();
});

test('utcDateKey: the UTC calendar date', () => {
  const { utcDateKey } = require('../bodyWeight');
  expect(utcDateKey(new Date('2026-12-08T23:30:00Z'))).toBe('2026-12-08');
  expect(utcDateKey(new Date('2026-12-09T00:30:00Z'))).toBe('2026-12-09');
});
