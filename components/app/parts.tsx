import { ActivityIndicator, Platform, Pressable, Text, View, type ColorValue } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppIcon } from "@/components/app/AppIcon";
import { useTabBarClearance } from "@/components/floating-tab-bar";
import type { SpendLimitAlert, SpendingStatus, Transaction, TransactionMode } from "@/lib/api/types";
import { categoryIcon, normalizeAccountIcon } from "@/lib/catalog";
import { DEFAULT_CURRENCY, formatAmount, limitStateFromStatus, shortDate, timeOfDay } from "@/lib/ledger";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

/** Figures keep their width as they change. */
export const tabular = { fontVariant: ["tabular-nums" as const] };

export function Icon({ name, size = 20, color }: { name: string; size?: number; color: ColorValue }) {
  return <AppIcon name={name} size={size} color={color} />;
}

/** A symbol on a soft tint of its own colour: how every account and category is shown. */
export function Badge({ icon, color, size = 40 }: { icon: string; color: string; size?: number }) {
  return (
    <View
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: `${color}26` }}
      className="items-center justify-center"
    >
      <Icon name={icon} size={size * 0.5} color={color} />
    </View>
  );
}

/** Top and bottom room for a tab screen's scroll content on each platform. */
export function useTabPadding(): { top: number; bottom: number } {
  const insets = useSafeAreaInsets();
  const clearance = useTabBarClearance();
  if (Platform.OS === "ios") return { top: 8, bottom: 24 };
  // Android: room for the floating add button above the bottom bar.
  if (Platform.OS === "android") return { top: insets.top + 8, bottom: 104 };
  return { top: insets.top + 12, bottom: clearance + 24 };
}

export function ScreenTitle({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" className="text-[34px] font-bold leading-[41px] tracking-tight text-foreground">
      {children}
    </Text>
  );
}

