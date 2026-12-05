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
