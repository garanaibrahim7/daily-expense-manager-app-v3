import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Pressable, RefreshControl, Text, View } from "react-native";

import { accountSymbol, Badge, ErrorCard, Icon, LimitBar, LoadingState, ScreenTitle, tabular, useTabPadding } from "@/components/app/parts";
import { TabActionFab } from "@/components/tab-action";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { api, ApiError, type TransactionMode } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { error as hapticError, impact, success, tick, warning } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { formatAmount, getTzOffsetMinutes } from "@/lib/ledger";
import { useStore } from "@/lib/store";
import { tabAction } from "@/lib/tabs";
import { useDepth, useThemeColors } from "@/lib/theme";

const PAGE_LIMIT = 50;

export default function AccountsScreen() {
  const auth = useAuth();
  const store = useStore();
  const { hideBalances: hidden, currency, dataVersion, syncing, lastSyncedAt } = store;
  const c = useThemeColors();
  const depth = useDepth();
  const pad = useTabPadding();
  const toast = useToast();

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [items, setItems] = useState<TransactionMode[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [recalculating, setRecalculating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const reqSeqRef = useRef(0);

  const show = (value: number) => (hidden ? "••••••" : formatAmount(value, { currency }));

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchModes = useCallback(
    async (options: { reset: boolean; nextOffset?: number; refresh?: boolean; skipCache?: boolean }) => {
      if (!auth.user) return;
      const seq = options.reset ? ++reqSeqRef.current : reqSeqRef.current;

      if (options.refresh) setRefreshing(true);
      else if (options.reset) setLoading(true);
      else setLoadingMore(true);

      if (options.reset) setErrorMsg(null);

      try {
        const res = await api.modes.list(
          {
            search: debouncedSearch || undefined,
            includeSpending: true,
            tzOffsetMinutes: getTzOffsetMinutes(),
            offset: options.reset ? 0 : options.nextOffset ?? 0,
            limit: PAGE_LIMIT,
          },
          { skipCache: options.skipCache },
        );
        if (seq !== reqSeqRef.current) return;
        setItems((prev) => {
          if (options.reset) return res.data;
          const seen = new Set(prev.map((m) => m.id));
          return [...prev, ...res.data.filter((m) => !seen.has(m.id))];
        });
        setOffset((options.reset ? 0 : options.nextOffset ?? 0) + res.data.length);
        setHasMore(Boolean(res.meta?.pagination?.hasMore));
      } catch (err) {
        if (seq !== reqSeqRef.current) return;
        setErrorMsg(err instanceof ApiError ? err.userMessage : "Could not load accounts.");
      } finally {
        if (seq === reqSeqRef.current) {
          setLoading(false);
          setLoadingMore(false);
          setRefreshing(false);
        }
      }
    },
    [auth.user, debouncedSearch],
  );

  useEffect(() => {
    fetchModes({ reset: true });
  }, [fetchModes, dataVersion]);

  const handleSync = async () => {
    if (syncing) return;
    tick();
    try {
      const result = await store.syncNow();
      success();
      const message = `Uploaded ${result.uploaded} and downloaded ${result.downloaded} items.`;
      Alert.alert("Sync Complete", message);
    } catch (err) {
      hapticError();
      toast.show({ message: err instanceof ApiError ? err.userMessage : "Sync failed. Please try again." });
    }
  };

  const handleSignOut = () => {
    warning();
    Alert.alert("Sign out?", "Are you sure you want to sign out of this device?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign out",
        style: "destructive",
        onPress: async () => {
          try {
            await auth.logout();
          } catch (err) {
            hapticError();
            toast.show({ message: err instanceof ApiError ? err.userMessage : "Could not sign out." });
          }
        },
      },
    ]);
  };

  const handleRecalculateAll = async () => {
    if (recalculating) return;
    tick();
    setRecalculating(true);
    try {
      const { data } = await api.modes.recalculateAll();
      store.invalidateData();
      success();
      toast.show({
        message:
          data.corrected > 0
            ? `Checked ${data.checked} accounts, fixed ${data.corrected}`
            : `All ${data.checked} accounts are balanced`,
      });
    } catch (err) {
      hapticError();
      toast.show({ message: err instanceof ApiError ? err.userMessage : "Could not recalculate balances." });
    } finally {
      setRecalculating(false);
    }
  };

  const loadMore = () => {
    if (!hasMore || loadingMore || loading) return;
    fetchModes({ reset: false, nextOffset: offset });
  };

  const lastSyncLabel =
    lastSyncedAt > 0
      ? `Last synced ${new Date(lastSyncedAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`
      : "Ready to sync with backend";

  return (
    <View className="flex-1 bg-background">
      <FlatList
        data={items}
        keyExtractor={(a) => a.id}
        contentInsetAdjustmentBehavior="automatic"
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              fetchModes({ reset: true, refresh: true, skipCache: true });
              store.refreshModes({ skipCache: true });
            }}
            tintColor={c.foreground}
          />
        }
        contentContainerStyle={[readable, { paddingTop: pad.top, paddingBottom: pad.bottom, paddingHorizontal: 20, gap: 12 }]}
        ListHeaderComponent={
          <View className="gap-item pb-1">
            <View className="flex-row items-center justify-between">
              <ScreenTitle>Accounts</ScreenTitle>
              <View className="flex-row items-center gap-2">
                {items.length >= 2 ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Transfer between accounts"
                    onPress={() => {
                      impact();
                      router.push({ pathname: "/transaction", params: { mode: "transfer" } });
                    }}
                    className="h-[44px] w-[44px] items-center justify-center rounded-full bg-secondary active:opacity-70"
                  >
                    <Icon name="arrow.left.arrow.right" size={20} color={c.foreground} />
                  </Pressable>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Recalculate all balances"
                  disabled={recalculating}
                  onPress={handleRecalculateAll}
                  className="h-[44px] w-[44px] items-center justify-center rounded-full bg-secondary active:opacity-70 disabled:opacity-60"
                >
                  {recalculating ? (
                    <ActivityIndicator size="small" color={c.foreground} />
                  ) : (
                    <Icon name="arrow.triangle.2.circlepath" size={20} color={c.foreground} />
                  )}
                </Pressable>
              </View>
            </View>

            {/* Inline Profile Summary, Sync Data & Sign Out */}
            <View style={depth} className="gap-item rounded-card bg-card p-inset">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open profile settings"
                onPress={() => {
                  impact();
                  router.push("/profile");
                }}
                className="flex-row items-center gap-item active:opacity-75"
              >
                <Badge icon="person.circle" color={c.primary} size={46} />
                <View className="flex-1">
                  <Text numberOfLines={1} className="text-[17px] font-bold text-foreground">
                    {auth.user?.displayName || "Pocket User"}
                  </Text>
                  <Text numberOfLines={1} className="text-[13px] text-muted-foreground">
                    {auth.user?.email}
                  </Text>
                  <Text className="text-[11px] text-muted-foreground">{lastSyncLabel}</Text>
                </View>
                <Icon name="chevron.right" size={16} color={c.mutedForeground} />
              </Pressable>

              <View className="flex-row gap-2">
                <Pressable
                  accessibilityRole="button"
                  disabled={syncing}
                  onPress={handleSync}
                  className="min-h-[44px] flex-1 flex-row items-center justify-center gap-2 rounded-control bg-primary active:opacity-80 disabled:opacity-60"
                >
                  {syncing ? (
                    <ActivityIndicator size="small" color={c.primaryForeground} />
                  ) : (
                    <Icon name="arrow.triangle.2.circlepath" size={16} color={c.primaryForeground} />
                  )}
                  <Text className="text-[14px] font-semibold text-primary-foreground">
                    {syncing ? "Syncing..." : "Sync Data"}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={handleSignOut}
                  className="min-h-[44px] flex-row items-center justify-center gap-1.5 rounded-control bg-secondary px-4 active:opacity-70"
                >
                  <Icon name="rectangle.portrait.and.arrow.right" size={16} color={c.destructive} />
                  <Text className="text-[14px] font-semibold text-destructive">Sign Out</Text>
                </Pressable>
              </View>
            </View>

            <Input
              accessibilityLabel="Search accounts"
              value={search}
              onChangeText={setSearch}
              placeholder="Search accounts"
              returnKeyType="search"
              autoCorrect={false}
              className="text-[17px]"
            />
            {errorMsg ? <ErrorCard message={errorMsg} onRetry={() => fetchModes({ reset: true, skipCache: true })} /> : null}
          </View>
        }
        ListEmptyComponent={
          loading ? (
            <LoadingState label="Loading accounts..." />
          ) : (
            <Text className="py-2 text-[17px] text-muted-foreground">
              {debouncedSearch ? "No accounts match your search." : "Your wallets, bank accounts and cards will appear here."}
            </Text>
          )
        }
        renderItem={({ item }) => {
          const base = Math.max(item.currentBalance, item.initialBalance);
          const ratio = base > 0 ? Math.max(0.03, Math.min(1, Math.max(0, item.currentBalance) / base)) : 0;

          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${item.name}, balance ${hidden ? "hidden" : formatAmount(item.currentBalance, { currency })}. Edit`}
              onPress={() => {
                impact();
                router.push({ pathname: "/account", params: { id: item.id } });
              }}
              style={depth}
              className="gap-item rounded-card bg-card p-inset active:opacity-80"
            >
              <View className="flex-row items-center gap-item">
                <Badge icon={accountSymbol(item.icon)} color={item.color} size={44} />
                <View className="flex-1">
                  <View className="flex-row items-center gap-2">
                    <Text numberOfLines={1} className="text-[17px] font-semibold text-foreground">
                      {item.name}
                    </Text>
                    <View className={`rounded-full px-2 py-0.5 ${item.isExcludedFromTotal ? "bg-secondary" : "bg-emerald-500/15"}`}>
                      <Text className={`text-[10px] font-bold ${item.isExcludedFromTotal ? "text-muted-foreground" : "text-income"}`}>
                        {item.isExcludedFromTotal ? "HIDDEN" : "ACTIVE"}
                      </Text>
                    </View>
                  </View>
                  <Text style={tabular} className="text-[13px] text-muted-foreground">
                    Started with {show(item.initialBalance)}
                  </Text>
                </View>
                <Text style={tabular} className="text-[22px] font-bold text-foreground">
                  {show(item.currentBalance)}
                </Text>
              </View>

              {item.spendLimit > 0 ? (
                <LimitBar
                  spent={item.monthlySpending?.spent ?? 0}
                  limit={item.spendLimit}
                  status={item.monthlySpending?.status}
                  color={item.color}
                  hidden={hidden}
                  currency={currency}
                />
              ) : (
                <View className="gap-1.5">
                  <View className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <View style={{ width: `${ratio * 100}%`, backgroundColor: item.color }} className="h-1.5 rounded-full" />
                  </View>
                  <Text style={tabular} className="text-[12px] text-muted-foreground">
                    {hidden ? "Balance vs peak/initial" : `${show(item.currentBalance)} of ${show(base)}`}
                  </Text>
                </View>
              )}
            </Pressable>
          );
        }}
        ListFooterComponent={
          <View className="gap-item">
            {loadingMore ? (
              <View className="items-center py-4">
                <ActivityIndicator size="small" color={c.foreground} />
              </View>
            ) : null}
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                impact();
                router.push("/account");
              }}
              className="min-h-[52px] flex-row items-center justify-center gap-2 rounded-control bg-secondary active:opacity-70"
            >
              <Icon name="plus" size={20} color={c.foreground} />
              <Text className="text-[17px] font-semibold text-foreground">New account</Text>
            </Pressable>
            {items.length >= 2 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  impact();
                  router.push({ pathname: "/transaction", params: { mode: "transfer" } });
                }}
                className="min-h-[48px] flex-row items-center justify-center gap-2 rounded-control bg-card active:opacity-70"
              >
                <Icon name="arrow.left.arrow.right" size={18} color={c.foreground} />
                <Text className="text-[16px] font-semibold text-foreground">Transfer between accounts</Text>
              </Pressable>
            ) : null}

            {/* Helpful Tips Card */}
            <View className="mt-1 gap-2 rounded-card bg-secondary p-inset">
              <View className="flex-row items-center gap-2">
                <Icon name="lightbulb" size={18} color={c.foreground} />
                <Text className="text-[15px] font-semibold text-foreground">Tips for managing accounts</Text>
              </View>
              <Text className="text-[13px] leading-[19px] text-muted-foreground">
                • Set your starting amount as the Initial Balance — every income, expense, and transfer updates your Current Balance automatically on the server.
              </Text>
              <Text className="text-[13px] leading-[19px] text-muted-foreground">
                • Turn on "Exclude from total balance" for savings or credit accounts you want marked HIDDEN from the Home Net Balance.
              </Text>
              <Text className="text-[13px] leading-[19px] text-muted-foreground">
                • Use "Sync Data" or "Recalculate" anytime to refresh and verify ledger balances.
              </Text>
            </View>
          </View>
        }
      />
      <TabActionFab action={tabAction} />
    </View>
  );
}
