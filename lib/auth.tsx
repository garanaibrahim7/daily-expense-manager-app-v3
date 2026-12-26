import { colorScheme } from "nativewind";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import {
  api,
  ApiError,
  bumpSessionGeneration,
  clearApiCache,
  clearSession,
  configureApiClient,
  loadSession,
  saveSession,
  type AuthTokens,
  type LoginBody,
  type RegisterBody,
  type UpdateMeBody,
  type UserProfile,
} from "./api";

interface AuthState {
  ready: boolean;
  user: UserProfile | null;
  tokens: AuthTokens | null;
  sessionNotice: string | null;
  clearSessionNotice: () => void;
  login: (body: LoginBody) => Promise<UserProfile>;
  register: (body: RegisterBody) => Promise<UserProfile>;
  firebaseExchange: (idToken: string) => Promise<UserProfile>;
  forgotPassword: (email: string) => Promise<string>;
  refreshProfile: () => Promise<UserProfile | null>;
  updateProfile: (body: UpdateMeBody) => Promise<UserProfile>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  deleteAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [tokens, setTokens] = useState<AuthTokens | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  const tokensRef = useRef<AuthTokens | null>(null);
  const userRef = useRef<UserProfile | null>(null);
  tokensRef.current = tokens;
  userRef.current = user;

  const clearLocalAuth = useCallback(async (notice: string | null) => {
    bumpSessionGeneration();
    clearApiCache();
    tokensRef.current = null;
    userRef.current = null;
    setTokens(null);
    setUser(null);
    setSessionNotice(notice);
    await clearSession();
  }, []);

  const persistSession = useCallback(async (nextUser: UserProfile, nextTokens: AuthTokens) => {
    tokensRef.current = nextTokens;
    userRef.current = nextUser;
    setTokens(nextTokens);
    setUser(nextUser);
    setSessionNotice(null);
    await saveSession({ user: nextUser, tokens: nextTokens });
  }, []);

  // Wire single-flight refresh & session expiry callbacks into the HTTP client once.
  useEffect(() => {
    configureApiClient({
      getTokens: () => tokensRef.current,
      onTokensRefreshed: async (nextTokens) => {
        tokensRef.current = nextTokens;
        setTokens(nextTokens);
        const currentUser = userRef.current;
        if (currentUser) {
          await saveSession({ user: currentUser, tokens: nextTokens });
        }
      },
      onSessionExpired: async (reason) => {
        const message =
          reason === "TOKEN_REUSE_DETECTED"
            ? "Your session was ended for security. Please sign in again."
            : "Your session expired. Please sign in again.";
        await clearLocalAuth(message);
      },
    });
  }, [clearLocalAuth]);

  // Hydrate persisted session and verify against `/auth/me` in the background.
  useEffect(() => {
    let alive = true;
    loadSession()
      .then(async (saved) => {
        if (!alive) return;
        if (!saved) {
          setReady(true);
          return;
        }
        tokensRef.current = saved.tokens;
        userRef.current = saved.user;
        setTokens(saved.tokens);
        setUser(saved.user);
        setReady(true);

        // Validate tokens and pull latest user profile from server.
        try {
          const { data: freshUser } = await api.auth.me({ skipCache: true });
          if (!alive || !tokensRef.current) return;
          userRef.current = freshUser;
          setUser(freshUser);
          await saveSession({ user: freshUser, tokens: tokensRef.current });
        } catch (err) {
          // Network outages keep the cached session so user can retry; auth errors already cleared session.
          if (err instanceof ApiError && err.status === 401) {
            return;
          }
        }
      })
      .catch(() => {
        if (alive) setReady(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  // Keep app color scheme aligned with backend user preference.
  useEffect(() => {
    if (!ready) return;
    if (user?.themePreference) {
      colorScheme.set(user.themePreference);
    }
  }, [ready, user?.themePreference]);

  const login = useCallback(
    async (body: LoginBody) => {
      bumpSessionGeneration();
      clearApiCache();
      const { data } = await api.auth.login(body);
      await persistSession(data.user, data.tokens);
      return data.user;
    },
    [persistSession],
  );

  const register = useCallback(
    async (body: RegisterBody) => {
      bumpSessionGeneration();
      clearApiCache();
      const { data } = await api.auth.register(body);
      await persistSession(data.user, data.tokens);
      return data.user;
    },
    [persistSession],
  );

  const firebaseExchange = useCallback(
    async (idToken: string) => {
      bumpSessionGeneration();
      clearApiCache();
      const { data } = await api.auth.firebaseExchange({ idToken });
      await persistSession(data.user, data.tokens);
      return data.user;
    },
    [persistSession],
  );

  const forgotPassword = useCallback(async (email: string) => {
    const { data } = await api.auth.forgotPassword({ email });
    return data.message;
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!tokensRef.current) return null;
    const { data } = await api.auth.me({ skipCache: true });
    if (!tokensRef.current) return null;
    userRef.current = data;
    setUser(data);
    await saveSession({ user: data, tokens: tokensRef.current });
    return data;
  }, []);

  const updateProfile = useCallback(async (body: UpdateMeBody) => {
    const { data } = await api.auth.updateMe(body);
    userRef.current = data;
    setUser(data);
    if (tokensRef.current) {
      await saveSession({ user: data, tokens: tokensRef.current });
    }
    return data;
  }, []);

  const logout = useCallback(async () => {
    const refreshToken = tokensRef.current?.refreshToken;
    try {
      if (tokensRef.current?.accessToken) {
        await api.auth.logout(refreshToken);
      }
    } catch {
      // Clear local session even if server is unreachable.
    } finally {
      await clearLocalAuth(null);
    }
  }, [clearLocalAuth]);

  const logoutAll = useCallback(async () => {
    try {
      if (tokensRef.current?.accessToken) {
        await api.auth.logoutAll();
      }
    } finally {
      await clearLocalAuth(null);
    }
  }, [clearLocalAuth]);

  const deleteAccount = useCallback(async () => {
    await api.auth.deleteMe();
    await clearLocalAuth(null);
  }, [clearLocalAuth]);

  const clearSessionNotice = useCallback(() => setSessionNotice(null), []);

  const value = useMemo<AuthState>(
    () => ({
      ready,
      user,
      tokens,
      sessionNotice,
      clearSessionNotice,
      login,
      register,
      firebaseExchange,
      forgotPassword,
      refreshProfile,
      updateProfile,
      logout,
      logoutAll,
      deleteAccount,
    }),
    [
      ready,
      user,
      tokens,
      sessionNotice,
      clearSessionNotice,
      login,
      register,
      firebaseExchange,
      forgotPassword,
      refreshProfile,
      updateProfile,
      logout,
      logoutAll,
      deleteAccount,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
