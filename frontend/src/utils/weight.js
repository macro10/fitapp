// The one place that converts and formats weights and volumes (Weight Unit: lb | kg).
// Weights are stored in the unit they were entered in (ADR 0002); volume totals from the API
// (`total_volume`, analytics) are in lb. Callers pass the unit to show: the user's preference
// (`useWeightUnit()`), and the unit a value was entered in as `from`.

export const WEIGHT_UNITS = ['lb', 'kg'];
export const DEFAULT_WEIGHT_UNIT = 'lb';
export const KG_PER_LB = 0.45359237;

/** 'kg' stays 'kg'; anything else (incl. missing) is lb. */
export function normalizeUnit(unit) {
  return unit === 'kg' ? 'kg' : 'lb';
}

const toNumber = (v) => (typeof v === 'string' && v.trim() === '' ? NaN : Number(v));

/** `value` converted from `from` to `to` (unrounded); NaN if not a number. */
export function convertWeight(value, from = DEFAULT_WEIGHT_UNIT, to = DEFAULT_WEIGHT_UNIT) {
  const n = toNumber(value);
  if (!Number.isFinite(n) || value === null) return NaN;
  const a = normalizeUnit(from);
  const b = normalizeUnit(to);
  if (a === b) return n;
  return a === 'lb' ? n * KG_PER_LB : n / KG_PER_LB;
}

/** Rounded to 0.1. */
export function roundWeight(value) {
  return Math.round(Number(value) * 10) / 10;
}

/**
 * Weight number for display, to 0.1 with trailing zeros trimmed (135 → "135", 61.25 → "61.3");
 * converted from `from` into `unit` first. '' when not a number.
 */
export function formatWeightNumber(value, unit = DEFAULT_WEIGHT_UNIT, from = unit) {
  const n = convertWeight(value, from, unit);
  if (!Number.isFinite(n)) return '';
  return String(roundWeight(n) + 0); // + 0 turns -0 into 0
}

/** "135 lb" — formatWeightNumber plus the unit label; '' when not a number. */
export function formatWeight(value, unit = DEFAULT_WEIGHT_UNIT, from = unit) {
  const s = formatWeightNumber(value, unit, from);
  return s ? `${s} ${normalizeUnit(unit)}` : '';
}

/** "Weight (lb)". */
export function weightFieldLabel(unit = DEFAULT_WEIGHT_UNIT) {
  return `Weight (${normalizeUnit(unit)})`;
}

/**
 * Volume for display, converted from `from` (default lb, the API's unit) into `unit`.
 * Styles:
 * - 'short' (default): 14000 → "14.0k", 950 → "950"
 * - 'full': 14000 → "14,000" (`digits` max decimals); at or above `compactFrom` → compact ("120K")
 * - 'k': always thousands, `digits` decimals (1460 → "1.5k"; digits 0 → "1k")
 * `label: true` appends the unit ("14.0k lb"). 'full' formats for `locale` (default 'en-US'; null = browser's).
 */
export function formatVolume(volume, unit = DEFAULT_WEIGHT_UNIT, options = {}) {
  const { from = DEFAULT_WEIGHT_UNIT, style = 'short', label = false, compactFrom = Infinity, digits = 1 } = options;
  const v = convertWeight(Number(volume) || 0, from, unit);
  const locale = 'locale' in options ? options.locale ?? undefined : 'en-US';
  let text;
  if (style === 'k') {
    text = `${(v / 1000).toFixed(digits)}k`;
  } else if (style === 'full') {
    text = v >= compactFrom
      ? new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(v)
      : v.toLocaleString(locale, { maximumFractionDigits: digits });
  } else {
    text = v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}`;
  }
  return label ? `${text} ${normalizeUnit(unit)}` : text;
}

/**
 * Full volume for detail pages (workout page, finish summary, history sheet): whole number with
 * thousands separator and unit, converted from `from` (default lb): 11240 → "11,240 lb".
 * Cards and charts keep the short formatVolume ("11.2k").
 */
export function formatVolumeFull(volume, unit = DEFAULT_WEIGHT_UNIT, { from = DEFAULT_WEIGHT_UNIT } = {}) {
  return formatVolume(volume, unit, { from, style: 'full', digits: 0, label: true });
}

/** `value` snapped to the nearest multiple of `step`, clamped to [min, max]; null if not a number. */
export function snapToStep(value, step, { min = 0, max = Infinity } = {}) {
  const n = toNumber(value);
  if (!Number.isFinite(n) || value === null) return null;
  const snapped = Math.round(n / step) * step;
  // trim float noise (e.g. 1.25 × 49 = 61.25000000000001)
  return Math.min(Math.max(Math.round(snapped * 1000) / 1000, min), max);
}

/** The other Weight Unit: lb ↔ kg. */
export function otherUnit(unit = DEFAULT_WEIGHT_UNIT) {
  return normalizeUnit(unit) === 'kg' ? 'lb' : 'kg';
}

/** `value` (in `unit`) in the other unit, as a hint: 100 kg → "≈ 220.5 lb"; '' for no or zero weight. */
export function formatOtherUnitHint(value, unit = DEFAULT_WEIGHT_UNIT) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return '';
  return `≈ ${formatWeight(n, otherUnit(unit), normalizeUnit(unit))}`;
}
