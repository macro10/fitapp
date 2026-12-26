// A workout's Personal Records: the records endpoint's PR events of that workout, per exercise. The finish
// summary shows them as the trophy line of each lift card (PerformedExerciseList).
import { useEffect, useState } from "react";
import { getExerciseRecords } from "../api";

export const exerciseIdOf = (pe) =>
  pe?.exercise && typeof pe.exercise === "object" ? pe.exercise.id : pe?.exercise;

// Records per exercise in the workout: { [exerciseId]: records }. Exercises whose records
// fail to load are left out (so they show no PR). `ready` once all settled.
export function useRecords(exerciseIds) {
  const key = exerciseIds.join(",");
  const [state, setState] = useState({ key: null, byId: {} });
  useEffect(() => {
    if (!key) return undefined;
    let alive = true;
    const ids = key.split(",");
    Promise.allSettled(ids.map((id) => getExerciseRecords(id))).then((results) => {
      if (!alive) return;
      const byId = {};
      results.forEach((r, i) => {
        if (r.status === "fulfilled" && Array.isArray(r.value?.prs)) byId[ids[i]] = r.value;
      });
      setState({ key, byId });
    });
    return () => { alive = false; };
  }, [key]);
  const byId = state.key === key ? state.byId : undefined;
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
