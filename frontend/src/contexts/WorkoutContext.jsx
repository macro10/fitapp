import { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } from "react";
import { getWorkoutSummaries as apiGetWorkoutSummaries, deleteWorkout as apiDeleteWorkout, getWorkoutDetail as apiGetWorkoutDetail, updateWorkout as apiUpdateWorkout, replaceWorkoutContents as apiReplaceWorkoutContents } from "../api";
import { useAuth } from "./AuthContext";
import { forgetWorkout, keepRenamed, keepReplaced } from "../utils/keptWorkouts";
import { deleteDraft } from "../utils/workoutDrafts";
import { editDraftId, hasContents, newestVersionOf, renameEditDraft } from "../utils/workoutEdit";
import { dropKept, keptSince } from "../utils/keptPages";
import { keepSteady } from "../utils/steadyScroll";

const TTL_MS = 2 * 60 * 1000; // 2 minutes

/** What failed, in words: no answer at all vs the server answering with an error. */
const loadErrorText = (e) => (e?.response
  ? "The server had a problem. Try again in a moment."
  : "No connection. Check your connection and try again.");

const WorkoutContext = createContext(null);

function userCacheSuffix(token) {
  try {
    const payload = JSON.parse(atob(token.split(".")[1] || ""));
    return payload.user_id != null
      ? `uid_${payload.user_id}`
      : payload.sub != null
      ? `sub_${payload.sub}`
      : payload.username
      ? `uname_${payload.username}`
      : `tok_${token.slice(-24)}`;
  } catch {
    return `tok_${(token || "").slice(-24)}`;
  }
}

function makeCacheKey(userToken) {
  const suffix = userToken ? userCacheSuffix(userToken) : "anon";
  return `WORKOUTS_CACHE_v4_${suffix}`; // v4: details carry their version
}

const sortByDateDesc = (arr) => {
  return [...arr].sort((a, b) => new Date(b.date) - new Date(a.date));
};

