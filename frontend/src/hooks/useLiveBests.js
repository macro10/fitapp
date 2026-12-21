import { useEffect, useMemo, useRef, useState } from 'react';
import { getExerciseHistory, getExerciseRecords } from '../api';
import { liveBests } from '../utils/livePr';

const HISTORY_LIMIT = 20;

// Live PR bests ({exerciseId: bests}, bests.prs = the records endpoint's PRs) of the given exercises, fetched once per exercise (records + history).
// Not loaded, failed or `enabled` false (edit mode) -> no entry, so no mark. React state only (cleared on unmount).
export default function useLiveBests(exercises, enabled = true) {
  const [byId, setById] = useState({});
  const mounted = useRef(true);
  const key = exercises.filter(Boolean).map((e) => e.id).sort().join(',');
  // answers are dropped only after unmount: one still in flight when the list changes keeps its null placeholder
  // (so it isn't fetched twice) and fills it when it lands
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    if (!enabled) return;
    exercises.filter(Boolean).forEach((exercise) => {
      if (byId[exercise.id] !== undefined) return;
      setById((prev) => ({ ...prev, [exercise.id]: null }));
      // started in a then: a throw (e.g. an api mock without these) is a failure like any other
      Promise.resolve()
        .then(() => Promise.all([getExerciseRecords(exercise.id), getExerciseHistory(exercise.id, HISTORY_LIMIT)]))
        .then(([records, sessions]) => {
          if (!mounted.current) return;
          const list = Array.isArray(sessions) ? sessions : [];
          const bests = liveBests(exercise, records, list, list.length < HISTORY_LIMIT);
          // prs (records endpoint) ride along for the History sheet's PR marks
          setById((prev) => ({ ...prev, [exercise.id]: bests && { ...bests, prs: records.prs || [] } }));
        })
        .catch(() => {
          if (mounted.current) setById((prev) => { const next = { ...prev }; delete next[exercise.id]; return next; });
        });
    });
  }, [key, enabled]); // eslint-disable-line react-hooks/exhaustive-deps
  return useMemo(() => (enabled ? byId : {}), [byId, enabled]);
}
