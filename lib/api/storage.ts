import AsyncStorage from "@react-native-async-storage/async-storage";

import type { AuthTokens, UserProfile } from "./types";

const SESSION_KEY = "dem.auth.session.v1";
const PREFS_KEY_PREFIX = "dem.ui.prefs.v1:";

export interface StoredSession {
  tokens: AuthTokens;
  user: UserProfile;
}

export interface UserUiPrefs {
  hideBalances: boolean;
  lastModeId: string | null;
  lastSyncedAt: number;
}

const DEFAULT_PREFS: UserUiPrefs = {
  hideBalances: false,
  lastModeId: null,
  lastSyncedAt: 0,
};

// Isolated storage adapter so `expo-secure-store` can replace AsyncStorage for tokens in native production builds.
export async function loadSession(): Promise<StoredSession | null> {
  try {
    const raw = await AsyncStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (!parsed?.tokens?.accessToken || !parsed?.tokens?.refreshToken || !parsed?.user?.id) {
      return null;
    }
    return parsed as StoredSession;
  } catch {
    return null;
  }
}

export async function saveSession(session: StoredSession): Promise<void> {
  await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export async function clearSession(): Promise<void> {
  try {
    await AsyncStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore storage removal errors on logout.
  }
}

export async function loadUiPrefs(userId: string): Promise<UserUiPrefs> {
  try {
    const raw = await AsyncStorage.getItem(`${PREFS_KEY_PREFIX}${userId}`);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<UserUiPrefs>;
    return {
      hideBalances: Boolean(parsed.hideBalances),
      lastModeId: typeof parsed.lastModeId === "string" ? parsed.lastModeId : null,
      lastSyncedAt: typeof parsed.lastSyncedAt === "number" ? parsed.lastSyncedAt : 0,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export async function saveUiPrefs(userId: string, prefs: UserUiPrefs): Promise<void> {
  try {
    await AsyncStorage.setItem(`${PREFS_KEY_PREFIX}${userId}`, JSON.stringify(prefs));
  } catch {
    // Non-critical UI preference.
  }
}
