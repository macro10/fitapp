import { useCallback, useEffect, useRef, useState } from "react";
import { getWorkoutDetail } from "../api";
import { useWorkouts } from "../contexts/WorkoutContext";

// Context copy if it has details; otherwise fetch. status: loading | ready | notFound | error.
// `frozen` keeps the last ready workout on screen (e.g. while it's being deleted and
// drops out of the context list) instead of refetching.
export default function useWorkoutDetail(id, frozen) {
  const { workouts } = useWorkouts();
  const fromContext = workouts.find((w) => w.id === id);
  const contextHasDetail = !!fromContext && Array.isArray(fromContext.performed_exercises);
  const [fetched, setFetched] = useState(null);
  const [status, setStatus] = useState(contextHasDetail ? "ready" : "loading");
  const [attempt, setAttempt] = useState(0);

  const lastReadyRef = useRef(null);

  useEffect(() => {
    if (frozen) return;
    if (contextHasDetail) { setStatus("ready"); return; }
    if (!Number.isInteger(id) || id <= 0) { setStatus("notFound"); return; }
    let alive = true;
    setStatus("loading");
    getWorkoutDetail(id)
      .then((data) => {
        if (!alive) return;
        if (!data) { setStatus("notFound"); return; }
        setFetched({ id, data });
        setStatus("ready");
      })
      .catch((err) => {
        if (!alive) return;
        setStatus(err?.response?.status === 404 ? "notFound" : "error");
      });
    return () => { alive = false; };
  }, [id, contextHasDetail, attempt, frozen]);

  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  if (frozen && lastReadyRef.current) return { workout: lastReadyRef.current, status: "ready", retry };
  const fetchedData = fetched?.id === id ? fetched.data : null; // never show another id's data
  const workout = contextHasDetail ? fromContext : fetchedData && { ...fromContext, ...fetchedData };
  let resolved = contextHasDetail ? "ready" : status;
  if (resolved === "ready" && !workout) resolved = "loading"; // id changed; effect hasn't run yet
  const result = { workout, status: resolved, retry };
  if (result.status === "ready" && workout) lastReadyRef.current = workout;
  return result;
}
