import { formatShortDate } from '../formatDate';

const NOW = new Date(2026, 11, 5); // Dec 5, 2026

describe('formatShortDate', () => {
  it('drops the year for current-year dates', () => {
    expect(formatShortDate('2026-11-28', NOW)).toBe('Nov 28');
  });

  it('shows the year for other years', () => {
    expect(formatShortDate('2025-11-28', NOW)).toBe('Nov 28, 2025');
    expect(formatShortDate('2027-01-03', NOW)).toBe('Jan 3, 2027');
  });

  it('parses date-only strings as local dates (no timezone shift)', () => {
    expect(formatShortDate('2026-01-01', NOW)).toBe('Jan 1');
    expect(formatShortDate('2025-12-31', NOW)).toBe('Dec 31, 2025');
  });

  it('accepts full ISO datetimes', () => {
    const iso = new Date(2026, 2, 14, 12, 0).toISOString();
    expect(formatShortDate(iso, NOW)).toBe('Mar 14');
  });

  it('defaults "now" to the current date', () => {
    const today = new Date();
    const iso = new Date(today.getFullYear(), 5, 15).toISOString();
    expect(formatShortDate(iso)).toBe('Jun 15');
  });

  it('returns empty string for missing or invalid input', () => {
    expect(formatShortDate(undefined)).toBe('');
    expect(formatShortDate('')).toBe('');
    expect(formatShortDate('not a date')).toBe('');
  });
});

describe('formatWorkoutDay', () => {
  const { formatWorkoutDay } = require('../formatDate');
  const now = new Date(2026, 11, 24);
  test('the Workout Day without a time; the year only when it is not this one', () => {
    expect(formatWorkoutDay({ workout_day: '2026-12-24', date: '2026-12-24T23:30:00Z' }, now)).toBe('Thu, Dec 24');
    expect(formatWorkoutDay({ workout_day: '2025-12-03' }, now)).toBe('Wed, Dec 3, 2025');
    expect(formatWorkoutDay({}, now)).toBe('');
    expect(formatWorkoutDay(null, now)).toBe('');
  });
});
