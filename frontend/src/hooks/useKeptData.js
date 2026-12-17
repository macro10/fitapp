import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getKept, keptDrops, keptSince, setKept, startAnswer, subscribeKept } from "../utils/keptPages";
import { keepSteady } from "../utils/steadyScroll";

/**
 * Data a page loads when it opens. The last answer for `key` shows at once and is refreshed quietly: a failed
 * refresh leaves it on screen. Only without one is there a "loading", and an "error" (retry with `reload`).
 * `key` must name everything the answer depends on, but not the day: the refresh brings today's. `refreshOnVisible`: also when the app comes back to the front.
 * `when`: loads only if it is truthy, and again when it changes.
 */
export function useKeptData(key, fetch, { refreshOnVisible = false, when = true } = {}) {
  const data = useSyncExternalStore(subscribeKept, () => getKept(key));
  const [failure, setFailure] = useState(null); // { key, error } of the newest request
  const fetchRef = useRef(fetch);
  fetchRef.current = fetch;
  const newest = useRef(0);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  /** Resolves to whether it worked. */
  const reload = useCallback(async () => {
    const call = ++newest.current;
    const keep = startAnswer(key);
    const startedSince = keptSince();
    setFailure(null);
    try {
      const answer = await fetchRef.current();
      let taken;
      if (getKept(key) === undefined) taken = keep(answer);
      else keepSteady(() => { taken = keep(answer); });
      // Something changed on the page meanwhile, so this answer may miss it: ask again
      const stillAsking = mounted.current && call === newest.current && startedSince === keptSince();
      if (!taken && stillAsking) return reload();
      return true;
    } catch (error) {
      if (call === newest.current) setFailure({ key, error });
      return false;
    }
  }, [key]);

  const drops = useSyncExternalStore(subscribeKept, () => keptDrops(key));
  useEffect(() => { if (when) reload(); }, [reload, drops, when]);

  useEffect(() => {
    if (!refreshOnVisible) return undefined;
    const onVisible = () => {
      if (document.visibilityState === "visible") reload();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refreshOnVisible, reload]);

  // Also works after leaving the page (a save still under way), but not after a logout
  const since = useRef(keptSince());
  const setData = useCallback((next) => {
    if (since.current === keptSince()) setKept(key, next);
  }, [key]);
  const error = failure?.key === key ? failure.error : null;
  const status = data !== undefined ? "ready" : error ? "error" : "loading";
  return { data, status, error, reload, setData };
}

/** useState that is still there when the page is opened again, e.g. for an opened "Show more" list. */
export function useKeptState(key, initial) {
  const kept = useSyncExternalStore(subscribeKept, () => getKept(key));
  const value = kept === undefined ? initial : kept;
  const setValue = useCallback((next) => setKept(key, next), [key]);
  return [value, setValue];
}
