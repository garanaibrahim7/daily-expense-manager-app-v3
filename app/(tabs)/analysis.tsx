import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";

import {
  accountSymbol,
  Badge,
  Chip,
  ErrorCard,
  Icon,
  LoadingState,
  ScreenTitle,
  SectionTitle,
  tabular,
  useTabPadding,
} from "@/components/app/parts";
import { DateField, SegmentedControl } from "@/components/native";
import { TabActionFab } from "@/components/tab-action";
import { api, ApiError, type AccountInsightsData, type AnalysisData, type AnalysisDuration, type AnalysisGranularity } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { categoryIcon } from "@/lib/catalog";
import { impact, tick } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import {
  addDays,
  endOfDay,
  formatAmount,
  formatAnalysisBucket,
  formatCompactAmount,
  getTzOffsetMinutes,
  shortDate,
  startOfDay,
  startOfMonth,
} from "@/lib/ledger";
import { useStore } from "@/lib/store";
import { tabAction } from "@/lib/tabs";
import { useDepth, useThemeColors } from "@/lib/theme";

type Frame = "weekly" | "monthly" | "yearly" | "custom";

function frameGranularity(frame: Frame): AnalysisGranularity | undefined {
  if (frame === "weekly") return "day";
  if (frame === "monthly") return "week";
  if (frame === "yearly") return "month";
  return undefined;
}

