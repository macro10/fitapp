import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "./AuthContext";
import { getProfile, updateProfile } from "../api";
import { DEFAULT_WEIGHT_UNIT, normalizeUnit } from "../utils/weight";

// The user's account preferences (Weight Unit), loaded from /api/profile/ after login.
// Cached in localStorage so a reload doesn't flash lb before the profile arrives.
const STORAGE_KEY = "weightUnit";

const PreferencesContext = createContext(null);

const cached = () => {
  const v = localStorage.getItem(STORAGE_KEY);
  return v ? normalizeUnit(v) : DEFAULT_WEIGHT_UNIT;
};

export function PreferencesProvider({ children }) {
  const { isAuthenticated } = useAuth();
  const [weightUnit, setUnit] = useState(cached);
  // Bumped on every local change: a stale GET or an older PATCH reply must not overwrite it.
  const changeRef = useRef(0);

  const remember = (unit) => {
    const u = normalizeUnit(unit);
    localStorage.setItem(STORAGE_KEY, u);
    setUnit(u);
  };

  useEffect(() => {
    if (!isAuthenticated) {
      localStorage.removeItem(STORAGE_KEY);
      setUnit(DEFAULT_WEIGHT_UNIT);
      return undefined;
    }
    let cancelled = false;
    const startedAt = changeRef.current;
    getProfile()
      .then((p) => { if (!cancelled && p && changeRef.current === startedAt) remember(p.weight_unit); })
      .catch(() => {}); // keep the cached/default unit
    return () => { cancelled = true; };
  }, [isAuthenticated]);

  // Optimistic: switch now, revert if the PATCH fails. Resolves true on success.
  const setWeightUnit = useCallback(async (unit) => {
    const next = normalizeUnit(unit);
    const prev = cached();
    const change = ++changeRef.current;
    remember(next);
    try {
      const p = await updateProfile({ weight_unit: next });
      if (p?.weight_unit && change === changeRef.current) remember(p.weight_unit);
      return true;
    } catch {
      if (change === changeRef.current) remember(prev);
      return false;
    }
  }, []);

  const value = useMemo(() => ({ weightUnit, setWeightUnit }), [weightUnit, setWeightUnit]);
  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

/** { weightUnit, setWeightUnit }; outside a provider: lb and a no-op setter. */
export function usePreferences() {
  return useContext(PreferencesContext) ?? { weightUnit: DEFAULT_WEIGHT_UNIT, setWeightUnit: async () => false };
}

/** The user's Weight Unit ('lb' | 'kg'); lb when there is no provider. */
export function useWeightUnit() {
  return usePreferences().weightUnit;
}
