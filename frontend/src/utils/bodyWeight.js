// Body Weight Entry helpers. Entries are { id, date: 'YYYY-MM-DD', weight, weight_unit }, stored in the
// unit entered (ADR 0002); everything here returns values in the display `unit`.
import { convertWeight, roundWeight } from './weight';

const pad = (n) => String(n).padStart(2, '0');

/** Local calendar date as 'YYYY-MM-DD'. */
export function toDateKey(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 'YYYY-MM-DD' `days` before `dateKey` (calendar days, DST-safe). */
export function daysBefore(dateKey, days) {
  const [y, m, d] = dateKey.split('-').map(Number);
  return toDateKey(new Date(y, m - 1, d - days));
}

/** Entries sorted newest first (date keys sort lexically). */
export function sortNewestFirst(entries) {
  return [...entries].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** An entry's weight in `unit`, unrounded. */
export function entryWeight(entry, unit) {
  return convertWeight(entry.weight, entry.weight_unit, unit);
}

/** Quick-add prefill: the latest entry converted to `unit` and rounded to 0.1; null with no entries. */
export function prefillWeight(entries, unit) {
  const [latest] = sortNewestFirst(entries);
  return latest ? roundWeight(entryWeight(latest, unit)) : null;
}

/**
 * Change vs 30 days ago in `unit` (rounded to 0.1): the latest entry minus the most recent entry
 * dated on or before 30 days before the latest entry; null when there is no such earlier entry.
 */
export function changeVs30DaysAgo(entries, unit) {
  const sorted = sortNewestFirst(entries);
  if (sorted.length < 2) return null;
  const cutoff = daysBefore(sorted[0].date, 30);
  const earlier = sorted.find((e) => e.date <= cutoff);
  if (!earlier) return null;
  return roundWeight(entryWeight(sorted[0], unit) - entryWeight(earlier, unit)) + 0;
}