export default function AnalysisScreen() {
  const auth = useAuth();
  const { modes, hideBalances: hidden, currency, dataVersion } = useStore();
  const c = useThemeColors();
  const depth = useDepth();
  const pad = useTabPadding();

  const [frame, setFrame] = useState<Frame>("monthly");
  const [picked, setPicked] = useState<string[]>([]);
  const [from, setFrom] = useState(() => addDays(startOfDay(new Date()), -29));
  const [to, setTo] = useState(() => new Date());
  const [selected, setSelected] = useState<number | null>(null);

  const [analysis, setAnalysis] = useState<AnalysisData | null>(null);
  const [insights, setInsights] = useState<AccountInsightsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const reqSeqRef = useRef(0);

  const show = (value: number, sign = false) => (hidden ? "••••" : formatAmount(value, { sign, currency }));
  const modeById = useMemo(() => new Map(modes.map((m) => [m.id, m])), [modes]);

  const loadData = useCallback(
    async (options?: { refresh?: boolean; skipCache?: boolean }) => {
      if (!auth.user) return;
      const seq = ++reqSeqRef.current;
      if (options?.refresh) setRefreshing(true);
      else setLoading((prev) => (prev ? true : false));
      setErrorMsg(null);

      const start = from <= to ? startOfDay(from) : startOfDay(to);
      const end = from <= to ? endOfDay(to) : endOfDay(from);
      const durationType: AnalysisDuration = frame;

      try {
        const [analysisRes, insightsRes] = await Promise.all([
          api.analysis.get(
            {
              durationType,
              startDate: frame === "custom" ? start.getTime() : undefined,
              endDate: frame === "custom" ? end.getTime() : undefined,
              modeIds: picked.length ? picked.join(",") : undefined,
              granularity: frameGranularity(frame),
              fillGaps: true,
              tzOffsetMinutes: getTzOffsetMinutes(),
            },
            { skipCache: options?.skipCache },
          ),
          api.analysis.accountInsights({ tzOffsetMinutes: getTzOffsetMinutes() }, { skipCache: options?.skipCache }),
        ]);
        if (seq !== reqSeqRef.current) return;
        setAnalysis(analysisRes.data);
        setInsights(insightsRes.data);
      } catch (err) {
        if (seq !== reqSeqRef.current) return;
        setErrorMsg(err instanceof ApiError ? err.userMessage : "Could not load analysis.");
      } finally {
        if (seq === reqSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [auth.user, frame, from, to, picked],
  );

  useEffect(() => {
    loadData();
  }, [loadData, dataVersion]);

  const drillDownToLastMonth = useCallback((modeId: string, modeName: string) => {
    impact();
    const now = new Date();
    const prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
    const prevEnd = startOfMonth(now).getTime() - 1;
    router.push({
      pathname: "/(tabs)/transactions",
      params: {
        showChart: "true",
        modeId,
        filterType: "custom",
        startDate: String(prevStart),
        endDate: String(prevEnd),
        tabTitle: `${modeName} - Last Month`,
      },
    });
  }, []);

  const bars = useMemo(() => {
    if (!analysis) return [];
    return analysis.transactionsByDate.map((b) => ({
      ...b,
      ...formatAnalysisBucket(b.date, analysis.period.granularity),
    }));
  }, [analysis]);

  const peak = Math.max(1, ...bars.map((b) => Math.max(b.income, b.expense)));
  const focus = selected !== null && selected < bars.length ? bars[selected] : null;
  const periodLabel = analysis
    ? `${shortDate(new Date(analysis.period.startDate))} – ${shortDate(new Date(analysis.period.endDate))}`
    : "";
  const reading = focus
    ? { label: focus.label, income: focus.income, expense: focus.expense }
    : { label: periodLabel, income: analysis?.totalIncome ?? 0, expense: analysis?.totalExpense ?? 0 };

  const perAccount = analysis?.transactionsByMode ?? [];
  const widestAccount = Math.max(1, ...perAccount.map((p) => Math.max(p.income, p.expense)));
  const byCategory = analysis?.transactionsByCategory ?? [];
  const widestCategory = Math.max(1, ...byCategory.map((cItem) => Math.max(cItem.expense, cItem.income)));

  const changeFrame = (next: Frame) => {
    tick();
    setFrame(next);
    setSelected(null);
  };

  return (
    <View className="flex-1 bg-background">
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadData({ refresh: true, skipCache: true })}
            tintColor={c.foreground}
          />
        }
        contentContainerStyle={[readable, { paddingTop: pad.top, paddingBottom: pad.bottom }]}
      >
        <View className="gap-item px-margin">
          <ScreenTitle>Analysis</ScreenTitle>

          {/* Prominent Period Spend Hero Header */}
          {analysis ? (
            <View style={depth} className="rounded-hero bg-[#0f172a] p-margin dark:bg-[#1e293b]">
              <Text className="text-[14px] font-medium text-[#cbd5e1]">
                Total spent{periodLabel ? ` · ${periodLabel}` : ""}
              </Text>
              <Text
                style={[tabular, { fontSize: 40, lineHeight: 48, letterSpacing: -1 }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                className="font-bold text-[#f8fafc]"
              >
                {show(analysis.totalExpense)}
              </Text>
              <View className="mt-1 flex-row items-center justify-between gap-2">
                <Text style={tabular} className="text-[13px] text-[#cbd5e1]">
                  Income {show(analysis.totalIncome)}
                </Text>
                <Text
                  style={tabular}
                  className={`text-[13px] font-semibold ${analysis.balance >= 0 ? "text-emerald-400" : "text-rose-400"}`}
                >
                  Net {show(analysis.balance, true)}
                </Text>
              </View>
            </View>
          ) : null}

          <SegmentedControl
            options={[
              { label: "Weekly", value: "weekly" },
              { label: "Monthly", value: "monthly" },
              { label: "Yearly", value: "yearly" },
              { label: "Custom", value: "custom" },
            ]}
            value={frame}
            onChange={changeFrame}
          />
          {frame === "custom" ? (
            <View className="rounded-card bg-card px-inset py-1">
              <DateField label="From" value={from} onChange={(d) => (tick(), setFrom(d), setSelected(null))} mode="date" />
              <View className="h-hairline bg-border" />
              <DateField label="To" value={to} onChange={(d) => (tick(), setTo(d), setSelected(null))} mode="date" />
            </View>
          ) : null}
        </View>

        {modes.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mt-item" contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
            <Chip
              label="All accounts"
              selected={picked.length === 0}
              onPress={() => {
                tick();
                setPicked([]);
                setSelected(null);
              }}
            />
            {modes.map((a) => (
              <Chip
                key={a.id}
                label={a.name}
                icon={accountSymbol(a.icon)}
                color={a.color}
                selected={picked.includes(a.id)}
                onPress={() => {
                  tick();
                  setSelected(null);
                  setPicked((list) => (list.includes(a.id) ? list.filter((id) => id !== a.id) : [...list, a.id]));
                }}
              />
            ))}
          </ScrollView>
        ) : null}

        {errorMsg ? (
          <View className="mt-item px-margin">
            <ErrorCard message={errorMsg} onRetry={() => loadData({ skipCache: true })} />
          </View>
        ) : null}

        {loading && !analysis ? (
          <LoadingState label="Loading analysis..." />
        ) : analysis ? (
          <>
            <View style={depth} className="mx-margin mt-inset rounded-card bg-card p-inset">
              <Text className="text-[13px] font-medium text-muted-foreground">{reading.label}</Text>
              <View className="mt-1 flex-row gap-inset">
                <View className="flex-1">
                  <View className="flex-row items-center gap-1.5">
                    <View style={{ backgroundColor: c.incomeFill }} className="h-2.5 w-2.5 rounded-full" />
                    <Text className="text-[13px] text-muted-foreground">Income</Text>
                  </View>
                  <Text style={tabular} numberOfLines={1} adjustsFontSizeToFit className="text-[22px] font-bold text-income">
                    {show(reading.income)}
                  </Text>
                </View>
                <View className="flex-1">
                  <View className="flex-row items-center gap-1.5">
                    <View style={{ backgroundColor: c.expenseFill }} className="h-2.5 w-2.5 rounded-full" />
                    <Text className="text-[13px] text-muted-foreground">Expenses</Text>
                  </View>
                  <Text style={tabular} numberOfLines={1} adjustsFontSizeToFit className="text-[22px] font-bold text-expense">
                    {show(reading.expense)}
                  </Text>
                </View>
              </View>

              <View className="mt-inset flex-row" accessibilityRole="summary">
                <View className="flex-1 flex-row items-end" style={{ height: 168 }}>
                  {bars.map((b, i) => {
                    const dim = focus !== null && selected !== i;
                    return (
                      <Pressable
                        key={`${b.date}-${i}`}
                        accessibilityRole="button"
                        accessibilityLabel={`${b.label}: income ${formatAmount(b.income, { currency })}, expenses ${formatAmount(b.expense, { currency })}`}
                        accessibilityState={{ selected: selected === i }}
                        onPress={() => {
                          tick();
                          setSelected(selected === i ? null : i);
                        }}
                        style={{ opacity: dim ? 0.35 : 1 }}
                        className="h-full flex-1 items-center justify-end"
                      >
                        <View className="w-full flex-1 flex-row items-end justify-center gap-0.5 border-b-hairline border-border">
                          <View
                            style={{ height: `${Math.max(b.income ? 2 : 0, (b.income / peak) * 100)}%`, backgroundColor: c.incomeFill, maxWidth: 14 }}
                            className="flex-1 rounded-t-[4px]"
                          />
                          <View
                            style={{ height: `${Math.max(b.expense ? 2 : 0, (b.expense / peak) * 100)}%`, backgroundColor: c.expenseFill, maxWidth: 14 }}
                            className="flex-1 rounded-t-[4px]"
                          />
                        </View>
                        <View className="h-[22px] justify-end">
                          {bars.length > 8 && i % 2 ? null : (
                            <Text numberOfLines={1} style={tabular} className="text-[11px] text-muted-foreground">
                              {b.tick}
                            </Text>
                          )}
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
                <View className="justify-between pb-[22px] pl-2">
                  <Text style={tabular} className="text-[11px] text-muted-foreground">
                    {hidden ? "" : formatCompactAmount(peak, currency)}
                  </Text>
                  <Text style={tabular} className="text-[11px] text-muted-foreground">
                    0
                  </Text>
                </View>
              </View>

              <Text className="mt-item text-[15px] text-foreground">
                {analysis.totalIncome === 0 && analysis.totalExpense === 0
                  ? "Nothing recorded in this period."
                  : analysis.balance >= 0
                    ? `You kept ${show(analysis.balance)} of what came in.`
                    : `You spent ${show(-analysis.balance)} more than came in.`}
              </Text>

              <View className="mt-item flex-row gap-item border-t-hairline border-border pt-item">
                <View className="flex-1">
                  <Text className="text-[12px] text-muted-foreground">Avg daily spend</Text>
                  <Text style={tabular} className="text-[15px] font-semibold text-foreground">
                    {show(analysis.averageDailyExpense)}
                  </Text>
                </View>
                <View className="flex-1">
                  <Text className="text-[12px] text-muted-foreground">Savings rate</Text>
                  <Text style={tabular} className="text-[15px] font-semibold text-foreground">
                    {hidden ? "••%" : `${Math.round(analysis.savingsRate)}%`}
                  </Text>
                </View>
                <View className="flex-1">
                  <Text className="text-[12px] text-muted-foreground">Transactions</Text>
                  <Text style={tabular} className="text-[15px] font-semibold text-foreground">
                    {analysis.transactionCount}
                  </Text>
                </View>
              </View>
            </View>

            {byCategory.length > 0 ? (
              <View className="mt-group px-margin">
                <SectionTitle>By category</SectionTitle>
                <View style={depth} className="gap-item rounded-card bg-card p-inset">
                  {byCategory.map((cat) => {
                    const isExpense = cat.expense >= cat.income;
                    const primaryValue = isExpense ? cat.expense : cat.income;
                    const fill = isExpense ? c.expenseFill : c.incomeFill;
                    return (
                      <View key={cat.category} className="gap-1.5">
                        <View className="flex-row items-center gap-item">
                          <Badge icon={categoryIcon(isExpense ? "out" : "in", cat.category)} color={fill} size={32} />
                          <View className="flex-1">
                            <Text className="text-[15px] font-semibold text-foreground">{cat.category}</Text>
                            <Text className="text-[12px] text-muted-foreground">
                              {cat.count} {cat.count === 1 ? "entry" : "entries"}
                              {cat.shareOfExpensePercent > 0 ? ` · ${Math.round(cat.shareOfExpensePercent)}% of spend` : ""}
                            </Text>
                          </View>
                          <Text style={tabular} className={`text-[15px] font-semibold ${isExpense ? "text-expense" : "text-income"}`}>
                            {show(primaryValue)}
                          </Text>
                        </View>
                        <View className="h-1.5 overflow-hidden rounded-full bg-muted">
                          <View style={{ width: `${Math.min(100, (primaryValue / widestCategory) * 100)}%`, backgroundColor: fill }} className="h-1.5 rounded-full" />
                        </View>
                      </View>
                    );
                  })}
                </View>
              </View>
            ) : null}

            <View className="mt-group px-margin">
              <SectionTitle>By account</SectionTitle>
              {perAccount.length === 0 ? (
                <Text className="text-[17px] text-muted-foreground">Add an account to see how each one is doing.</Text>
              ) : (
                <View className="gap-inset">
                  {perAccount.map((item) => {
                    const mode = modeById.get(item.modeId);
                    return (
                      <Pressable
                        key={item.modeId}
                        accessibilityRole="button"
                        accessibilityLabel={`View ${item.modeName} transactions from last month`}
                        onPress={() => drillDownToLastMonth(item.modeId, item.modeName)}
                        style={depth}
                        className="gap-2 rounded-card bg-card p-inset active:opacity-80"
                      >
                        <View className="flex-row items-center gap-item">
                          <Badge icon={accountSymbol(mode?.icon)} color={item.color || mode?.color || "#64748b"} size={36} />
                          <View className="flex-1">
                            <Text className="text-[17px] font-semibold text-foreground">{item.modeName}</Text>
                            <Text className="text-[12px] text-muted-foreground">
                              {item.count} {item.count === 1 ? "entry" : "entries"}
                              {item.shareOfExpensePercent > 0 ? ` · ${Math.round(item.shareOfExpensePercent)}% of spend` : ""}
                            </Text>
                          </View>
                          <Text style={tabular} className={`text-[17px] font-semibold ${item.balance < 0 ? "text-expense" : "text-income"}`}>
                            {show(item.balance, true)}
                          </Text>
                          <Icon name="chevron.right" size={16} color={c.mutedForeground} />
                        </View>
                        {(
                          [
                            { label: "In", value: item.income, fill: c.incomeFill },
                            { label: "Out", value: item.expense, fill: c.expenseFill },
                          ] as const
                        ).map((row) => (
                          <View key={row.label} className="flex-row items-center gap-2">
                            <Text className="w-[28px] text-[13px] text-muted-foreground">{row.label}</Text>
                            <View className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                              <View
                                style={{ width: `${Math.min(100, (row.value / widestAccount) * 100)}%`, backgroundColor: row.fill }}
                                className="h-2 rounded-full"
                              />
                            </View>
                            <Text style={tabular} className="w-[84px] text-right text-[13px] text-foreground">
                              {show(row.value)}
                            </Text>
                          </View>
                        ))}
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>

            {insights && insights.insights.length > 0 ? (
              <View className="mt-group px-margin">
                <SectionTitle>Account insights</SectionTitle>
                <View style={depth} className="gap-item rounded-card bg-card p-inset">
                  <View className="flex-row items-baseline justify-between">
                    <Text className="text-[13px] text-muted-foreground">This month vs last month · Tap to drill down</Text>
                    {insights.topAccountName ? (
                      <Text className="text-[13px] font-semibold text-foreground">Top: {insights.topAccountName}</Text>
                    ) : null}
                  </View>
                  <Text style={tabular} className="text-[15px] text-foreground">
                    Total spend {show(insights.totalCurrentSpend)} (was {show(insights.totalPreviousSpend)})
                  </Text>
                  <View className="gap-item border-t-hairline border-border pt-item">
                    {insights.insights.map((item) => (
                      <Pressable
                        key={item.modeId}
                        accessibilityRole="button"
                        accessibilityLabel={`View ${item.modeName} transactions from last month`}
                        onPress={() => drillDownToLastMonth(item.modeId, item.modeName)}
                        className="flex-row items-center gap-item active:opacity-70"
                      >
                        <Badge icon={accountSymbol(item.icon)} color={item.color} size={32} />
                        <View className="flex-1">
                          <View className="flex-row items-center gap-2">
                            <Text className="text-[15px] font-semibold text-foreground">{item.modeName}</Text>
                            {item.isTopAccount ? (
                              <Text className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-semibold text-foreground">
                                Top spend
                              </Text>
                            ) : null}
                          </View>
                          <Text style={tabular} className="text-[12px] text-muted-foreground">
                            Last month {show(item.prevSpend)} · {Math.round(item.shareOfCurrentSpendPercent)}% share
                          </Text>
                        </View>
                        <View className="items-end">
                          <Text style={tabular} className="text-[15px] font-semibold text-foreground">
                            {show(item.curSpend)}
                          </Text>
                          {!hidden && item.diff !== 0 ? (
                            <Text style={tabular} className={`text-[12px] ${item.diff > 0 ? "text-expense" : "text-income"}`}>
                              {item.diff > 0 ? "+" : "−"}
                              {Math.abs(Math.round(item.percentChange))}%
                            </Text>
                          ) : null}
                        </View>
                        <Icon name="chevron.right" size={16} color={c.mutedForeground} />
                      </Pressable>
                    ))}
                  </View>
                </View>
              </View>
            ) : null}
          </>
        ) : null}
      </ScrollView>
      <TabActionFab action={tabAction} />
    </View>
  );
}
