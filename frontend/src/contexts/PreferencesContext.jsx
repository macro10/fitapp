import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "./AuthContext";
import { getProfile, updateProfile } from "../api";
import { normalizeGender } from "../utils/gender";
import { DEFAULT_WEIGHT_UNIT, normalizeUnit } from "../utils/weight";

// The user's account preferences (Weight Unit, Gender), loaded from /api/profile/ after login.
// Cached in localStorage so a reload doesn't flash lb, or no body figure, before the profile arrives.

const PreferencesContext = createContext(null);

/** One field of the profile. `initial`: its value while nothing is known. */
function usePreference({ field, storageKey, initial, normalize }) {
  const [value, setValue] = useState(() => {
    const cached = localStorage.getItem(storageKey);
    return cached ? normalize(cached) : initial;
  });
  const saved = useRef(value); // what a failed save goes back to
  // Bumped on every local change: a stale GET or an older PATCH reply must not overwrite it.
  const changeRef = useRef(0);
  const savedChange = useRef(0); // the change `saved` answers
  const failedChange = useRef(null); // the last change that failed: `saved` is on screen again

  const show = useCallback((next) => {
    if (next) localStorage.setItem(storageKey, next);
    else localStorage.removeItem(storageKey);
    setValue(next);
  }, [storageKey]);

  const accept = useCallback((profile, change) => {
    if (profile?.[field] === undefined || change < savedChange.current) return;
    saved.current = normalize(profile[field]);
    savedChange.current = change;
    if ([change, failedChange.current].includes(changeRef.current)) show(saved.current);
  }, [field, normalize, show]);

  /** Call when a GET starts; give the returned function its answer. */
  const receiver = useCallback(() => {
    const change = changeRef.current;
    return (profile) => accept(profile, change);
  }, [accept]);

  // Optimistic: switch now, revert if the PATCH fails. Resolves true on success.
  const save = useCallback(async (wanted) => {
    const next = normalize(wanted);
    const change = ++changeRef.current;
    show(next);
    try {
      const profile = await updateProfile({ [field]: next });
      accept(profile, change);
      return true;
    } catch {
      failedChange.current = change;
      if (change === changeRef.current) show(saved.current);
      return false;
    }
  }, [field, normalize, show, accept]);

  const forget = useCallback(() => {
    savedChange.current = ++changeRef.current;
    saved.current = initial;
    localStorage.removeItem(storageKey);
    setValue(initial);
  }, [initial, storageKey]);

  return { value, receiver, save, forget };
}

const WEIGHT_UNIT = { field: "weight_unit", storageKey: "weightUnit", initial: DEFAULT_WEIGHT_UNIT, normalize: normalizeUnit };
const GENDER = { field: "gender", storageKey: "gender", initial: undefined, normalize: normalizeGender };

export function PreferencesProvider({ children }) {
  const { isAuthenticated } = useAuth();
  const { value: weightUnit, save: setWeightUnit, receiver: unitReceiver, forget: forgetUnit } = usePreference(WEIGHT_UNIT);
  const { value: gender, save: setGender, receiver: genderReceiver, forget: forgetGender } = usePreference(GENDER);
  const [loadFailed, setLoadFailed] = useState(false);
  const latestLoad = useRef(0); // an answer from before a logout or a newer load is dropped

  const reload = useCallback(async () => {
    const load = ++latestLoad.current;
    const receivers = [unitReceiver(), genderReceiver()];
    setLoadFailed(false);
    try {
      const profile = await getProfile();
      if (load === latestLoad.current) receivers.forEach((receive) => receive(profile));
    } catch {
      if (load === latestLoad.current) setLoadFailed(true); // the cached/default values stay
    }
  }, [unitReceiver, genderReceiver]);

  useEffect(() => {
    if (isAuthenticated) {
      reload();
    } else {
      forgetUnit();
      forgetGender();
    }
    return () => { latestLoad.current += 1; };
  }, [isAuthenticated, reload, forgetUnit, forgetGender]);

  const value = useMemo(
    () => ({ weightUnit, setWeightUnit, gender, setGender, loadFailed, reload }),
    [weightUnit, setWeightUnit, gender, setGender, loadFailed, reload]
  );
  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

const WITHOUT_PROVIDER = {
  weightUnit: DEFAULT_WEIGHT_UNIT,
  setWeightUnit: async () => false,
  gender: undefined,
  setGender: async () => false,
  loadFailed: false,
  reload: async () => {},
};

/**
 * { weightUnit, setWeightUnit, gender, setGender, loadFailed, reload }; outside a provider: lb and no-op functions.
 * gender: 'female' | 'male' | null (not chosen yet) | undefined (not known: still loading, or `loadFailed`).
 */
export function usePreferences() {
  return useContext(PreferencesContext) ?? WITHOUT_PROVIDER;
}

/** The user's Weight Unit ('lb' | 'kg'); lb when there is no provider. */
export function useWeightUnit() {
  return usePreferences().weightUnit;
}
