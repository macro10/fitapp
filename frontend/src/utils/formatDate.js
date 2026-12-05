const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Date-only strings ("2026-11-28") are parsed as local dates; `new Date()` would
// treat them as UTC midnight and shift them a day back in western timezones.
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

function parse(isoDateString) {
  const m = DATE_ONLY.exec(isoDateString);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return new Date(isoDateString);
}

/**
 * Compact date for history lists: "Nov 28" for the current year,
 * "Nov 28, 2025" for any other year. Returns '' for missing/invalid input.
 */
export function formatShortDate(isoDateString, now = new Date()) {
  if (!isoDateString) return '';
  const d = parse(isoDateString);
  if (Number.isNaN(d.getTime())) return '';
  const base = `${MONTHS[d.getMonth()]} ${d.getDate()}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base}, ${d.getFullYear()}`;
}

/**
 * Full date + time for a saved workout: "Thu, Dec 3, 2026 · 6:30 PM", in the
 * America/New_York zone the Home list uses. '' for missing/invalid input.
 */
export function formatWorkoutDateTime(isoString, timeZone = 'America/New_York') {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  const day = d.toLocaleDateString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone,
  });
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone });
  return `${day} · ${time}`;
}
