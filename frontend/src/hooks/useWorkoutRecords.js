// A workout's Personal Records: the records endpoint's PR events of that workout, per exercise. The finish
// summary and the own workout view show them as the trophy line of each lift card (PerformedExerciseList).
import { useEffect, useState, useSyncExternalStore } from "react";
import { getExerciseRecords } from "../api";
import { getKept, keptSince, startAnswer, subscribeKept } from "../utils/keptPages";

export const exerciseIdOf = (pe) =>
  pe?.exercise && typeof pe.exercise === "object" ? pe.exercise.id : pe?.exercise;

// Records per exercise in the workout: { [exerciseId]: records }. Exercises whose records
// fail to load are left out (so they show no PR). `ready` once all settled.
// `kept`: the last answer shows at once when the page is opened again (and is refreshed quietly), so a page
// someone comes back to has its trophy lines, and so its full height, before the scroll is restored.
export function useRecords(exerciseIds, { kept = false } = {}) {
  const key = exerciseIds.join(",");
  const keptKey = kept && key ? `records:${key}` : null;
  const last = useSyncExternalStore(subscribeKept, () => (keptKey ? getKept(keptKey) : undefined));
  const [state, setState] = useState({ key: null, byId: {} });
  useEffect(() => {
    if (!key) return undefined;
    let alive = true;
    const ids = key.split(",");
    const keep = keptKey ? startAnswer(keptKey) : null;
    const since = keptSince();
    Promise.allSettled(ids.map((id) => getExerciseRecords(id))).then((results) => {
      if (!alive) return;
      const byId = {};
      results.forEach((r, i) => {
        if (r.status === "fulfilled" && Array.isArray(r.value?.prs)) byId[ids[i]] = r.value;
      });
      // Not after a logout: the next user must never get these
      if (keep && since === keptSince()) keep(byId);
      setState({ key, byId });
    });
    return () => { alive = false; };
  }, [key, keptKey]);
  const byId = state.key === key ? state.byId : last;
  return { byId: byId || {}, ready: !key || byId !== undefined };
}

const PR_KINDS = ["reps", "heaviest", "added", "e1rm", "distance", "pace"];

// This workout's PR events, in workout order (per exercise: reps, heaviest, added, e1rm, distance, pace).
export function workoutPRs(performed, recordsById, workoutId) {
  const ids = [...new Set(performed.map(exerciseIdOf).filter((x) => x != null))];
  return ids.flatMap((exerciseId) =>
    (recordsById[exerciseId]?.prs || [])
      .filter((pr) => pr.workout_id === workoutId && PR_KINDS.includes(pr.kind))
      .sort((a, b) => PR_KINDS.indexOf(a.kind) - PR_KINDS.indexOf(b.kind))
      .map((pr) => ({ ...pr, exerciseId }))
  );
}
