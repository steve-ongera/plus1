/**
 * Auth state for the whole app.
 *
 * - Shows the cached profile instantly on reload (no spinner on every app open),
 *   then verifies it in the background with GET /me/.
 * - On a flaky phone connection a network error keeps the cached user signed in;
 *   only a real 401/403 signs them out.
 * - Listens for the `plus1:logout` event fired by api.js when a token refresh
 *   fails, and for sign-outs in other tabs.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { AUTH_LOGOUT_EVENT, authApi, tokenStore, userStore } from "../services/api";
import socket from "../services/socket";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => (tokenStore.hasSession() ? userStore.get() : null));
  const [loading, setLoading] = useState(() => tokenStore.hasSession() && !userStore.get());

  // Verify the stored session once on start-up.
  useEffect(() => {
    if (!tokenStore.hasSession()) {
      setLoading(false);
      return;
    }
    let alive = true;
    authApi
      .me()
      .then((fresh) => alive && setUser(fresh))
      .catch((err) => {
        if (!alive) return;
        const status = err?.response?.status;
        if (status === 401 || status === 403) {
          tokenStore.clear();
          setUser(null);
        }
        // Network error: keep the cached user, the app works once back online.
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  // Forced sign-out (refresh failed) and sign-out in another tab.
  useEffect(() => {
    const signOut = () => {
      socket.disconnect();
      setUser(null);
    };
    const onStorage = () => {
      if (!tokenStore.hasSession()) signOut();
    };
    window.addEventListener(AUTH_LOGOUT_EVENT, signOut);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(AUTH_LOGOUT_EVENT, signOut);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const login = useCallback(async (identifier, password) => {
    const { user: signedIn } = await authApi.login({ identifier, password });
    setUser(signedIn);
    return signedIn;
  }, []);

  const register = useCallback(async (values) => {
    const { user: created } = await authApi.register(values);
    setUser(created);
    return created;
  }, []);

  const logout = useCallback(() => {
    socket.disconnect();
    authApi.logout();
    setUser(null);
  }, []);

  const refreshUser = useCallback(async () => {
    const fresh = await authApi.me();
    setUser(fresh);
    return fresh;
  }, []);

  /** PATCH /me/ — display_name, bio, is_ghost, avatar (File) or avatar: null. */
  const updateProfile = useCallback(async (values, options) => {
    const updated = await authApi.updateMe(values, options);
    setUser(updated);
    return updated;
  }, []);

  const deleteAccount = useCallback(async () => {
    await authApi.deleteAccount();
    socket.disconnect();
    setUser(null);
  }, []);

  const hasRole = useCallback((...roles) => Boolean(user && roles.includes(user.role)), [user]);

  const value = useMemo(
    () => ({
      user,
      loading,
      isAuthenticated: Boolean(user),
      login,
      register,
      logout,
      refreshUser,
      updateProfile,
      deleteAccount,
      hasRole,
      setUser,
    }),
    [user, loading, login, register, logout, refreshUser, updateProfile, deleteAccount, hasRole]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>.");
  return ctx;
}