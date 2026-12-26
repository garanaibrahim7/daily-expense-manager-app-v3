import { router } from "expo-router";
import { colorScheme } from "nativewind";
import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";

import {
  accountSymbol,
  AlertBanner,
  Badge,
  ErrorCard,
  Icon,
  LimitBar,
  LoadingState,
  SectionTitle,
  tabular,
  TxnRow,
  useTabPadding,
} from "@/components/app/parts";
import { TabActionFab } from "@/components/tab-action";
import { api, ApiError, type DashboardData } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { impact, tick } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { formatAmount, getTzOffsetMinutes, longDate, monthName } from "@/lib/ledger";
import { useStore } from "@/lib/store";
import { tabAction } from "@/lib/tabs";
import { useAppColorScheme, useDepth, useThemeColors } from "@/lib/theme";

export default function HomeScreen() {
  const auth = useAuth();
  const store = useStore();
  const { hideBalances: hidden, currency, dataVersion } = store;
  const scheme = useAppColorScheme();
  const c = useThemeColors();
  const depth = useDepth();
  const pad = useTabPadding();

  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const reqSeqRef = useRef(0);

  const loadDashboard = useCallback(async (options?: { refresh?: boolean; skipCache?: boolean }) => {
    const seq = ++reqSeqRef.current;
    if (options?.refresh) setRefreshing(true);
    else setLoading((prev) => (prev ? true : false));
    setErrorMsg(null);
    try {
      const res = await api.dashboard.get(
        {
          recentLimit: 8,
          accountPreviewLimit: 10,
          tzOffsetMinutes: getTzOffsetMinutes(),
        },
        { skipCache: options?.skipCache },
      );
      if (seq !== reqSeqRef.current) return;
      setDashboard(res.data);
    } catch (err) {
      if (seq !== reqSeqRef.current) return;
      setErrorMsg(err instanceof ApiError ? err.userMessage : "Could not load your dashboard.");
    } finally {
      if (seq === reqSeqRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!auth.user) return;
    loadDashboard();
  }, [auth.user, dataVersion, loadDashboard]);

  const onRefresh = useCallback(() => {
    loadDashboard({ refresh: true, skipCache: true });
    store.refreshModes({ skipCache: true });
  }, [loadDashboard, store]);

  const toggleTheme = useCallback(() => {
    tick();
    const next = scheme === "dark" ? "light" : "dark";
    colorScheme.set(next);
    auth.updateProfile({ themePreference: next }).catch(() => {});
  }, [scheme, auth]);

  const now = new Date();
  const show = (value: number, sign = false) => (hidden ? "••••••" : formatAmount(value, { currency, sign }));
  const byId = new Map((dashboard?.accounts ?? []).map((a) => [a.id, a]));
  const insight = dashboard?.spendingInsight;
  const summary = dashboard?.monthlySummary;

  const formatDelta = (percent: number) => {
    if (!Number.isFinite(percent) || percent === 0) return "Same as last month";
    const arrow = percent > 0 ? "↑" : "↓";
    return `${arrow} ${Math.abs(Math.round(percent))}% vs last month`;
  };

  return (
    <View className="flex-1 bg-background">
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.foreground} />}
        contentContainerStyle={[readable, { paddingTop: pad.top, paddingBottom: pad.bottom }]}
      >
        <View className="flex-row items-center justify-between px-margin">
          <View>
            <Text className="text-[15px] font-medium text-muted-foreground">{longDate(now)}</Text>
            {auth.user?.displayName ? (
              <Text className="text-[13px] text-muted-foreground">Hi, {auth.user.displayName}</Text>
            ) : null}
          </View>
          <View className="flex-row items-center gap-2">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={scheme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              onPress={toggleTheme}
              className="h-[44px] w-[44px] items-center justify-center rounded-full bg-secondary active:opacity-70"
            >
              <Icon name={scheme === "dark" ? "sun.max" : "moon"} size={20} color={c.foreground} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Profile and settings"
              onPress={() => {
                impact();
                router.push("/profile");
              }}
              className="h-[44px] w-[44px] items-center justify-center rounded-full bg-secondary active:opacity-70"
            >
              <Icon name="person.circle" size={24} color={c.foreground} />
            </Pressable>
          </View>
        </View>

        {errorMsg ? (
          <View className="mt-item px-margin">
            <ErrorCard message={errorMsg} onRetry={() => loadDashboard({ skipCache: true })} />
          </View>
        ) : null}

        {loading && !dashboard ? (
          <LoadingState label="Loading your finances..." />
        ) : dashboard ? (
          <>
            {/* The balance card: the one dark surface, in both appearances. */}
            <View style={depth} className="mx-margin mt-item rounded-hero bg-[#0f172a] p-margin dark:bg-[#1e293b]">
              <View className="flex-row items-center justify-between">
                <Text className="text-[15px] font-medium text-[#cbd5e1]">Net balance</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={hidden ? "Show balances" : "Hide balances"}
                  onPress={() => {
                    tick();
                    store.toggleHide();
                  }}
                  className="-mr-2 -mt-2 h-[44px] w-[44px] items-center justify-center rounded-full active:bg-white/10"
                >
                  <Icon name={hidden ? "eye.slash" : "eye"} size={22} color="#f8fafc" />
                </Pressable>
              </View>
              <Text
                style={[tabular, { fontSize: 44, lineHeight: 54, letterSpacing: -1 }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                className="font-bold text-[#f8fafc]"
              >
                {show(dashboard.totalBalance)}
              </Text>
              <View className="mt-1 flex-row flex-wrap items-center justify-between gap-2">
                <Text className="text-[13px] text-[#cbd5e1]">
                  {dashboard.accountCount === 0
                    ? "Add an account to begin"
                    : `Across ${dashboard.accountCount} ${dashboard.accountCount === 1 ? "account" : "accounts"}`}
                </Text>
                {dashboard.totalExcludedBalance !== 0 ? (
                  <Text style={tabular} className="text-[13px] text-[#94a3b8]">
                    {show(dashboard.totalExcludedBalance)} excluded
                  </Text>
                ) : null}
              </View>
            </View>

            {summary ? (
              <View className="mt-item flex-row gap-item px-margin">
                <View className="flex-1 gap-1.5 rounded-card bg-card p-inset" style={depth}>
                  <View className="flex-row items-center gap-2">
                    <Badge icon="arrow.down" color={c.incomeFill} size={28} />
                    <Text className="flex-1 text-[13px] font-medium text-muted-foreground">
                      Income, {monthName(now.getMonth(), true)}
                    </Text>
                  </View>
                  <Text style={tabular} numberOfLines={1} adjustsFontSizeToFit className="text-[22px] font-bold text-income">
                    {show(summary.income)}
                  </Text>
                  <Text style={tabular} className="text-[12px] text-muted-foreground">
                    Net {show(summary.net, true)}
                  </Text>
                </View>

                <View className="flex-1 gap-1.5 rounded-card bg-card p-inset" style={depth}>
                  <View className="flex-row items-center gap-2">
                    <Badge icon="arrow.up" color={c.expenseFill} size={28} />
                    <Text className="flex-1 text-[13px] font-medium text-muted-foreground">
                      Expenses, {monthName(now.getMonth(), true)}
                    </Text>
                  </View>
                  <Text style={tabular} numberOfLines={1} adjustsFontSizeToFit className="text-[22px] font-bold text-expense">
                    {show(summary.expense)}
                  </Text>
                  <Text style={tabular} className="text-[12px] text-muted-foreground">
                    {hidden ? "MoM hidden" : formatDelta(summary.expenseDeltaPercent)}
                  </Text>
                </View>
              </View>
            ) : null}

            {/* Bento Quick-Action Shortcuts */}
            <View className="mt-item gap-item px-margin">
              <View className="flex-row gap-item">
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    impact();
                    router.push("/analysis");
                  }}
                  style={depth}
                  className="flex-1 gap-2 rounded-card bg-card p-inset active:opacity-80"
                >
                  <Badge icon="chart.bar.fill" color="#2563eb" size={34} />
                  <View>
                    <Text className="text-[15px] font-semibold text-foreground">Monthly Analysis</Text>
                    <Text className="text-[12px] text-muted-foreground">Breakdowns & trends</Text>
                  </View>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    impact();
                    router.push({ pathname: "/transaction", params: { mode: "transfer" } });
                  }}
                  style={depth}
                  className="flex-1 gap-2 rounded-card bg-card p-inset active:opacity-80"
                >
                  <Badge icon="arrow.left.arrow.right" color="#7c3aed" size={34} />
                  <View>
                    <Text className="text-[15px] font-semibold text-foreground">Transfer Funds</Text>
                    <Text className="text-[12px] text-muted-foreground">Move between accounts</Text>
                  </View>
                </Pressable>
              </View>

              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  impact();
                  router.push({ pathname: "/transaction", params: { mode: "out" } });
                }}
                style={depth}
                className="flex-row items-center gap-item rounded-card bg-card px-inset py-3.5 active:opacity-80"
              >
                <Badge icon="plus" color={c.expenseFill} size={36} />
                <View className="flex-1">
                  <Text className="text-[16px] font-semibold text-foreground">Quick Entry</Text>
                  <Text className="text-[12px] text-muted-foreground">Log an expense in seconds</Text>
                </View>
                <Icon name="chevron.right" size={16} color={c.mutedForeground} />
              </Pressable>
            </View>

            {insight ? (
              <View style={depth} className="mx-margin mt-item gap-2 rounded-card bg-card p-inset">
                <View className="flex-row items-center justify-between gap-2">
                  <View className="flex-row items-center gap-2">
                    <Badge
                      icon={insight.direction === "up" ? "chart.line.uptrend.xyaxis" : insight.direction === "down" ? "arrow.down" : "minus"}
                      color={insight.direction === "up" ? c.expenseFill : insight.direction === "down" ? c.incomeFill : c.mutedForeground}
                      size={28}
                    />
                    <Text className="text-[14px] font-semibold text-foreground">7-day spending insight</Text>
                  </View>
                  {insight.percentChange !== 0 && !hidden ? (
                    <Text
                      style={tabular}
                      className={`text-[13px] font-semibold ${insight.direction === "up" ? "text-expense" : "text-income"}`}
                    >
                      {insight.direction === "up" ? "+" : "−"}
                      {Math.abs(Math.round(insight.percentChange))}%
                    </Text>
                  ) : null}
                </View>
                <Text className="text-[14px] text-muted-foreground">{insight.message}</Text>
                <View className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <View
                    style={{
                      width: `${Math.max(0, Math.min(100, insight.progressPercent))}%`,
                      backgroundColor: insight.direction === "up" ? c.expenseFill : c.incomeFill,
                    }}
                    className="h-1.5 rounded-full"
                  />
                </View>
                {!hidden ? (
                  <Text style={tabular} className="text-[12px] text-muted-foreground">
                    This week {show(insight.currentWeekExpense)} · Previous week {show(insight.previousWeekExpense)}
                  </Text>
                ) : null}
              </View>
            ) : null}

            {dashboard.alerts.length > 0 ? (
              <View className="mt-item gap-2 px-margin">
                {dashboard.alerts.map((alert) => (
                  <AlertBanner
                    key={`${alert.modeId}-${alert.year}-${alert.month}`}
                    alert={alert}
                    onPress={() => router.push({ pathname: "/account", params: { id: alert.modeId } })}
                  />
                ))}
              </View>
            ) : null}

            <View className="mt-group px-margin">
              <SectionTitle
                action={{ label: "Manage", onPress: () => router.push("/accounts") }}
              >
                Accounts
              </SectionTitle>
            </View>
            {dashboard.accounts.length === 0 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push("/account")}
                className="mx-margin min-h-[64px] flex-row items-center gap-item rounded-card bg-card p-inset active:opacity-70"
              >
                <Badge icon="plus" color={c.foreground} />
                <Text className="flex-1 text-[17px] font-medium text-foreground">Add your first account</Text>
              </Pressable>
            ) : (
              <FlatList
                horizontal
                data={dashboard.accounts}
                keyExtractor={(a) => a.id}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 20, gap: 12, paddingBottom: 12, paddingTop: 4 }}
                renderItem={({ item }) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${item.name}, ${item.isExcludedFromTotal ? "hidden from total" : "active"}, balance ${hidden ? "hidden" : formatAmount(item.currentBalance, { currency })}. Tap to add transaction.`}
                    onPress={() => {
                      impact();
                      router.push({ pathname: "/transaction", params: { mode: "out", defaultModeId: item.id } });
                    }}
                    style={[depth, { width: 178 }]}
                    className="gap-item rounded-card bg-card p-inset active:opacity-80"
                  >
                    <View className="flex-row items-center justify-between gap-2">
                      <Badge icon={accountSymbol(item.icon)} color={item.color} size={36} />
                      <View
                        className={`rounded-full px-2 py-0.5 ${item.isExcludedFromTotal ? "bg-secondary" : "bg-emerald-500/15"}`}
                      >
                        <Text
                          className={`text-[10px] font-bold tracking-wide ${item.isExcludedFromTotal ? "text-muted-foreground" : "text-income"}`}
                        >
                          {item.isExcludedFromTotal ? "HIDDEN" : "ACTIVE"}
                        </Text>
                      </View>
                    </View>
                    <View>
                      <Text numberOfLines={1} className="text-[15px] font-medium text-muted-foreground">
                        {item.name}
                      </Text>
                      <Text style={tabular} numberOfLines={1} adjustsFontSizeToFit className="text-[22px] font-bold text-foreground">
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
                      <Text className="text-[13px] text-muted-foreground">Tap to log entry</Text>
                    )}
                  </Pressable>
                )}
              />
            )}

            <View className="mt-group px-margin">
              <SectionTitle
                action={dashboard.recentTransactions.length ? { label: "See all", onPress: () => router.push("/transactions") } : undefined}
              >
                Recent
              </SectionTitle>
            </View>
            {dashboard.recentTransactions.length === 0 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push("/transaction")}
                className="mx-margin min-h-[64px] flex-row items-center gap-item rounded-card bg-card p-inset active:opacity-70"
              >
                <Badge icon="plus" color={c.foreground} />
                <Text className="flex-1 text-[17px] font-medium text-foreground">Add your first transaction</Text>
              </Pressable>
            ) : (
              dashboard.recentTransactions.map((t, i) => (
                <View key={t.id}>
                  {i ? <View className="ml-[72px] mr-margin h-hairline bg-border" /> : null}
                  <TxnRow
                    txn={t}
                    account={byId.get(t.modeId)}
                    modeName={t.modeName}
                    modeColor={t.modeColor}
                    hidden={hidden}
                    currency={currency}
                    onPress={() => router.push({ pathname: "/transaction", params: { id: t.id } })}
                  />
                </View>
              ))
            )}
          </>
        ) : null}
      </ScrollView>
      <TabActionFab action={tabAction} />
    </View>
  );
}
