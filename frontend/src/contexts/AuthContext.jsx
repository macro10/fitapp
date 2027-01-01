import { createContext, useContext, useEffect, useMemo, useState } from "react";
import api from "../apiClient";
import { clearFormMemory } from "../hooks/useFormMemory";
import { endHealthSession } from "../utils/healthSignals";
import { clearPendingInvite } from "../utils/inviteLink";
import { clearKept } from "../utils/keptPages";
import { clearNavTrace } from "../utils/navTrace";
import { endPushOnLogout } from "../utils/push";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => localStorage.getItem("token") || null);
  // No endpoint returns the username, so it's remembered from the login form.
  const [username, setUsername] = useState(() => localStorage.getItem("username") || null);

  // keep axios auth header in sync
  useEffect(() => {
    if (user) {
      localStorage.setItem("token", user);
      api.defaults.headers.common["Authorization"] = `Bearer ${user}`;
    } else {
      localStorage.removeItem("token");
      localStorage.removeItem("refresh");
      localStorage.removeItem("username");
      setUsername(null);
      delete api.defaults.headers.common["Authorization"];
    }
  }, [user]);

  const login = async (username, password) => {
    const res = await api.post("login/", { username, password });
    const { access, refresh } = res.data;
    localStorage.setItem("token", access);
    localStorage.setItem("refresh", refresh);
    localStorage.setItem("username", username);
    api.defaults.headers.common["Authorization"] = `Bearer ${access}`;
    clearKept(); // may be someone else than before
    setUsername(username);
    setUser(access);
  };

  const register = async (username, password, gender) => {
    await api.post("register/", { username, password, gender });
    // auto-login after register; flag failures so the UI doesn't report the
    // (already created) account as failed.
    try {
      await login(username, password);
    } catch (err) {
      err.accountCreated = true;
      throw err;
    }
  };

  const logout = () => {
    endHealthSession(); // these two first, as they need the tokens; both go on by themselves
    endPushOnLogout();
    clearPendingInvite(); // a later login on this tab must not redeem it
    clearKept();
    clearFormMemory();
    clearNavTrace();
    setUser(null);
  };

  const value = useMemo(
    () => ({
      user,
      username,
      isAuthenticated: !!user,
      login,
      register,
      logout,
    }),
    [user, username]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** The signed-in user's name; null when unknown or without a provider. */
export const useUsername = () => useContext(AuthContext)?.username ?? null;

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
