import { formatDayLabel, wheelParts } from '../bodyWeight';

test('formatDayLabel: Today, Yesterday, weekday + short date, year when not this year', () => {
  expect(formatDayLabel('2026-12-08', '2026-12-08')).toBe('Today');
  expect(formatDayLabel('2026-12-07', '2026-12-08')).toBe('Yesterday');
  expect(formatDayLabel('2026-12-01', '2026-12-08')).toBe('Tue, Dec 1');
  expect(formatDayLabel('2025-12-31', '2026-12-08')).toBe('Wed, Dec 31, 2025');
});

test('wheelParts: splits to whole + tenth, clamps to the unit range, starts at the default', () => {
  expect(wheelParts('181.4', 'lb')).toEqual({ whole: 181, tenth: 4 });
  expect(wheelParts('81.65', 'kg')).toEqual({ whole: 81, tenth: 7 });
  expect(wheelParts('', 'lb')).toEqual({ whole: 160, tenth: 0 });
  expect(wheelParts('5', 'kg')).toEqual({ whole: 20, tenth: 0 });
  expect(wheelParts('9999', 'lb')).toEqual({ whole: 600, tenth: 9 });
});
