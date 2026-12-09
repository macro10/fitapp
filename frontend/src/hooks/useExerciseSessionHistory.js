import { useState, useEffect } from 'react';
import { getExerciseHistory } from '../api';
import { formatShortDate } from '../utils/formatDate';
import { formatCardioLine, isCardioEntry } from '../utils/cardio';
import { formatWeightNumber, normalizeUnit } from '../utils/weight';
import { loggedWeight } from '../utils/setLoad';

/**
 * One-line summary of a past session: "Last: 10/8/8 @ 135 · Nov 28".
 * Mixed weights show as a range ("@ 95–135"). A cardio session reads
 * "Last: 30:00 · 3.1 mi · 9:40/mi · Nov 28". Returns null when there is no session.
 */
export function formatLastSession(session, now = new Date(), unit = 'lb') {
  const formatWeight = (w) => formatWeightNumber(w, unit, normalizeUnit(session?.weight_unit));
  if (isCardioEntry(session)) {
    const line = formatCardioLine(session);
    if (!line) return null;
    const date = formatShortDate(session.date, now);
    return `Last: ${line}${date ? ` · ${date}` : ''}`;
  }
  const reps = (session?.reps_per_set || []).filter((r) => Number.isFinite(Number(r)) && r !== null);
  if (reps.length === 0) return null;
  const weights = (session.weights_per_set || [])
    .map((_, i) => loggedWeight(session, i))
    .filter((w) => w !== null);
  let weightPart = '';
  if (weights.length) {
    const lo = Math.min(...weights);
    const hi = Math.max(...weights);
    weightPart = lo === hi ? ` @ ${formatWeight(hi)}` : ` @ ${formatWeight(lo)}–${formatWeight(hi)}`;
  }
  const date = formatShortDate(session.date, now);
  const datePart = date ? ` · ${date}` : '';
  return `Last: ${reps.join('/')}${weightPart}${datePart}`;
}

/**
 * Fetches the user's past sessions of one exercise (newest first).
 * Failures leave sessions empty and set `error`; `loading` is true until the fetch settles.
 */
const useExerciseSessionHistory = (exerciseId) => {
  // Sessions are tagged with the id they were fetched for, so a switch to another
  // exercise never shows the previous exercise's history, even for one render.
  const [state, setState] = useState({ exerciseId: null, sessions: [], error: false });

  useEffect(() => {
    if (exerciseId === null || exerciseId === undefined) return undefined;
    let cancelled = false;
    getExerciseHistory(exerciseId)
      .then((data) => {
        if (!cancelled) setState({ exerciseId, sessions: Array.isArray(data) ? data : [], error: false });
      })
      .catch(() => {
        if (!cancelled) setState({ exerciseId, sessions: [], error: true });
      });
    return () => {
      cancelled = true;
    };
  }, [exerciseId]);

  const current = exerciseId != null && state.exerciseId === exerciseId;
  const sessions = current ? state.sessions : [];
  return {
    sessions,
    loading: exerciseId != null && !current,
    error: current && state.error,
    lastSessionLine: formatLastSession(sessions[0]),
  };
};

export default useExerciseSessionHistory;
