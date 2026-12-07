import { formatCardioLine, formatDuration, formatPace, isCardio, isCardioEntry } from '../cardio';

describe('cardio helpers', () => {
  test('isCardio follows the exercise category', () => {
    expect(isCardio({ category: 'cardio' })).toBe(true);
    expect(isCardio({ category: 'strength' })).toBe(false);
    expect(isCardio({ category: 'plyometrics' })).toBe(false);
    expect(isCardio(undefined)).toBe(false);
  });

  test('isCardioEntry: has a duration', () => {
    expect(isCardioEntry({ duration_sec: 60 })).toBe(true);
    expect(isCardioEntry({ sets: 3, reps_per_set: [1, 2, 3] })).toBe(false);
  });

  test('formatDuration', () => {
    expect(formatDuration(1800)).toBe('30:00');
    expect(formatDuration(545)).toBe('9:05');
    expect(formatDuration(3900)).toBe('1:05:00');
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(null)).toBe('');
  });

  test('formatPace', () => {
    expect(formatPace(1800, 3.1, 'mi')).toBe('9:41/mi');
    expect(formatPace(1500, 5, 'km')).toBe('5:00/km');
    expect(formatPace(7200, 0.5, 'mi')).toBe('4:00:00/mi');
    expect(formatPace(1800, null, 'mi')).toBe('');
    expect(formatPace(1800, 0, 'mi')).toBe('');
  });

  test('formatCardioLine with and without distance, and with hours', () => {
    expect(formatCardioLine({ duration_sec: 1740, distance: 3, distance_unit: 'mi' })).toBe('29:00 · 3 mi · 9:40/mi');
    expect(formatCardioLine({ duration_sec: 1800, distance: '3.10', distance_unit: 'mi' })).toBe('30:00 · 3.1 mi · 9:41/mi');
    expect(formatCardioLine({ duration_sec: 1800, distance: null, distance_unit: null })).toBe('30:00');
    expect(formatCardioLine({ duration_sec: 3900, distance: 10, distance_unit: 'km' })).toBe('1:05:00 · 10 km · 6:30/km');
  });
});

test('parseDuration', () => {
  const { parseDuration } = require('../cardio');
  expect(parseDuration('30')).toBe(1800);
  expect(parseDuration('29:30')).toBe(1770);
  expect(parseDuration('1:05:00')).toBe(3900);
  expect(parseDuration('5:75')).toBeNull();
  expect(parseDuration('abc')).toBeNull();
  expect(parseDuration('')).toBeNull();
});
