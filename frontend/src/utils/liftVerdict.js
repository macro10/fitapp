// Lift verdict (goal-scopes spec, "Verdict rules"): the h1 and subline of the exercise page, from the best set of
// each session in the chart range shown, first session against the latest. Pure: all wording lives here.
// A point (oldest first): { x: workout day, reps, weight: logged or added weight (lb), load: what Est. 1RM counts
// (lb; a Bodyweight Exercise's share of the Body Weight Used + added) }; cardio: { x, distance (km) }.
import { toDateKey } from './bodyWeight';
import { dayNumber } from './chartRange';
import { convertDistance } from './finishSummary';
import { formatShortDate, parseDay } from './formatDate';
import { loggedWeight, setLoad } from './setLoad';
import { convertWeight, formatWeight, formatWeightNumber } from './weight';

const STEADY_PERCENT = 1;
const YEAR_AFTER_DAYS = 330; // an older month reads with its year: "Aug 2025"

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Est. 1RM (Epley). Only to rank and compare sets here, so more than 12 reps count as 12. */
const e1rm = (load, reps) => (reps === 1 ? load : load * (1 + Math.min(reps, 12) / 30));

/** Whether a set has a real Est. 1RM: up to 12 reps with some load. */
const hasE1rm = (set) => set.reps <= 12 && set.load > 0;

/** Whether set `a` beats `b`: Est. 1RM, then reps (sets without any load). */
const beats = (a, b) => {
  const [ea, eb] = [e1rm(a.load, a.reps), e1rm(b.load, b.reps)];
  return ea !== eb ? ea > eb : a.reps > b.reps;
};

/** From the first to the latest session: "5 weeks" up to 12, then "6 months", then "3 years". */
export function spanWords(firstDay, lastDay) {
  const days = dayNumber(lastDay) - dayNumber(firstDay);
  const weeks = Math.max(1, Math.round(days / 7));
  if (weeks <= 12) return plural(weeks, 'week');
  const months = Math.round(days / 30.44);
  return months < 24 ? plural(months, 'month') : plural(Math.round(months / 12), 'year');
}

/** The best set of a history session as a point; null without a set. */
export function sessionBestSet(session, exercise = null) {
  const x = session?.workout_day || String(session?.date || '').slice(0, 10);
  let best = null;
  (session?.reps_per_set || []).forEach((r, i) => {
    const reps = Number(r);
    if (!(reps > 0)) return;
    const set = { x, weight: convertWeight(loggedWeight(session, i) ?? 0, session.weight_unit, 'lb'), load: setLoad(exercise, session, i), reps };
    if (!best || beats(set, best)) best = set;
  });
  return best;
}

/** A chart point label: "170 × 8" (Weight Unit, no unit word). */
export const bestSetLabel = (point, unit = 'lb') => `${formatWeightNumber(point.weight, unit, 'lb')} × ${point.reps}`;

const percentChange = (from, to) => (from > 0 ? ((to - from) / from) * 100 : null);
const steady = (span) => `Holding steady for ${span}`;
const moved = (up, amount, span) => `${up ? 'Up' : 'Down'} ${amount} in ${span}`;
const distanceText = (km, unit) => `${Number(convertDistance(km, 'km', unit).toFixed(2))} ${unit}`;

function strengthTitle(first, last, span, unit, bodyweight) {
  const sameAdded = Math.abs(last.weight - first.weight) < 0.05;
  if (bodyweight && sameAdded) {
    const reps = last.reps - first.reps;
    return reps === 0 ? steady(span) : moved(reps > 0, plural(Math.abs(reps), 'rep'), span);
  }
  if (!bodyweight && (!hasE1rm(first) || !hasE1rm(last))) {
    // nothing to estimate from: the best sets themselves, reps at the same weight, else the weight
    if (!sameAdded) return moved(last.weight > first.weight, formatWeight(Math.abs(last.weight - first.weight), unit, 'lb'), span);
    const reps = last.reps - first.reps;
    return reps === 0 ? steady(span) : moved(reps > 0, plural(Math.abs(reps), 'rep'), span);
  }
  const percent = percentChange(e1rm(first.load, first.reps), e1rm(last.load, last.reps));
  if (percent !== null && Math.abs(percent) <= STEADY_PERCENT) return steady(span);
  // the real weight when it says it all (same reps), or when there is nothing to take a percent of
  if (percent === null || (!bodyweight && last.reps === first.reps)) {
    if (sameAdded) return steady(span);
    return moved(last.weight > first.weight, formatWeight(Math.abs(last.weight - first.weight), unit, 'lb'), span);
  }
  return moved(percent > 0, `${Math.round(Math.abs(percent))}%`, span);
}

