import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { api, clearApiCache, loadUiPrefs, saveUiPrefs, type FrequentNote, type SyncBidirectionalResponse, type TransactionMode } from "./api";
import { useAuth } from "./auth";
import { getTzOffsetMinutes } from "./ledger";

interface Store {
  /** Active user's currency code from backend profile (defaults to "INR"). */
  currency: string;
  /** Monotonically incremented whenever any write mutates server data so views re-fetch cleanly. */
  dataVersion: number;
  invalidateData: () => void;
  /** Account catalog synced from `GET /modes?includeSpending=true` (for pickers/chips). */
  modes: TransactionMode[];
  modesLoading: boolean;
  modesError: string | null;
  refreshModes: (options?: { skipCache?: boolean }) => Promise<TransactionMode[]>;
  /** Frequent notes synced from `GET /transactions/frequent-notes`. */
  frequentNotes: FrequentNote[];
  refreshFrequentNotes: () => Promise<FrequentNote[]>;
  /** Local UI privacy preference: masks balance figures when enabled. */
  hideBalances: boolean;
  toggleHide: () => void;
  /** Remembers the most recently used account when adding a new transaction. */
  lastModeId: string | null;
  setLastModeId: (id: string | null) => void;
  /** Last successful sync timestamp (ms epoch). */
  lastSyncedAt: number;
  syncing: boolean;
  /** Manual bidirectional sync via `POST /api/v1/sync/bidirectional`. */
  syncNow: () => Promise<SyncBidirectionalResponse>;
  /** Incremented when the user re-taps the Transactions tab so filters & chart reset. */
  transactionsResetVersion: number;
  triggerTransactionsReset: () => void;
}

const StoreContext = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const currency = user?.currency || "INR";

  const [dataVersion, setDataVersion] = useState(0);
  const [modes, setModes] = useState<TransactionMode[]>([]);
  const [modesLoading, setModesLoading] = useState(false);
  const [modesError, setModesError] = useState<string | null>(null);
  const [frequentNotes, setFrequentNotes] = useState<FrequentNote[]>([]);
  const [hideBalances, setHideBalances] = useState(false);
  const [lastModeId, setLastModeIdState] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [transactionsResetVersion, setTransactionsResetVersion] = useState(0);
  const prefsLoadedForRef = useRef<string | null>(null);

  // Load or reset per-user state whenever auth user changes.
  useEffect(() => {
    let alive = true;
    if (!userId) {
      prefsLoadedForRef.current = null;
      setModes([]);
      setModesError(null);
      setModesLoading(false);
      setFrequentNotes([]);
      setHideBalances(false);
      setLastModeIdState(null);
      setLastSyncedAt(0);
      setDataVersion(0);
      return;
    }

    loadUiPrefs(userId).then((prefs) => {
      if (!alive) return;
      prefsLoadedForRef.current = userId;
      setHideBalances(prefs.hideBalances);
      setLastModeIdState(prefs.lastModeId);
      setLastSyncedAt(prefs.lastSyncedAt);
    });

    return () => {
      alive = false;
    };
  }, [userId]);

  // Persist UI preferences whenever they change for the signed-in user.
  useEffect(() => {
    if (!userId || prefsLoadedForRef.current !== userId) return;
    saveUiPrefs(userId, { hideBalances, lastModeId, lastSyncedAt });
  }, [userId, hideBalances, lastModeId, lastSyncedAt]);

  const refreshModes = useCallback(
    async (options?: { skipCache?: boolean }): Promise<TransactionMode[]> => {
      if (!userId) return [];
      setModesLoading(true);
      setModesError(null);
      try {
        const all: TransactionMode[] = [];
        let offset = 0;
        const limit = 100;
        let hasMore = true;
        while (hasMore && offset < 500) {
          const res = await api.modes.list(
            {
              includeSpending: true,
              tzOffsetMinutes: getTzOffsetMinutes(),
              offset,
              limit,
            },
            options,
          );
          all.push(...res.data);
          hasMore = Boolean(res.meta?.pagination?.hasMore) && res.data.length === limit;
          offset += res.data.length;
          if (res.data.length === 0) break;
        }
        setModes(all);
        return all;
      } catch (err) {
        const message = err instanceof Error ? err.message : "Could not load accounts.";
        setModesError(message);
        return [];
      } finally {
        setModesLoading(false);
      }
    },
    [userId],
  );

  const refreshFrequentNotes = useCallback(async (): Promise<FrequentNote[]> => {
    if (!userId) return [];
    try {
      const res = await api.transactions.frequentNotes({ minCount: 2, limit: 5 });
      setFrequentNotes(res.data);
      return res.data;
    } catch {
      return [];
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    refreshModes();
    refreshFrequentNotes();
  }, [userId, dataVersion, refreshModes, refreshFrequentNotes]);

  const invalidateData = useCallback(() => {
    setDataVersion((v) => v + 1);
  }, []);

  const toggleHide = useCallback(() => {
    setHideBalances((prev) => !prev);
  }, []);

  const setLastModeId = useCallback((id: string | null) => {
    setLastModeIdState(id);
  }, []);

  const triggerTransactionsReset = useCallback(() => {
    setTransactionsResetVersion((v) => v + 1);
  }, []);

  const syncNow = useCallback(async (): Promise<SyncBidirectionalResponse> => {
    setSyncing(true);
    try {
      const { data } = await api.sync.bidirectional({
        since: lastSyncedAt,
        limit: 100,
        recalculateBalances: true,
      });
      setLastSyncedAt(data.serverTime || Date.now());
      clearApiCache();
      setDataVersion((v) => v + 1);
      return data;
    } finally {
      setSyncing(false);
    }
  }, [lastSyncedAt]);

  const value = useMemo<Store>(
    () => ({
      currency,
      dataVersion,
      invalidateData,
      modes,
      modesLoading,
      modesError,
      refreshModes,
      frequentNotes,
      refreshFrequentNotes,
      hideBalances,
      toggleHide,
      lastModeId,
      setLastModeId,
      lastSyncedAt,
      syncing,
      syncNow,
      transactionsResetVersion,
      triggerTransactionsReset,
    }),
    [
      currency,
      dataVersion,
      invalidateData,
      modes,
      modesLoading,
      modesError,
      refreshModes,
      frequentNotes,
      refreshFrequentNotes,
      hideBalances,
      toggleHide,
      lastModeId,
      setLastModeId,
      lastSyncedAt,
      syncing,
      syncNow,
      transactionsResetVersion,
      triggerTransactionsReset,
    ],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore must be used inside StoreProvider");
  return store;
}