export function SectionTitle({ children, action }: { children: string; action?: { label: string; onPress: () => void } }) {
  return (
    <View className="min-h-[44px] flex-row items-center justify-between">
      <Text accessibilityRole="header" className="text-[22px] font-bold text-foreground">
        {children}
      </Text>
      {action ? (
        <Pressable accessibilityRole="button" onPress={action.onPress} className="min-h-[44px] justify-center pl-4 active:opacity-60">
          <Text className="text-[15px] font-semibold text-foreground underline">{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  icon,
  color,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  icon?: string;
  /** An account's colour: the selected chip takes it as its tint. */
  color?: string;
}) {
  const c = useThemeColors();
  const tinted = selected && color;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={tinted ? { backgroundColor: `${color}26`, borderColor: color } : undefined}
      className={cn(
        "min-h-[44px] flex-row items-center gap-2 rounded-full border px-4 active:opacity-70",
        selected ? "border-primary bg-primary" : "border-transparent bg-secondary",
      )}
    >
      {icon ? <Icon name={icon} size={18} color={tinted ? color : selected ? c.primaryForeground : (color ?? c.foreground)} /> : null}
      <Text className={cn("text-[15px] font-semibold", selected && !tinted ? "text-primary-foreground" : "text-foreground")}>{label}</Text>
    </Pressable>
  );
}

/** A month's spending against an account's server-computed limit and alert status. */
export function LimitBar({
  spent,
  limit,
  status,
  color,
  hidden,
  currency = DEFAULT_CURRENCY,
}: {
  spent: number;
  limit: number;
  status?: SpendingStatus;
  color: string;
  hidden?: boolean;
  currency?: string;
}) {
  const c = useThemeColors();
  const state = limitStateFromStatus(status, spent, limit);
  const fill = state === "over" ? c.expenseFill : state === "near" ? "#f59e0b" : color;
  const share = limit > 0 ? Math.max(0.03, Math.min(1, spent / limit)) : 0;
  const fmt = (v: number) => formatAmount(v, { currency });
  return (
    <View
      accessible
      accessibilityLabel={`Spent ${fmt(spent)} of ${fmt(limit)} monthly limit${state === "over" ? ", over the limit" : state === "near" ? ", close to the limit" : ""}`}
      className="gap-1.5"
    >
      <View className="h-1.5 overflow-hidden rounded-full bg-muted">
        <View style={{ width: `${share * 100}%`, backgroundColor: fill }} className="h-1.5 rounded-full" />
      </View>
      <View className="flex-row items-center gap-1">
        {state !== "ok" ? <Icon name="exclamationmark.triangle.fill" size={13} color={fill} /> : null}
        <Text style={tabular} className={cn("flex-1 text-[13px]", state === "over" ? "font-semibold text-expense" : "text-muted-foreground")}>
          {hidden
            ? state === "over"
              ? "Over the limit"
              : state === "near"
                ? "Close to the limit"
                : "Within the limit"
            : state === "over"
              ? `${fmt(spent - limit)} over ${fmt(limit)}`
              : `${fmt(spent)} of ${fmt(limit)}`}
        </Text>
      </View>
    </View>
  );
}

/** One transaction row rendered from backend Transaction data. */
export function TxnRow({
  txn,
  account,
  modeName,
  modeColor,
  onPress,
  when = "date",
  hidden,
  currency = DEFAULT_CURRENCY,
}: {
  txn: Transaction;
  account?: TransactionMode;
  modeName?: string | null;
  modeColor?: string | null;
  onPress: () => void;
  when?: "date" | "time";
  hidden?: boolean;
  currency?: string;
}) {
  const date = new Date(txn.date);
  const income = txn.type === "in";
  const isTransfer = Boolean(txn.transferId);
  const amount = hidden ? "••••" : formatAmount(txn.amount, { currency });
  const resolvedAccountName = account?.name ?? modeName ?? "Deleted account";
  const resolvedColor = account?.color ?? modeColor ?? "#64748b";
  const icon = isTransfer ? "arrow.left.arrow.right" : categoryIcon(txn.type, txn.category);
  const title = txn.note || (isTransfer ? (txn.transferRole === "source" ? "Transfer out" : "Transfer in") : txn.category || (income ? "Income" : "Expense"));
  const badgeText = isTransfer ? "Transfer" : txn.isExcluded ? "Not in totals" : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${income ? "income" : "expense"} ${formatAmount(txn.amount, { currency })}, ${resolvedAccountName}, ${shortDate(date)}`}
      onPress={onPress}
      className="min-h-[64px] flex-row items-center gap-item bg-background px-margin py-2 active:bg-secondary"
    >
      <Badge icon={icon} color={resolvedColor} />
      <View className="flex-1">
        <Text numberOfLines={1} className="text-[17px] font-medium text-foreground">
          {title}
        </Text>
        <Text numberOfLines={1} className="text-[13px] text-muted-foreground">
          {resolvedAccountName}, {when === "time" ? timeOfDay(date) : shortDate(date)}
        </Text>
      </View>
      <View className="items-end">
        <Text
          style={tabular}
          className={cn("text-[17px] font-semibold", txn.isExcluded ? "text-muted-foreground" : income ? "text-income" : "text-expense")}
        >
          {income ? "+" : "−"}
          {amount}
        </Text>
        {badgeText ? <Text className="text-[13px] text-muted-foreground">{badgeText}</Text> : null}
      </View>
    </Pressable>
  );
}

/** Compact banner for server-returned spend limit alerts. */
export function AlertBanner({
  alert,
  onPress,
}: {
  alert: SpendLimitAlert;
  onPress?: () => void;
}) {
  const c = useThemeColors();
  const exceeded = alert.type === "spend_limit_exceeded";
  const accent = exceeded ? c.expenseFill : "#f59e0b";
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : "text"}
      onPress={onPress}
      style={{ borderColor: `${accent}55`, backgroundColor: `${accent}14` }}
      className="flex-row items-center gap-item rounded-card border px-inset py-3 active:opacity-80"
    >
      <Icon name="exclamationmark.triangle.fill" size={18} color={accent} />
      <View className="flex-1">
        <Text className="text-[14px] font-semibold text-foreground">{alert.modeName}</Text>
        <Text className="text-[13px] text-muted-foreground">{alert.message}</Text>
      </View>
      {onPress ? <Icon name="chevron.right" size={16} color={c.mutedForeground} /> : null}
    </Pressable>
  );
}

/** Consistent error banner with an optional Retry action. */
export function ErrorCard({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const c = useThemeColors();
  return (
    <View className="gap-item rounded-card bg-secondary p-inset">
      <View className="flex-row items-center gap-2">
        <Icon name="exclamationmark.triangle.fill" size={18} color={c.expenseFill} />
        <Text className="flex-1 text-[15px] text-foreground">{message}</Text>
      </View>
      {onRetry ? (
        <Pressable
          accessibilityRole="button"
          onPress={onRetry}
          className="min-h-[44px] items-center justify-center rounded-control bg-primary active:opacity-80"
        >
          <Text className="text-[15px] font-semibold text-primary-foreground">Try again</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Full-area spinner for initial API loads. */
export function LoadingState({ label = "Loading..." }: { label?: string }) {
  const c = useThemeColors();
  return (
    <View className="flex-1 items-center justify-center gap-3 py-12">
      <ActivityIndicator size="small" color={c.foreground} />
      <Text className="text-[15px] text-muted-foreground">{label}</Text>
    </View>
  );
}

/** Helper to safely display backend account icons across iOS, Android, and Web. */
export function accountSymbol(icon: string | null | undefined): string {
  return normalizeAccountIcon(icon);
}