export function WorkoutProvider({ children }) {
  const { user } = useAuth();
  const cacheKey = makeCacheKey(user?.token);
  const [workouts, setWorkouts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false); // the list is known (kept or from the server): empty then means no workouts
  const [errorCause, setErrorCause] = useState(null); // what failed: LoadError tells offline from server
  const error = errorCause ? loadErrorText(errorCause) : null;
  const revalidatedKey = useRef(null); // cache key whose fresh cache was checked with the server
  const lastFetchedRef = useRef(null);
  const inFlightRef = useRef(null);
  const pendingDeleteIds = useRef(new Set()); // barrier for optimistic deletes
  const deletedIds = useRef(new Set()); // deleted since the app was opened: their pages can still be in the history
  const detailInFlightRef = useRef(new Map()); // workoutId -> Promise
  const changes = useRef(0);
  const changedAt = useRef(new Map()); // workoutId -> number of its last rename or edit: requests started before it are older

  const readCache = useCallback(() => {
    try {
      const raw = localStorage.getItem(cacheKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.data && typeof parsed.ts === "number" ? parsed : null;
    } catch {
      return null;
    }
  }, [cacheKey]);

  const writeCache = useCallback((data) => {
    try {
      localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data }));
    } catch {}
  }, [cacheKey]);

  // Debounced writes to avoid excessive localStorage churn during detail merges
  const debounceRef = useRef(null);
  const writeCacheDebounced = useCallback((data) => {
    try {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        writeCache(data);
      }, 250);
    } catch {}
  }, [writeCache]);

  const clearCache = useCallback(() => {
    try {
      localStorage.removeItem(cacheKey);
    } catch {}
  }, [cacheKey]);

  const isFresh = useCallback((ts) => Date.now() - ts < TTL_MS, []);

  const applyPendingDeletes = useCallback((list) => {
    if (!pendingDeleteIds.current.size) return list;
    return list.filter(w => !pendingDeleteIds.current.has(w.id));
  }, []);

  const fetchWorkouts = useCallback(async () => {
    const since = keptSince();
    const changesBefore = changes.current;
    const data = await apiGetWorkoutSummaries();
    if (since !== keptSince()) return; // logged out meanwhile: not the next user's workouts
    const list = sortByDateDesc(Array.isArray(data) ? data : []);
    const masked = applyPendingDeletes(list);

    // Preserve existing details (performed_exercises) for unchanged workouts
    keepSteady(() => setWorkouts(prev => {
      const prevById = new Map(prev.map(w => [w.id, w]));
      const merged = masked.map(w => {
        const prevW = prevById.get(w.id);
        if (!prevW) return w;
        if (changedAt.current.get(w.id) > changesBefore) return prevW;
        return Array.isArray(prevW.performed_exercises)
          ? { ...w, performed_exercises: prevW.performed_exercises, version: prevW.version }
          : w;
      });
      lastFetchedRef.current = Date.now();
      writeCache(merged);
      return merged;
    }));
    setLoaded(true);
  }, [applyPendingDeletes, writeCache]);

  const doFetch = useCallback(async (showLoading) => {
    if (inFlightRef.current) return inFlightRef.current;
    const since = keptSince();
    const p = (async () => {
      try {
        if (showLoading) setLoading(true);
        await fetchWorkouts();
        if (since === keptSince()) setErrorCause(null);
      } catch (e) {
        if (since === keptSince()) setErrorCause(e); // else logged out meanwhile: not the next user's error
        throw e;
      } finally {
        if (since === keptSince()) {
          if (showLoading) setLoading(false);
          if (inFlightRef.current === p) inFlightRef.current = null;
        }
      }
    })();
    inFlightRef.current = p;
    return p;
  }, [fetchWorkouts]);

  // Explicit load: no background revalidate when cache is fresh
  const loadWorkouts = useCallback(async ({ force = false } = {}) => {
    setErrorCause(null);

    if (!force) {
      const cached = readCache();
      if (cached?.data) {
        const sorted = sortByDateDesc(cached.data);
        const masked = applyPendingDeletes(sorted);
        setWorkouts(masked);
        setLoaded(true);
        lastFetchedRef.current = cached.ts;

        if (isFresh(cached.ts)) {
          // Fresh: shown as is. Checked once per user and app start, quietly, so a failing server
          // still says "Couldn't refresh" over the kept list.
          if (revalidatedKey.current === cacheKey) return;
          revalidatedKey.current = cacheKey;
          await doFetch(false);
          return;
        }
      }
    }
    await doFetch(true);
  }, [readCache, isFresh, doFetch, applyPendingDeletes, cacheKey]);

  // Delete with barrier + explicit post-success sync
  const deleteWorkout = useCallback(async (workoutId) => {
    const prev = workouts;
    pendingDeleteIds.current.add(workoutId);

    const next = prev.filter(w => w.id !== workoutId);
    setWorkouts(next);
    writeCache(next);

    try {
      await apiDeleteWorkout(workoutId);
    } catch (e) {
      // rollback
      pendingDeleteIds.current.delete(workoutId);
      setWorkouts(prev);
      writeCache(prev);
      throw e;
    }
    pendingDeleteIds.current.delete(workoutId);
    deletedIds.current.add(workoutId);
    forgetWorkout(workoutId);
    deleteDraft(editDraftId(workoutId));
    // Single sync to confirm server state; the delete itself already succeeded
    await doFetch(false).catch(() => {});
  }, [workouts, writeCache, doFetch]);

  const wasDeleted = useCallback((workoutId) => deletedIds.current.has(workoutId), []);

  // A workout as the server just answered, after a rename or an edit
  const putWorkout = useCallback((workout) => {
    changedAt.current.set(workout.id, ++changes.current);
    setWorkouts(prev => {
      const merged = prev.map(w => (w.id === workout.id ? { ...w, ...workout } : w));
      clearTimeout(debounceRef.current); // a write still to come has the old one
      writeCache(merged);
      return merged;
    });
  }, [writeCache]);

  // Throws if it fails; the new name then shows nowhere
  const renameWorkout = useCallback(async (workoutId, name) => {
    const since = keptSince();
    const renamed = await apiUpdateWorkout(workoutId, { name });
    if (since !== keptSince()) return;
    putWorkout(renamed);
    keepRenamed(renamed);
    renameEditDraft(renamed);
  }, [putWorkout]);

  // Shows this version of a saved workout everywhere
  const showVersion = useCallback(({ reached_goals, ...workout }) => {
    putWorkout({ ...workout, cardio_duration_sec: null }); // the list's is of before: worked out from the rows instead
    keepReplaced(workout);
  }, [putWorkout]);

  // Saves an edit (`contents`: utils/workoutEdit.js). Throws if it fails, also when the workout was changed elsewhere.
  const replaceWorkout = useCallback(async (workoutId, contents) => {
    const since = keptSince();
    const saved = await apiReplaceWorkoutContents(workoutId, contents).catch((err) => {
      const newest = newestVersionOf(err);
      if (newest && hasContents(newest, contents)) return newest; // saved before: only that answer got lost
      throw err;
    });
    dropKept(`glance:${workoutId}`); // the Session Glance of the old contents must not show beside the edited lifts
    if (since === keptSince()) showVersion(saved);
  }, [showVersion]);

  // Upsert newly-created workout (keeps sort) — unaffected by delete barrier
  const upsertWorkout = useCallback((workout) => {
    const merged = sortByDateDesc([workout, ...workouts.filter(w => w.id !== workout.id)]);
    setWorkouts(merged);
    writeCache(merged);
  }, [workouts, writeCache]);

  // Load a single workout's full detail and merge into state/cache (deduped)
  const loadWorkoutDetail = useCallback(async (workoutId) => {
    if (!workoutId) return;
    // If already have details, skip
    const existing = workouts.find(w => w.id === workoutId);
    if (existing && Array.isArray(existing.performed_exercises)) return;

    // Deduplicate in-flight requests
    if (detailInFlightRef.current.has(workoutId)) {
      return detailInFlightRef.current.get(workoutId);
    }

    const p = (async () => {
      try {
        const since = keptSince();
        const changesBefore = changes.current;
        const detail = await apiGetWorkoutDetail(workoutId);
        if (since !== keptSince()) return;
        if (changedAt.current.get(workoutId) > changesBefore) return; // that answer had the details
        // Merge while preserving order, using functional updater to avoid races
        setWorkouts(prev => {
          const merged = prev.map(w => (w.id === workoutId ? { ...w, ...detail } : w));
          writeCacheDebounced(merged);
          return merged;
        });
      } finally {
        detailInFlightRef.current.delete(workoutId);
      }
    })();

    detailInFlightRef.current.set(workoutId, p);
    return p;
  }, [workouts, writeCacheDebounced]);

  // Reset on logout
  useEffect(() => {
    if (!user) {
      setWorkouts([]);
      setLoaded(false);
      setErrorCause(null);
      setLoading(false);
      lastFetchedRef.current = null;
      inFlightRef.current = null;
      pendingDeleteIds.current.clear();
      deletedIds.current.clear();
      detailInFlightRef.current.clear();
      clearTimeout(debounceRef.current); // a write still to come
      clearCache();
    }
  }, [user, clearCache]);

  // Prefetch once after login (explicit: may show spinner on first mount)
  useEffect(() => {
    if (user) {
      loadWorkouts().catch(() => {});
    }
  }, [user, loadWorkouts]);

  // Automatically prefetch details in background for workouts missing them (with limited concurrency)
  useEffect(() => {
    if (!workouts?.length) return;
    const ids = workouts.filter(w => w.performed_exercises === undefined).map(w => w.id);
    if (!ids.length) return;

    const MAX = 4; // tune per device/network
    let idx = 0, cancelled = false;

    async function run() {
      if (cancelled) return;
      const id = ids[idx++]; if (id == null) return;
      try { await loadWorkoutDetail(id); } finally { if (!cancelled) run(); }
    }
    for (let i = 0; i < Math.min(MAX, ids.length); i++) run();
    return () => { cancelled = true; };
  }, [workouts, loadWorkoutDetail]);

  // Add a one-time cleanup effect (remove any old v1-v3 keys):
  useEffect(() => {
    try {
      const keysToRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && /^WORKOUTS_CACHE_v[123]_/.test(k)) keysToRemove.push(k);
      }
      keysToRemove.forEach(k => localStorage.removeItem(k));
    } catch {}
  }, []);

  // Cleanup any pending debounce timer on unmount
  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const value = useMemo(() => ({
    workouts,
    loading,
    loaded,
    error,
    errorCause,
    lastFetched: lastFetchedRef.current,
    loadWorkouts,
    refresh: () => loadWorkouts({ force: true }),
    deleteWorkout,
    wasDeleted,
    renameWorkout,
    replaceWorkout,
    showVersion,
    upsertWorkout,
    setWorkouts,
    loadWorkoutDetail,
  }), [workouts, loading, loaded, error, errorCause, loadWorkouts, deleteWorkout, wasDeleted, renameWorkout, replaceWorkout, showVersion, upsertWorkout, loadWorkoutDetail]);

  return (
    <WorkoutContext.Provider value={value}>
      {children}
    </WorkoutContext.Provider>
  );
}

export function useWorkouts() {
  const ctx = useContext(WorkoutContext);
  if (!ctx) throw new Error("useWorkouts must be used within WorkoutProvider");
  return ctx;
}