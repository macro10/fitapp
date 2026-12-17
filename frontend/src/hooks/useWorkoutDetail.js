import { useRef } from "react";
import { getWorkoutDetail } from "../api";
import { useWorkouts } from "../contexts/WorkoutContext";
import { workoutKey } from "../utils/keptWorkouts";
import { useKeptData } from "./useKeptData";

// Context copy if it has details; otherwise the kept one, refreshed quietly. status: loading | ready | notFound | error.
// `frozen` keeps the last ready workout on screen (e.g. while it's being deleted and
// drops out of the context list).
export default function useWorkoutDetail(id, frozen) {
  const { workouts } = useWorkouts();
  const fromContext = workouts.find((w) => w.id === id);
  const contextHasDetail = !!fromContext && Array.isArray(fromContext.performed_exercises);

  const validId = Number.isInteger(id) && id > 0;

  const { data, status: loadStatus, reload: retry } = useKeptData(workoutKey(id), async () => {
    if (contextHasDetail) return fromContext;
    if (!validId) return null;
    try {
      return (await getWorkoutDetail(id)) || null;
    } catch (err) {
      if (err?.response?.status === 404) return null;
      throw err;
    }
  });

  const lastReady = useRef(null);
  if (frozen && lastReady.current) return { workout: lastReady.current, status: "ready", retry };
  const workout = contextHasDetail ? fromContext : data && { ...fromContext, ...data };
  if (workout) lastReady.current = workout;
  const status = workout ? "ready" : data === null || !validId ? "notFound" : loadStatus;
  return { workout, status, retry };
}
