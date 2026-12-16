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

/**
 * Time a workout was saved, in the viewer's zone: "6:30 PM". '' when that moment falls on another
 * date here than its Workout Day (done in another zone): the time would contradict the day.
 */
export function formatWorkoutTime(workout) {
  const day = parseDay(workout?.workout_day);
  const at = new Date(workout?.date);
  if (Number.isNaN(at.getTime()) || at.toDateString() !== day.toDateString()) return '';
  return at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

/** A saved workout's Workout Day, with its time when known: "Thu, Dec 3, 2026 · 6:30 PM". '' without a day. */
export function formatWorkoutDateTime(workout) {
  const d = parseDay(workout?.workout_day);
  if (Number.isNaN(d.getTime())) return '';
  const day = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  return [day, formatWorkoutTime(workout)].filter(Boolean).join(' · ');
}
