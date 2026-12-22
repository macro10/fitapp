// Chart ranges and long gaps for a per-session chart (exercise detail). Dates are local day keys ("2026-12-22").
export const CHART_RANGES = [
  { key: "6m", label: "6M", months: 6, name: "last 6 months" },
  { key: "1y", label: "1Y", months: 12, name: "last year" },
  { key: "all", label: "All", months: null, name: "all time" },
];
export const DEFAULT_RANGE = "6m";
export const LONG_GAP_DAYS = 56; // 8 weeks

const pad = (n) => String(n).padStart(2, "0");

/** First day key of a range ending today; "" = no start. Compared as text, so "06-31" needs no clamping. */
export function rangeStart(today, months) {
  if (months == null) return "";
  const [y, m, d] = today.split("-").map(Number);
  const t = y * 12 + (m - 1) - months;
  return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}-${pad(d)}`;
}

const rangeOf = (key) => CHART_RANGES.find((r) => r.key === key) || CHART_RANGES[0];

export function pointsInRange(points, key, today) {
  const start = rangeStart(today, rangeOf(key).months);
  return points.filter((p) => p.x >= start);
}

/** The wanted range, or the smallest wider one that has points (a lift last done a year ago still shows a chart). */
export function usableRange(points, wanted, today) {
  const from = CHART_RANGES.indexOf(rangeOf(wanted));
  const found = CHART_RANGES.slice(from).find((r) => pointsInRange(points, r.key, today).length > 0);
  return (found || rangeOf(wanted)).key;
}

export const rangeName = (key) => rangeOf(key).name;

/** A day key as a day count (and back): the x of a time axis, free of time zones. */
export const dayNumber = (key) => {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
};
export const dayKey = (number) => new Date(number * 86400000).toISOString().slice(0, 10);

/** Up to `count` evenly spread day ticks from the first to the last day. */
export function dayTicks(first, last, count = 4) {
  if (last <= first) return [first];
  const ticks = Array.from({ length: count }, (_, i) => Math.round(first + ((last - first) * i) / (count - 1)));
  return [...new Set(ticks)];
}

/** "8 wk"-free on purpose: months up to two years, then years. `long` spells it out for screen readers. */
export function gapLabel(days, long = false) {
  const months = Math.max(1, Math.round(days / 30.44));
  if (months < 24) return long ? `${months} ${months === 1 ? "month" : "months"}` : `${months} mo`;
  const years = Math.round(months / 12);
  return long ? `${years} years` : `${years} yr`;
}

/** Neighbouring points 8+ weeks apart: [{ from, to (indexes), days }]. */
export function longGaps(points, minDays = LONG_GAP_DAYS) {
  const gaps = [];
  for (let i = 1; i < points.length; i += 1) {
    const days = dayNumber(points[i].x) - dayNumber(points[i - 1].x);
    if (days >= minDays) gaps.push({ from: i - 1, to: i, days });
  }
  return gaps;
}
