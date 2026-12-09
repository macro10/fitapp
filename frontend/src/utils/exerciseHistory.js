import { formatShortDate } from './formatDate';
import { formatVolume, formatWeightNumber } from './weight';
import { formatCardioLine, formatDistance, formatDuration, formatPace, isCardioEntry } from './cardio';

export const HISTORY_ROW_LIMIT = 20;

const toNumber = (v) => (v === null || v === undefined || v === '' ? NaN : Number(v));

/** Pairs of { reps, weight } per set; sets without valid reps are dropped, missing weight = null. */
export function sessionSets(session) {
  const reps = session?.reps_per_set || [];
  const weights = session?.weights_per_set || [];
  return reps
    .map((r, i) => ({ reps: toNumber(r), weight: toNumber(weights[i]) }))
    .filter((s) => Number.isFinite(s.reps))
    .map((s) => ({ reps: s.reps, weight: Number.isFinite(s.weight) ? s.weight : null }));
}

/** Max weight lifted in the session, or null when no weight was recorded. */
export function topSetWeight(session) {
  const weights = sessionSets(session).map((s) => s.weight).filter((w) => w !== null);
  return weights.length ? Math.max(...weights) : null;
}

/** Σ reps × weight (sets without a weight count as 0). */
export function sessionVolume(session) {
  return sessionSets(session).reduce((sum, s) => sum + s.reps * (s.weight ?? 0), 0);
}

/**
 * Table row for one past session. A cardio session (it has a duration) gets
 * { cardio: true, duration, distance, pace } ('—' for a missing distance/pace); its sets column
 * (for a table mixing kinds) is the cardio line, with no top set or volume.
 */
export function formatHistoryRow(session, now = new Date(), unit = 'lb') {
  if (isCardioEntry(session)) {
    const pace = formatPace(session.duration_sec, session.distance, session.distance_unit);
    return {
      id: session?.id,
      date: formatShortDate(session?.date, now),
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
  return {
    id: session?.id,
    date: formatShortDate(session?.date, now),
    sets: sessionSets(session)
      .map((s) => (s.weight === null ? String(s.reps) : `${s.reps}@${formatWeightNumber(s.weight, unit)}`))
      .join(', '),
    topSet: top === null ? '—' : formatWeightNumber(top, unit),
    volume: formatVolume(sessionVolume(session), unit, { style: 'full' }),
  };
}

/** Rows for the history table: input is newest first; capped at HISTORY_ROW_LIMIT. */
export function formatHistoryRows(sessions, now = new Date(), unit = 'lb') {
  return (Array.isArray(sessions) ? sessions : [])
    .slice(0, HISTORY_ROW_LIMIT)
    .map((s) => formatHistoryRow(s, now, unit));
}
