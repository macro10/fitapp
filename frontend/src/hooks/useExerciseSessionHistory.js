import { useState, useEffect } from 'react';
import { getExerciseHistory } from '../api';
import { formatShortDate } from '../utils/formatDate';

const formatWeight = (w) => String(Number(w));

/**
 * One-line summary of a past session: "Last: 10/8/8 @ 135 · Nov 28".
 * Mixed weights show as a range ("@ 95–135"). Returns null when there is no session.
 */
export function formatLastSession(session, now = new Date()) {
  const reps = (session?.reps_per_set || []).filter((r) => Number.isFinite(Number(r)) && r !== null);
  if (reps.length === 0) return null;
  const weights = (session.weights_per_set || [])
    .filter((w) => w !== null && w !== '' && Number.isFinite(Number(w)))
    .map(Number);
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
 * Failures are swallowed: the result is just empty.
 */
const useExerciseSessionHistory = (exerciseId) => {
  // Sessions are tagged with the id they were fetched for, so a switch to another
  // exercise never shows the previous exercise's history, even for one render.
  const [state, setState] = useState({ exerciseId: null, sessions: [] });

  useEffect(() => {
    if (exerciseId === null || exerciseId === undefined) return undefined;
    let cancelled = false;
    getExerciseHistory(exerciseId)
      .then((data) => {
        if (!cancelled) setState({ exerciseId, sessions: Array.isArray(data) ? data : [] });
      })
      .catch(() => {
        if (!cancelled) setState({ exerciseId, sessions: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [exerciseId]);

  const sessions = state.exerciseId === exerciseId && exerciseId != null ? state.sessions : [];
  return {
    sessions,
    lastSessionLine: formatLastSession(sessions[0]),
  };
};

export default useExerciseSessionHistory;
