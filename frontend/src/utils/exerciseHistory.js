import { formatShortDate } from './formatDate';
import { formatVolume, formatWeightNumber, normalizeUnit } from './weight';
import { formatSetWeight, loggedWeight, rowVolume } from './setLoad';
import { formatCardioLine, formatDistance, formatDuration, formatPace, isCardioEntry } from './cardio';

export const HISTORY_ROW_LIMIT = 20;

const toNumber = (v) => (v === null || v === undefined || v === '' ? NaN : Number(v));

/**
 * { reps, weight, index } per set (weight as logged); sets without valid reps are dropped,
 * missing weight = null.
 */
export function sessionSets(session) {
  const reps = session?.reps_per_set || [];
  return reps
    .map((r, index) => ({ reps: toNumber(r), weight: loggedWeight(session, index), index }))
    .filter((s) => Number.isFinite(s.reps));
}

/** Max weight lifted in the session, or null when no weight was recorded. */
export function topSetWeight(session) {
  const weights = sessionSets(session).map((s) => s.weight).filter((w) => w !== null);
  return weights.length ? Math.max(...weights) : null;
}

/** Σ reps × load over every set (sets without a weight count as 0), in lb. */
export function sessionVolume(session, exercise = null) {
  return rowVolume(exercise, { ...session, sets: null });
}

/**
 * Table row for one past session. A cardio session (it has a duration) gets
 * { cardio: true, duration, distance, pace } ('—' for a missing distance/pace); its sets column
 * (for a table mixing kinds) is the cardio line, with no top set or volume.
 */
export function formatHistoryRow(session, now = new Date(), unit = 'lb', exercise = null) {
  if (isCardioEntry(session)) {
    const pace = formatPace(session.duration_sec, session.distance, session.distance_unit);
    return {
      id: session?.id,
      date: formatShortDate(session?.workout_day, now),
      cardio: true,
      duration: formatDuration(session.duration_sec) || '—',
      distance: pace ? `${formatDistance(session.distance)} ${session.distance_unit}` : '—',
      pace: pace || '—',
      sets: formatCardioLine(session),
      topSet: '—',
      volume: '—',
    };
  }
  const top = topSetWeight(session);
  const from = normalizeUnit(session?.weight_unit);
  const sets = sessionSets(session);
  const bw = sets.length > 0 && formatSetWeight(exercise, session, sets[0].index, unit).startsWith('BW');
  const topIndex = bw ? sets.reduce((best, s) => ((s.weight ?? 0) > (sets[best]?.weight ?? 0) ? sets.indexOf(s) : best), 0) : -1;
  return {
    id: session?.id,
    date: formatShortDate(session?.workout_day, now),
    sets: sessionSets(session)
      .map((s) => (s.weight === null && !bw ? String(s.reps) : `${s.reps}@${formatSetWeight(exercise, session, s.index, unit, { label: false })}`))
      .join(', '),
    topSet: bw
      ? formatSetWeight(exercise, session, sets[topIndex].index, unit, { label: false })
      : top === null ? '—' : formatWeightNumber(top, unit, from),
    volume: formatVolume(sessionVolume(session, exercise), unit, { style: 'full' }),
  };
}

/** Rows for the history table: input is newest first; capped at HISTORY_ROW_LIMIT. */
export function formatHistoryRows(sessions, now = new Date(), unit = 'lb', exercise = null) {
  return (Array.isArray(sessions) ? sessions : [])
    .slice(0, HISTORY_ROW_LIMIT)
    .map((s) => formatHistoryRow(s, now, unit, exercise));
}
