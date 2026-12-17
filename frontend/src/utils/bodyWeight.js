// Body Weight Entry helpers. Entries are { id, date: 'YYYY-MM-DD', weight, weight_unit }, stored in the
// unit entered (ADR 0002); everything here returns values in the display `unit`.
import { getKept, setKept } from "./keptPages";
import { convertWeight, roundWeight } from './weight';
import { formatShortDate } from './formatDate';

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

/** The most recent entry dated on or before `dateKey` ('YYYY-MM-DD'); null when none. */
export function entryOnOrBefore(entries, dateKey) {
  return sortNewestFirst(entries || []).find((e) => e.date <= dateKey) ?? null;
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

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Date pill label: "Today", "Yesterday", else "Tue, Dec 1" (year added when it isn't today's). */
export function formatDayLabel(dateKey, today = toDateKey()) {
  if (dateKey === today) return 'Today';
  if (dateKey === daysBefore(today, 1)) return 'Yesterday';
  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  if (Number.isNaN(date.getTime())) return '';
  const [ty, tm, td] = today.split('-').map(Number);
  return `${WEEKDAYS[date.getDay()]}, ${formatShortDate(dateKey, new Date(ty, tm - 1, td))}`;
}

/** Whole-number range the body weight wheel offers per unit, and where it starts with no entries. */
export const WHEEL_RANGE = {
  lb: { min: 50, max: 600, start: 160 },
  kg: { min: 20, max: 300, start: 70 },
};

/** A weight split for the wheels: { whole, tenth }, clamped into the unit's wheel range. */
export function wheelParts(weight, unit) {
  const { min, max, start } = WHEEL_RANGE[unit] ?? WHEEL_RANGE.lb;
  const n = Number(weight);
  const value = weight === '' || weight == null || !Number.isFinite(n) ? start : n;
  const tenths = Math.min(max * 10 + 9, Math.max(min * 10, Math.round(value * 10)));
  return { whole: Math.floor(tenths / 10), tenth: tenths % 10 };
}

export const BODY_WEIGHT_KEY = "body-weight"; // kept page: all entries, newest first

/** Entries with `entry` put in (replacing any on its date), newest first. */
export const upsertEntry = (entries, entry) =>
  sortNewestFirst([...entries.filter((e) => e.date !== entry.date && e.id !== entry.id), entry]);

/** A weigh-in saved elsewhere, so the kept page (and what it prefills) has it too. */
export function keepBodyWeight(entry) {
  const entries = getKept(BODY_WEIGHT_KEY);
  if (entries) setKept(BODY_WEIGHT_KEY, upsertEntry(entries, entry));
}