function cardioTitle(first, last, span, unit) {
  const percent = percentChange(first.distance, last.distance);
  if (percent !== null && Math.abs(percent) <= STEADY_PERCENT) return steady(span);
  return moved(last.distance > first.distance, distanceText(Math.abs(last.distance - first.distance), unit), span);
}

function bestSetText(point, unit, bodyweight) {
  const weight = formatWeight(point.weight, unit, 'lb');
  if (!bodyweight) return `${weight} × ${point.reps}`;
  return point.weight > 0 ? `BW + ${weight} × ${point.reps}` : plural(point.reps, 'rep');
}

/**
 * { title, subline } for the points in the range; null when there is nothing to say (never done).
 * kind: strength | bodyweight | cardio. lastDay: the latest session ever, for a range without one.
 */
export function liftVerdict(points, { kind = 'strength', unit = 'lb', distanceUnit = 'km', lastDay = null, today = toDateKey() } = {}) {
  const cardio = kind === 'cardio';
  const bodyweight = kind === 'bodyweight';
  const shown = (points || []).filter((p) => (cardio ? Number(p.distance) > 0 : p.reps > 0))
    .map((p) => (cardio ? { ...p, distance: Number(p.distance) } : p));
  if (shown.length === 0) {
    if (!lastDay) return null;
    const old = dayNumber(today) - dayNumber(lastDay) > YEAR_AFTER_DAYS;
    const month = parseDay(lastDay).toLocaleDateString('en-US', old ? { month: 'short', year: 'numeric' } : { month: 'short' });
    return { title: `Not done since ${month}`, subline: null };
  }
  const first = shown[0];
  const last = shown[shown.length - 1];
  const best = shown.reduce((top, p) => ((cardio ? p.distance >= top.distance : !beats(top, p)) ? p : top));
  const when = formatShortDate(best.x, parseDay(today));
  const subline = cardio
    ? `Longest ${distanceText(best.distance, distanceUnit)} · ${when}`
    : `Best set ${bestSetText(best, unit, bodyweight)} · ${when}`;
  if (shown.length === 1) return { title: 'First session logged', subline };
  const span = spanWords(first.x, last.x);
  const title = cardio ? cardioTitle(first, last, span, distanceUnit) : strengthTitle(first, last, span, unit, bodyweight);
  return { title, subline };
}

/**
 * The exercise page's chart of real sets: one point per session = its best set. Strength: the set's weight.
 * Bodyweight: reps while the added weight stays the same in the `shown` range, else the load.
 * `points` as for liftVerdict (lb); the answer is in the Weight Unit, each point with its dot label, its
 * spoken words (screen readers) and its short text while `held` ("BW + 25 lb × 8").
 */
export function bestSetChart(points, shown, { bodyweight = false, unit = 'lb' } = {}) {
  const byReps = bodyweight && shown.every((p) => Math.abs(p.weight - shown[0].weight) < 0.05);
  const weightOf = (p) => (bodyweight ? p.load || p.weight : p.weight);
  const added = (p) => formatWeight(p.weight, unit, 'lb');
  const label = (p) => {
    if (!bodyweight) return bestSetLabel(p, unit);
    return p.weight > 0 ? `BW + ${bestSetLabel(p, unit)}` : `BW × ${p.reps}`;
  };
  const spoken = (p) => {
    if (!bodyweight) return `${added(p)} × ${p.reps}`;
    return p.weight > 0 ? `body weight + ${added(p)} × ${p.reps}` : `${p.reps} ${p.reps === 1 ? 'rep' : 'reps'}`;
  };
  return {
    data: points.map((p) => ({
      workout_day: p.x,
      value: byReps ? p.reps : convertWeight(weightOf(p), 'lb', unit),
      label: label(p),
      spoken: spoken(p),
      held: bestSetText(p, unit, bodyweight),
    })),
    label: byReps ? 'Reps' : bodyweight ? 'Load' : 'Best set',
    unit: byReps ? 'reps' : unit,
    formatValue: byReps ? (v) => `${v} reps` : (v) => formatWeight(v, unit),
  };
}
