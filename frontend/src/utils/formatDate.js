const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Date-only strings ("2026-11-28") are parsed as local dates; `new Date()` would
// treat them as UTC midnight and shift them a day back in western timezones.
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A date-only string or timestamp as a Date (local midnight for a date-only string). */
export function parseDay(isoDateString) {
  const m = DATE_ONLY.exec(isoDateString);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return new Date(isoDateString ?? NaN);
}

/**
 * Compact date for history lists: "Nov 28" for the current year,
 * "Nov 28, 2025" for any other year. Returns '' for missing/invalid input.
 */
export function formatShortDate(isoDateString, now = new Date()) {
  if (!isoDateString) return '';
  const d = parseDay(isoDateString);
  if (Number.isNaN(d.getTime())) return '';
  const base = `${MONTHS[d.getMonth()]} ${d.getDate()}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base}, ${d.getFullYear()}`;
}

/** A month "2027-03" as "March", with the year when it isn't this one: "March 2027". */
export function formatMonth(yearMonth, now = new Date()) {
  const d = parseDay(`${yearMonth}-01`);
  const month = d.toLocaleDateString('en-US', { month: 'long' });
  return d.getFullYear() === now.getFullYear() ? month : `${month} ${d.getFullYear()}`;
}

/** A saved workout's Workout Day without a time: "Thu, Dec 24", with the year when it isn't this one. '' without a day. */
export function formatWorkoutDay(workout, now = new Date()) {
  const d = parseDay(workout?.workout_day);
  if (Number.isNaN(d.getTime())) return '';
  const year = d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' };
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...year });
}
