// Rows and chart metrics for ui/session-history (the one dated-list look: logger history sheet,
// exercise detail sessions, ...). Units are glued to their numbers with a no-break space.
import { convertWeight, formatVolumeFull, formatWeight, normalizeUnit } from './weight';
import { formatSetWeight, loggedWeight, setLoad } from './setLoad';
import { formatCardioLine, formatDistance, isCardioEntry } from './cardio';
import { sessionSets, sessionVolume } from './exerciseHistory';

const NBSP = '\u00a0';
const KM_PER_MI = 1.609344;

/** "120 lb" -> "120\u00a0lb", for every weight/distance unit in `text`. */
export const glueUnits = (text) => String(text ?? '')
  .replace(/ (lb|kg|mi|km|\/mi|\/km)\b/g, `${NBSP}$1`)
  .replace(/BW \+ /g, `BW${NBSP}+${NBSP}`);

/**
 * Sets grouped by weight: "12 · 10 · 10 · 11 @ 120 lb"; consecutive sets of one weight form a group,
 * the unit stays on the last group only ("6 @ 120 · 12 · 11 · 12 @ 100 lb"). Bodyweight "@ BW + 25 lb";
 * a weight in another unit than the preference keeps both ("@ 100 kg (220.5 lb)").
 */
export function formatSetsByWeight(session, unit = 'lb', exercise = null) {
  const groups = [];
  for (const set of sessionSets(session)) {
    const key = formatSetWeight(exercise, session, set.index, unit, { other: true });
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.reps.push(set.reps);
    else groups.push({ key, index: set.index, reps: [set.reps] });
  }
  const weighted = (g) => Boolean(g.key) && (Boolean(loggedWeight(session, g.index)) || g.key.startsWith('BW'));
  const anyWeighted = groups.some(weighted);
  // the unit is dropped from earlier groups only when the last group says it
  const lastKey = groups.length ? groups[groups.length - 1].key : '';
  const unitAtEnd = weighted(groups[groups.length - 1] || { key: '' }) && / (lb|kg)\)?$/.test(lastKey);
  const text = groups
    .map((g, i) => {
      const lastGroup = i === groups.length - 1;
      if (!weighted(g)) return anyWeighted ? `${g.reps.join(' · ')} @ 0${lastGroup ? ` ${normalizeUnit(unit)}` : ''}` : g.reps.join(' · ');
      const shown = lastGroup || !unitAtEnd || g.key.includes('(') ? g.key : formatSetWeight(exercise, session, g.index, unit, { label: false });
      return `${g.reps.join(' · ')} @ ${shown}`;
    })
    .join(' · ');
  return glueUnits(text);
}

/** Heaviest set in `unit` (bodyweight: its load, body weight included), null when none. */
function topSet(session, unit, exercise) {
  const sets = sessionSets(session);
  const bw = sets.length > 0 && formatSetWeight(exercise, session, sets[0].index, unit).startsWith('BW');
  const loads = sets
    .map((s) => (bw ? convertWeight(setLoad(exercise, session, s.index), 'lb', unit) : s.weight === null ? NaN : convertWeight(s.weight, session.weight_unit, unit)))
    .filter((w) => Number.isFinite(w) && w > 0);
  return loads.length ? Math.max(...loads) : null;
}

const prKindsOf = (prs, workoutId) => (prs || []).filter((p) => p.workout_id === workoutId).map((p) => p.kind);

/** Strength sessions (newest first) -> SessionHistory rows; metrics top (unit) and volume (unit). */
export function strengthRows(sessions, unit = 'lb', exercise = null, prs = []) {
  return (sessions || []).map((s) => ({
    id: s.id,
    date: s.workout_day,
    detail: formatSetsByWeight(s, unit, exercise),
    metrics: { top: topSet(s, unit, exercise), volume: Math.round(convertWeight(sessionVolume(s, exercise), 'lb', unit)) },
    prKinds: prKindsOf(prs, s.workout_id),
  }));
}

/** Metric switch for strength rows. */
export const strengthMetrics = (unit = 'lb') => [
  { key: 'top', label: 'Top set', unit, formatValue: (v) => glueUnits(formatWeight(v, unit)) },
  { key: 'volume', label: 'Volume', unit, zero: true, formatValue: (v) => glueUnits(formatVolumeFull(v, unit, { from: unit })) },
];

/** The distance unit cardio rows chart in: the newest session's. */
export const cardioUnit = (sessions) => (sessions || []).find((s) => s.distance_unit)?.distance_unit || 'mi';

const toUnit = (distance, from, to) => (from === to ? distance : from === 'mi' ? distance * KM_PER_MI : distance / KM_PER_MI);

/** Cardio sessions -> rows: value distance as logged, detail "30:00 · 5 km · 6:00/km" (formatCardioLine), metric distance (cardioUnit). */
export function cardioRows(sessions, prs = []) {
  const unit = cardioUnit(sessions);
  return (sessions || []).filter(isCardioEntry).map((s) => {
    const distance = s.distance == null ? null : Number(s.distance);
    return {
      id: s.id,
      date: s.workout_day,
      value: distance == null ? undefined : glueUnits(`${formatDistance(distance)} ${s.distance_unit}`),
      detail: glueUnits(formatCardioLine(s)),
      metrics: { distance: distance == null ? null : Math.round(toUnit(distance, s.distance_unit, unit) * 100) / 100 },
      prKinds: prKindsOf(prs, s.workout_id),
    };
  });
}

export const cardioMetrics = (sessions) => {
  const unit = cardioUnit(sessions);
  return [{ key: 'distance', label: 'Distance', unit, zero: true, formatValue: (v) => glueUnits(`${formatDistance(v)} ${unit}`) }];
};
