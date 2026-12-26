import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  SectionList,
  Text,
  View,
} from "react-native";
import Swipeable from "react-native-gesture-handler/ReanimatedSwipeable";

import {
  accountSymbol,
  Badge,
  Chip,
  ErrorCard,
  Icon,
  LoadingState,
  ScreenTitle,
  tabular,
  TxnRow,
  useTabPadding,
} from "@/components/app/parts";
import { TrendChart } from "@/components/charts";
import { DateField, EmptyState } from "@/components/native";
import { TabActionFab } from "@/components/tab-action";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import {
  api,
  ApiError,
  generateIdempotencyKey,
  type AnalysisData,
  type AnalysisDuration,
  type AnalysisGranularity,
  type Transaction,
  type TransactionSection,
  type TransactionSort,
  type TransactionSummary,
  type TransactionType,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { deliverExportFile } from "@/lib/exportFile";
import { error as hapticError, success, tick, warning } from "@/lib/haptics";
import {
  addDays,
  dayLabelFromKey,
  endOfDay,
  formatAmount,
  formatAnalysisBucket,
  formatCompactAmount,
  getTzOffsetMinutes,
  mergeTransactionSections,
  shortDate,
  startOfDay,
  startOfMonth,
} from "@/lib/ledger";
import { useStore } from "@/lib/store";
import { tabAction } from "@/lib/tabs";
import { useDepth, useThemeColors } from "@/lib/theme";

type Range = "all" | "week" | "month" | "last" | "year" | "custom";
const RANGES: { value: Range; label: string }[] = [
  { value: "all", label: "Any date" },
  { value: "week", label: "Last 7 days" },
  { value: "month", label: "This month" },
  { value: "last", label: "Last month" },
  { value: "year", label: "This year" },
  { value: "custom", label: "Custom" },
];

const SORT_OPTIONS: { value: TransactionSort; label: string }[] = [
  { value: "date_desc", label: "Newest" },
  { value: "date_asc", label: "Oldest" },
  { value: "amount_desc", label: "Highest" },
  { value: "amount_asc", label: "Lowest" },
];

const PAGE_SIZE = 20;

function rangeBounds(
  range: Range,
  now: Date,
  customFrom: Date,
  customTo: Date,
): { startDate?: number; endDate?: number } {
  if (range === "week") {
    return { startDate: startOfDay(addDays(now, -6)).getTime(), endDate: endOfDay(now).getTime() };
  }
  if (range === "month") {
    return { startDate: startOfMonth(now).getTime(), endDate: endOfDay(now).getTime() };
  }
  if (range === "last") {
    return {
      startDate: new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime(),
      endDate: startOfMonth(now).getTime() - 1,
    };
  }
  if (range === "year") {
    return {
      startDate: new Date(now.getFullYear(), 0, 1).getTime(),
      endDate: endOfDay(now).getTime(),
    };
  }
  if (range === "custom") {
    const start = customFrom <= customTo ? startOfDay(customFrom) : startOfDay(customTo);
    const end = customFrom <= customTo ? endOfDay(customTo) : endOfDay(customFrom);
    return { startDate: start.getTime(), endDate: end.getTime() };
  }
  return {};
}

function chartQueryForRange(
  range: Range,
  now: Date,
  customFrom: Date,
  customTo: Date,
): { durationType: AnalysisDuration; startDate?: number; endDate?: number; granularity: AnalysisGranularity } {
  if (range === "week") {
    return { durationType: "rolling7", granularity: "day" };
  }
  if (range === "month") {
    return { durationType: "monthly", granularity: "day" };
  }
  if (range === "year") {
    return { durationType: "yearly", granularity: "month" };
  }
  if (range === "last" || range === "custom") {
    const bounds = rangeBounds(range, now, customFrom, customTo);
    const spanDays =
      bounds.startDate !== undefined && bounds.endDate !== undefined
        ? Math.ceil((bounds.endDate - bounds.startDate) / 86400000)
        : 30;
    return {
      durationType: "custom",
      startDate: bounds.startDate,
      endDate: bounds.endDate,
      granularity: spanDays > 92 ? "month" : spanDays > 35 ? "week" : "day",
    };
  }
  // "Any date" defaults the chart view to the last 30 days so the line chart stays readable.
  return {
    durationType: "custom",
    startDate: startOfDay(addDays(now, -29)).getTime(),
    endDate: endOfDay(now).getTime(),
    granularity: "day",
  };
}

interface DisplaySection {
  key: string;
  title: string;
  net: number | null;
  data: Transaction[];
}

export default function TransactionsScreen() {
  const params = useLocalSearchParams<{
    showChart?: string;
    modeId?: string;
    filterType?: string;
    startDate?: string;
    endDate?: string;
    tabTitle?: string;
  }>();

  const auth = useAuth();
  const store = useStore();
  const { modes, hideBalances: hidden, currency, dataVersion, transactionsResetVersion } = store;
  const c = useThemeColors();
  const depth = useDepth();
  const pad = useTabPadding();
  const toast = useToast();

  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [type, setType] = useState<TransactionType | "all">("all");
  const [modeId, setModeId] = useState<string | null>(null);
  const [range, setRange] = useState<Range>("all");
  const [customFrom, setCustomFrom] = useState(() => addDays(startOfDay(new Date()), -29));
  const [customTo, setCustomTo] = useState(() => new Date());
  const [chart, setChart] = useState(false);
  const [sort, setSort] = useState<TransactionSort>("date_desc");
  const [customTitle, setCustomTitle] = useState<string | null>(null);

  const [serverSections, setServerSections] = useState<TransactionSection[]>([]);
  const [flatItems, setFlatItems] = useState<Transaction[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [totalCount, setTotalCount] = useState<number | null>(null);
  const [summary, setSummary] = useState<TransactionSummary | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const [chartData, setChartData] = useState<AnalysisData | null>(null);
  const [chartLoading, setChartLoading] = useState(false);

  const reqSeqRef = useRef(0);
  const chartSeqRef = useRef(0);
  const lastResetRef = useRef(transactionsResetVersion);

  const byId = useMemo(() => new Map(modes.map((a) => [a.id, a])), [modes]);
  const isGrouped = sort === "date_desc" || sort === "date_asc";

  const clear = useCallback(() => {
    setQuery("");
    setDebouncedQuery("");
    setType("all");
    setModeId(null);
    setRange("all");
    setSort("date_desc");
    setChart(false);
    setCustomTitle(null);
    setSummary(null);
  }, []);

  // Apply deep-link drill-down params from Analysis screen.
  useEffect(() => {
    const hasDrilldown = Boolean(params.showChart || params.modeId || params.filterType || params.startDate || params.endDate || params.tabTitle);
    if (!hasDrilldown) return;

    if (params.showChart === "true") setChart(true);
    else if (params.showChart === "false") setChart(false);

    if (params.modeId) setModeId(params.modeId);
    if (params.tabTitle) setCustomTitle(params.tabTitle);

    const parsedStart = params.startDate ? Number(params.startDate) : NaN;
    const parsedEnd = params.endDate ? Number(params.endDate) : NaN;
    if (params.filterType === "custom" && Number.isFinite(parsedStart) && Number.isFinite(parsedEnd)) {
      setRange("custom");
      setCustomFrom(new Date(parsedStart));
      setCustomTo(new Date(parsedEnd));
    }
  }, [params.showChart, params.modeId, params.filterType, params.startDate, params.endDate, params.tabTitle]);

  // Reset filters & chart when the user re-taps the Transactions tab.
  useEffect(() => {
    if (transactionsResetVersion === lastResetRef.current) return;
    lastResetRef.current = transactionsResetVersion;
    clear();
  }, [transactionsResetVersion, clear]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);

  const fetchPage = useCallback(
    async (options: { reset: boolean; cursor?: string | null; refresh?: boolean; skipCache?: boolean }) => {
      if (!auth.user) return;
      const seq = options.reset ? ++reqSeqRef.current : reqSeqRef.current;

      if (options.refresh) setRefreshing(true);
      else if (options.reset) setLoading(true);
      else setLoadingMore(true);

      if (options.reset) setErrorMsg(null);

      const bounds = rangeBounds(range, new Date(), customFrom, customTo);
      const queryParams = {
        modeId: modeId ?? undefined,
        type: type === "all" ? undefined : type,
        search: debouncedQuery || undefined,
        startDate: bounds.startDate,
        endDate: bounds.endDate,
        sort,
        cursor: options.reset ? undefined : options.cursor ?? undefined,
        limit: PAGE_SIZE,
        tzOffsetMinutes: getTzOffsetMinutes(),
      };

      try {
        if (isGrouped) {
          const res = await api.transactions.listGrouped(queryParams, { skipCache: options.skipCache });
          if (seq !== reqSeqRef.current) return;
          setServerSections((prev) => (options.reset ? res.data.sections : mergeTransactionSections(prev, res.data.sections)));
          setFlatItems((prev) => {
            if (options.reset) return res.data.items;
            const seen = new Set(prev.map((t) => t.id));
            return [...prev, ...res.data.items.filter((t) => !seen.has(t.id))];
          });
          setNextCursor(res.meta?.pagination?.nextCursor ?? null);
          setHasMore(Boolean(res.meta?.pagination?.hasMore));
          setTotalCount(res.meta?.pagination?.totalCount ?? res.meta?.summary?.totalCount ?? null);
          if (res.meta?.summary) setSummary(res.meta.summary);
          else if (options.reset) setSummary(null);
        } else {
          const res = await api.transactions.list(queryParams, { skipCache: options.skipCache });
          if (seq !== reqSeqRef.current) return;
          setServerSections([]);
          setFlatItems((prev) => {
            if (options.reset) return res.data;
            const seen = new Set(prev.map((t) => t.id));
            return [...prev, ...res.data.filter((t) => !seen.has(t.id))];
          });
          setNextCursor(res.meta?.pagination?.nextCursor ?? null);
          setHasMore(Boolean(res.meta?.pagination?.hasMore));
          setTotalCount(res.meta?.pagination?.totalCount ?? res.meta?.summary?.totalCount ?? null);
          if (res.meta?.summary) setSummary(res.meta.summary);
          else if (options.reset) setSummary(null);
        }
      } catch (err) {
        if (seq !== reqSeqRef.current) return;
        setErrorMsg(err instanceof ApiError ? err.userMessage : "Could not load transactions.");
      } finally {
        if (seq === reqSeqRef.current) {
          setLoading(false);
          setLoadingMore(false);
          setRefreshing(false);
        }
      }
    },
    [auth.user, modeId, type, debouncedQuery, range, customFrom, customTo, sort, isGrouped],
  );

  useEffect(() => {
    fetchPage({ reset: true });
  }, [fetchPage, dataVersion]);

  // Filter-aware chart data from `/analysis` matching active account, date range, and type filters.
  useEffect(() => {
    if (!chart || !auth.user) return;
    const seq = ++chartSeqRef.current;
    setChartLoading(true);

    const cfg = chartQueryForRange(range, new Date(), customFrom, customTo);
    api.analysis
      .get({
        durationType: cfg.durationType,
        startDate: cfg.startDate,
        endDate: cfg.endDate,
        granularity: cfg.granularity,
        fillGaps: true,
        modeIds: modeId ?? undefined,
        type: type === "all" ? undefined : type,
        tzOffsetMinutes: getTzOffsetMinutes(),
      })
      .then((res) => {
        if (seq !== chartSeqRef.current) return;
        setChartData(res.data);
      })
      .catch(() => {
        if (seq === chartSeqRef.current) setChartData(null);
      })
      .finally(() => {
        if (seq === chartSeqRef.current) setChartLoading(false);
      });
  }, [chart, auth.user, modeId, type, range, customFrom, customTo, dataVersion]);

  const sections = useMemo<DisplaySection[]>(() => {
    const now = new Date();
    if (isGrouped) {
      return serverSections.map((s) => ({
        key: s.date,
        title: dayLabelFromKey(s.date, now),
        net: s.net,
        data: s.items,
      }));
    }
    if (flatItems.length === 0) return [];
    const label = SORT_OPTIONS.find((o) => o.value === sort)?.label ?? "Results";
    return [{ key: "flat", title: `Sorted by ${label.toLowerCase()}`, net: null, data: flatItems }];
  }, [isGrouped, serverSections, flatItems, sort]);

  const trendPoints = useMemo(() => {
    if (!chartData) return [];
    const list = chartData.transactionsByDate;
    const stride = Math.max(1, Math.ceil(list.length / 6));
    return list.map((b, i) => {
      const formatted = formatAnalysisBucket(b.date, chartData.period.granularity);
      return {
        x: formatted.label,
        y: type === "in" ? b.income : b.expense,
        tick: i % stride === 0 || i === list.length - 1 ? formatted.tick : undefined,
      };
    });
  }, [chartData, type]);

  const chartPeriodLabel = chartData
    ? `${shortDate(new Date(chartData.period.startDate))} – ${shortDate(new Date(chartData.period.endDate))}`
    : "";

  const remove = async (txn: Transaction) => {
    warning();
    try {
      const { data } = await api.transactions.delete(txn.id);
      setServerSections((prev) =>
        prev
          .map((s) => {
            const nextItems = s.items.filter((i) => i.id !== txn.id);
            if (nextItems.length === s.items.length) return s;
            const delta = txn.isExcluded ? 0 : txn.type === "in" ? -txn.amount : txn.amount;
            return {
              ...s,
              items: nextItems,
              net: Math.round((s.net + delta) * 100) / 100,
            };
          })
          .filter((s) => s.items.length > 0),
      );
      setFlatItems((prev) => prev.filter((i) => i.id !== txn.id));
      store.invalidateData();

      if (data.deleted.transferId) {
        toast.show({ message: "Transfer entry deleted" });
        return;
      }

      toast.show({
        message: "Transaction deleted",
        action: {
          label: "Undo",
          onPress: async () => {
            try {
              await api.transactions.create(
                {
                  id: data.deleted.id,
                  modeId: data.deleted.modeId,
                  amount: data.deleted.amount,
                  type: data.deleted.type,
                  category: data.deleted.category,
                  note: data.deleted.note,
                  date: data.deleted.date,
                  isExcluded: data.deleted.isExcluded,
                  tzOffsetMinutes: getTzOffsetMinutes(),
                },
                generateIdempotencyKey("undo"),
              );
              store.invalidateData();
              success();
              toast.show({ message: "Transaction restored" });
            } catch {
              hapticError();
              toast.show({ message: "Could not restore transaction" });
            }
          },
        },
      });
    } catch (err) {
      hapticError();
      toast.show({ message: err instanceof ApiError ? err.userMessage : "Could not delete transaction." });
    }
  };

  const handleExport = async () => {
    if (exporting) return;
    tick();
    setExporting(true);
    try {
      const bounds = rangeBounds(range, new Date(), customFrom, customTo);
      const payload = await api.export.transactions({
        format: "csv",
        modeId: modeId ?? undefined,
        type: type === "all" ? undefined : type,
        startDate: bounds.startDate,
        endDate: bounds.endDate,
      });
      const shared = await deliverExportFile(payload);
      if (shared) {
        success();
        toast.show({
          message: payload.totalRows !== null ? `Exported ${payload.totalRows} rows (CSV)` : "Exported CSV",
        });
      }
    } catch (err) {
      hapticError();
      toast.show({ message: err instanceof ApiError ? err.userMessage : "Export failed." });
    } finally {
      setExporting(false);
    }
  };

  const cycleSort = () => {
    tick();
    const idx = SORT_OPTIONS.findIndex((o) => o.value === sort);
    setSort(SORT_OPTIONS[(idx + 1) % SORT_OPTIONS.length].value);
  };

  const loadMore = () => {
    if (!hasMore || loadingMore || loading || !nextCursor) return;
    fetchPage({ reset: false, cursor: nextCursor });
  };

  const filtering = debouncedQuery !== "" || type !== "all" || modeId !== null || range !== "all";
  const sortLabel = SORT_OPTIONS.find((o) => o.value === sort)?.label ?? "Newest";
  const showVal = (v: number, sign = false) => (hidden ? "••••" : formatAmount(v, { currency, sign }));

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} className="bg-background">
      <SectionList
        sections={sections}
        keyExtractor={(t) => t.id}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        stickySectionHeadersEnabled={true}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => fetchPage({ reset: true, refresh: true, skipCache: true })}
            tintColor={c.foreground}
          />
        }
        contentContainerStyle={{ paddingTop: pad.top, paddingBottom: pad.bottom, width: "100%", maxWidth: 640, alignSelf: "center" }}
        ListHeaderComponent={
          <View className="gap-item pb-2">
            <View className="flex-row items-center justify-between px-margin">
              <View className="flex-1 pr-2">
                <ScreenTitle>{customTitle ?? "Transactions"}</ScreenTitle>
                <View className="flex-row items-center gap-2">
                  {totalCount !== null ? (
                    <Text style={tabular} className="text-[13px] text-muted-foreground">
                      {totalCount} {totalCount === 1 ? "entry" : "entries"}
                    </Text>
                  ) : null}
                  {customTitle ? (
                    <Pressable accessibilityRole="button" onPress={() => (tick(), clear())}>
                      <Text className="text-[13px] font-semibold text-foreground underline">Reset</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
              <View className="flex-row items-center gap-2">
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Export transactions as CSV"
                  disabled={exporting}
                  onPress={handleExport}
                  className="h-[44px] w-[44px] items-center justify-center rounded-full bg-secondary active:opacity-70 disabled:opacity-60"
                >
                  {exporting ? (
                    <ActivityIndicator size="small" color={c.foreground} />
                  ) : (
                    <Icon name="square.and.arrow.down" size={20} color={c.foreground} />
                  )}
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={chart ? "Hide chart" : "Show chart"}
                  accessibilityState={{ selected: chart }}
                  onPress={() => {
                    tick();
                    setChart((on) => !on);
                  }}
                  className={`h-[44px] w-[44px] items-center justify-center rounded-full active:opacity-70 ${chart ? "bg-primary" : "bg-secondary"}`}
                >
                  <Icon name={chart ? "chart.bar.fill" : "chart.bar"} size={22} color={chart ? c.primaryForeground : c.foreground} />
                </Pressable>
              </View>
            </View>

            <View className="px-margin">
              <Input
                accessibilityLabel="Search transactions"
                value={query}
                onChangeText={setQuery}
                placeholder="Search notes, categories, or amount"
                returnKeyType="search"
                autoCorrect={false}
                className="text-[17px]"
              />
            </View>

            {debouncedQuery !== "" && summary && !loading && summary.totalCount > 0 ? (
              <View className="gap-1.5 px-margin">
                <View className="flex-row gap-item">
                  <View style={depth} className="flex-1 gap-1 rounded-card bg-card p-3">
                    <View className="flex-row items-center justify-between gap-2">
                      <View className="flex-row items-center gap-2">
                        <Badge icon="arrow.down" color={c.incomeFill} size={24} />
                        <Text className="text-[13px] font-medium text-muted-foreground">Income</Text>
                      </View>
                      <Text style={tabular} className="text-[12px] text-muted-foreground">
                        {summary.inCount}
                      </Text>
                    </View>
                    <Text style={tabular} numberOfLines={1} adjustsFontSizeToFit className="text-[20px] font-bold text-income">
                      {showVal(summary.totalIn)}
                    </Text>
                  </View>
                  <View style={depth} className="flex-1 gap-1 rounded-card bg-card p-3">
                    <View className="flex-row items-center justify-between gap-2">
                      <View className="flex-row items-center gap-2">
                        <Badge icon="arrow.up" color={c.expenseFill} size={24} />
                        <Text className="text-[13px] font-medium text-muted-foreground">Expenses</Text>
                      </View>
                      <Text style={tabular} className="text-[12px] text-muted-foreground">
                        {summary.outCount}
                      </Text>
                    </View>
                    <Text style={tabular} numberOfLines={1} adjustsFontSizeToFit className="text-[20px] font-bold text-expense">
                      {showVal(summary.totalOut)}
                    </Text>
                  </View>
                </View>
                <View className="flex-row items-center justify-between px-1">
                  <Text style={tabular} className="text-[12px] text-muted-foreground">
                    {summary.totalCount} {summary.totalCount === 1 ? "match" : "matches"}
                  </Text>
                  <Text
                    style={tabular}
                    className={`text-[12px] font-semibold ${summary.net >= 0 ? "text-income" : "text-expense"}`}
                  >
                    Net {showVal(summary.net, true)}
                  </Text>
                </View>
              </View>
            ) : null}

            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
              <Chip
                label="All"
                selected={type === "all" && !modeId}
                onPress={() => {
                  tick();
                  setType("all");
                  setModeId(null);
                  setCustomTitle(null);
                }}
              />
              <Chip
                label="Income"
                selected={type === "in"}
                onPress={() => {
                  tick();
                  setType(type === "in" ? "all" : "in");
                }}
              />
              <Chip
                label="Expense"
                selected={type === "out"}
                onPress={() => {
                  tick();
                  setType(type === "out" ? "all" : "out");
                }}
              />
              {modes.map((a) => (
                <Chip
                  key={a.id}
                  label={a.name}
                  icon={accountSymbol(a.icon)}
                  color={a.color}
                  selected={modeId === a.id}
                  onPress={() => {
                    tick();
                    setCustomTitle(null);
                    setModeId(modeId === a.id ? null : a.id);
                  }}
                />
              ))}
            </ScrollView>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
              <Chip label={`Sort: ${sortLabel}`} icon="arrow.up.arrow.down" selected={sort !== "date_desc"} onPress={cycleSort} />
              {RANGES.map((r) => (
                <Chip
                  key={r.value}
                  label={r.label}
                  icon={r.value === "all" || r.value === "custom" ? "calendar" : undefined}
                  selected={range === r.value}
                  onPress={() => {
                    tick();
                    setRange(r.value);
                  }}
                />
              ))}
            </ScrollView>

            {range === "custom" ? (
              <View style={depth} className="mx-margin rounded-card bg-card px-inset py-1">
                <DateField label="Start date" value={customFrom} onChange={(d) => (tick(), setCustomFrom(d))} mode="date" />
                <View className="h-hairline bg-border" />
                <DateField label="End date" value={customTo} onChange={(d) => (tick(), setCustomTo(d))} mode="date" />
              </View>
            ) : null}

            {errorMsg ? (
              <View className="px-margin">
                <ErrorCard message={errorMsg} onRetry={() => fetchPage({ reset: true, skipCache: true })} />
              </View>
            ) : null}

            {chart ? (
              <View className="gap-item px-margin pt-2">
                {chartLoading ? (
                  <LoadingState label="Loading chart..." />
                ) : chartData ? (
                  <>
                    <View className="flex-row gap-item">
                      <View style={depth} className="flex-1 gap-1 rounded-card bg-card p-inset">
                        <View className="flex-row items-center gap-2">
                          <Badge icon="arrow.down" color={c.incomeFill} size={24} />
                          <Text className="text-[13px] font-medium text-muted-foreground">Income</Text>
                        </View>
                        <Text style={tabular} numberOfLines={1} adjustsFontSizeToFit className="text-[20px] font-bold text-income">
                          {showVal(chartData.totalIncome)}
                        </Text>
                      </View>
                      <View style={depth} className="flex-1 gap-1 rounded-card bg-card p-inset">
                        <View className="flex-row items-center gap-2">
                          <Badge icon="arrow.up" color={c.expenseFill} size={24} />
                          <Text className="text-[13px] font-medium text-muted-foreground">Expenses</Text>
                        </View>
                        <Text style={tabular} numberOfLines={1} adjustsFontSizeToFit className="text-[20px] font-bold text-expense">
                          {showVal(chartData.totalExpense)}
                        </Text>
                      </View>
                    </View>
                    {trendPoints.length > 0 ? (
                      <TrendChart
                        data={trendPoints}
                        color={type === "in" ? c.incomeFill : c.expenseFill}
                        unit=""
                        label={type === "in" ? "Income trend" : "Spending trend"}
                        period={chartPeriodLabel}
                        value={type === "in" ? chartData.totalIncome : chartData.totalExpense}
                        format={(v) => formatAmount(v, { currency })}
                        formatTick={(v) => formatCompactAmount(v, currency)}
                        summary={
                          chartData.transactionCount > 0
                            ? `${chartData.transactionCount} entries from ${chartPeriodLabel}.`
                            : "No activity in this filtered range."
                        }
                        accessibilityLabel="Filtered transactions trend chart"
                        area
                      />
                    ) : null}
                  </>
                ) : null}
              </View>
            ) : null}
          </View>
        }
        renderSectionHeader={({ section }) => (
          <View className="flex-row items-baseline justify-between border-b-hairline border-border/50 bg-background px-margin pb-1.5 pt-inset">
            <Text accessibilityRole="header" className="text-[15px] font-semibold text-foreground">
              {section.title}
            </Text>
            {section.net !== null && !hidden ? (
              <Text style={tabular} className="text-[13px] text-muted-foreground">
                {formatAmount(section.net, { sign: true, currency })}
              </Text>
            ) : null}
          </View>
        )}
        ItemSeparatorComponent={() => <View className="ml-[72px] mr-margin h-hairline bg-border" />}
        renderItem={({ item }) => (
          <Swipeable
            friction={1.6}
            overshootRight={false}
            renderRightActions={() => (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Delete transaction"
                onPress={() => remove(item)}
                style={{ width: 88 }}
                className="items-center justify-center gap-1 bg-destructive active:opacity-80"
              >
                <Icon name="trash.fill" size={20} color={c.destructiveForeground} />
                <Text className="text-[13px] font-semibold text-destructive-foreground">Delete</Text>
              </Pressable>
            )}
          >
            <TxnRow
              txn={item}
              account={byId.get(item.modeId)}
              when={isGrouped ? "time" : "date"}
              hidden={hidden}
              currency={currency}
              onPress={() => router.push({ pathname: "/transaction", params: { id: item.id } })}
            />
          </Swipeable>
        )}
        ListFooterComponent={
          loadingMore ? (
            <View className="items-center py-6">
              <ActivityIndicator size="small" color={c.foreground} />
            </View>
          ) : null
        }
        ListEmptyComponent={
          loading ? (
            <LoadingState label="Loading transactions..." />
          ) : (
            <View className="px-margin pt-group">
              {filtering ? (
                <EmptyState
                  title="Nothing matches"
                  systemImage="magnifyingglass"
                  description="Try another word, or clear the filters to see everything."
                  action={{ label: "Clear filters", onPress: clear }}
                />
              ) : (
                <EmptyState
                  title="No transactions yet"
                  systemImage="banknote"
                  description="What you spend and earn will be listed here, day by day."
                  action={{ label: "Add a transaction", onPress: () => router.push("/transaction") }}
                />
              )}
            </View>
          )
        }
      />
      <TabActionFab action={tabAction} />
    </KeyboardAvoidingView>
  );
}
