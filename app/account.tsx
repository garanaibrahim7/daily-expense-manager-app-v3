import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { accountSymbol, Badge, ErrorCard, Icon, LimitBar, LoadingState, tabular } from "@/components/app/parts";
import { Toggle } from "@/components/native";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { api, ApiError, generateIdempotencyKey, type TransactionMode } from "@/lib/api";
import { ACCOUNT_COLORS, ACCOUNT_ICONS } from "@/lib/catalog";
import { error as hapticError, success, tick, warning } from "@/lib/haptics";
import { currencySymbol, formatAmount, getTzOffsetMinutes, parseAmount, parseSignedAmount } from "@/lib/ledger";
import { keyboardScrollProps } from "@/lib/motion";
import { useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

const MAX_MONEY = 999_999_999_999.99;

export default function AccountSheet() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const isEditing = Boolean(id);
  const store = useStore();
  const { currency } = store;
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();

  const [loading, setLoading] = useState(isEditing);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<TransactionMode | null>(null);

  const [name, setName] = useState("");
  const [initial, setInitial] = useState("");
  const [limit, setLimit] = useState("");
  const [color, setColor] = useState(ACCOUNT_COLORS[store.modes.length % ACCOUNT_COLORS.length]);
  const [icon, setIcon] = useState(ACCOUNT_ICONS[0]);
  const [excluded, setExcluded] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [recalculating, setRecalculating] = useState(false);

  const idempotencyKeyRef = useRef(generateIdempotencyKey("mode"));
  const rotateKey = () => {
    idempotencyKeyRef.current = generateIdempotencyKey("mode");
  };

  useEffect(() => {
    if (!id) return;
    let alive = true;
    setLoading(true);
    setLoadError(null);
    api.modes
      .get(id, { includeSpending: true, tzOffsetMinutes: getTzOffsetMinutes() }, { skipCache: true })
      .then(({ data }) => {
        if (!alive) return;
        setEditing(data);
        setName(data.name);
        setInitial(String(data.initialBalance));
        setLimit(data.spendLimit > 0 ? String(data.spendLimit) : "");
        setColor(data.color);
        setIcon(accountSymbol(data.icon));
        setExcluded(data.isExcludedFromTotal);
      })
      .catch((err) => {
        if (!alive) return;
        setLoadError(err instanceof ApiError ? err.userMessage : "Could not load account.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [id]);

  const save = async () => {
    if (submitting) return;
    setErrorMsg("");

    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMsg("Give the account a name.");
      hapticError();
      return;
    }
    if (trimmedName.length > 80) {
      setErrorMsg("Account name must be 80 characters or fewer.");
      hapticError();
      return;
    }

    const initialBalance = parseSignedAmount(initial);
    if (!Number.isFinite(initialBalance) || Math.abs(initialBalance) > MAX_MONEY) {
      setErrorMsg("Enter a valid initial balance.");
      hapticError();
      return;
    }

    const spendLimit = limit.trim() ? parseAmount(limit) : 0;
    if (!Number.isFinite(spendLimit) || spendLimit < 0 || spendLimit > MAX_MONEY) {
      setErrorMsg("Enter a valid monthly spend limit.");
      hapticError();
      return;
    }

    setSubmitting(true);
    try {
      if (editing) {
        await api.modes.update(editing.id, {
          name: trimmedName,
          icon,
          color,
          initialBalance,
          spendLimit,
          isExcludedFromTotal: excluded,
          adjustBalanceForInitialDelta: true,
        });
      } else {
        await api.modes.create(
          {
            name: trimmedName,
            icon,
            color,
            initialBalance,
            spendLimit,
            isExcludedFromTotal: excluded,
          },
          idempotencyKeyRef.current,
        );
      }
      store.invalidateData();
      success();
      router.back();
      toast.show({ message: `${trimmedName} ${editing ? "updated" : "added"}` });
    } catch (err) {
      hapticError();
      setErrorMsg(err instanceof ApiError ? err.userMessage : "Could not save account.");
    } finally {
      setSubmitting(false);
    }
  };

  const recalculate = async () => {
    if (!editing || recalculating) return;
    setRecalculating(true);
    try {
      const { data } = await api.modes.recalculate(editing.id);
      setEditing((prev) => (prev ? { ...prev, ...data.mode, monthlySpending: prev.monthlySpending } : data.mode));
      store.invalidateData();
      success();
      toast.show({
        message: data.corrected
          ? `Balance updated: ${formatAmount(data.previousBalance, { currency })} → ${formatAmount(data.recalculatedBalance, { currency })}`
          : "Balance is already accurate",
      });
    } catch (err) {
      hapticError();
      toast.show({ message: err instanceof ApiError ? err.userMessage : "Could not recalculate balance." });
    } finally {
      setRecalculating(false);
    }
  };

  const confirmRemove = () => {
    if (!editing || submitting) return;
    warning();
    Alert.alert(
      `Delete ${editing.name}?`,
      "This will NOT delete the associated transactions, but they will be orphaned from this account.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            setSubmitting(true);
            try {
              await api.modes.delete(editing.id);
              store.invalidateData();
              router.back();
              toast.show({ message: `${editing.name} deleted` });
            } catch (err) {
              hapticError();
              setErrorMsg(err instanceof ApiError ? err.userMessage : "Could not delete account.");
              setSubmitting(false);
            }
          },
        },
      ],
    );
  };

  if (loading) {
    return (
      <View className="flex-1 bg-background p-margin">
        <LoadingState label="Loading account..." />
      </View>
    );
  }

  if (loadError) {
    return (
      <View className="flex-1 bg-background p-margin">
        <ErrorCard message={loadError} onRetry={() => router.back()} />
      </View>
    );
  }

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      {...keyboardScrollProps}
      contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 20, gap: 12 }}
    >
      {editing ? (
        <View className="gap-2 rounded-card bg-card p-inset">
          <View className="flex-row items-baseline justify-between">
            <Text className="text-[13px] font-medium text-muted-foreground">Current balance</Text>
            <Text style={tabular} className="text-[22px] font-bold text-foreground">
              {formatAmount(editing.currentBalance, { currency })}
            </Text>
          </View>
          {editing.spendLimit > 0 ? (
            <LimitBar
              spent={editing.monthlySpending?.spent ?? 0}
              limit={editing.spendLimit}
              status={editing.monthlySpending?.status}
              color={editing.color}
              currency={currency}
            />
          ) : null}
        </View>
      ) : null}

      <View className="flex-row items-center gap-item">
        <Badge icon={icon} color={color} size={52} />
        <View className="flex-1">
          <Input
            accessibilityLabel="Account name"
            value={name}
            onChangeText={(text) => {
              setName(text);
              setErrorMsg("");
              rotateKey();
            }}
            autoFocus={!editing}
            maxLength={80}
            placeholder="Account name"
            className="text-[17px]"
          />
        </View>
      </View>
      {errorMsg ? <Text className="text-[15px] font-medium text-expense">{errorMsg}</Text> : null}

      <View className="flex-row gap-item">
        <View className="flex-1 gap-1">
          <Text className="text-[13px] font-medium text-muted-foreground">Initial balance</Text>
          <Input
            accessibilityLabel="Initial balance"
            value={initial}
            onChangeText={(text) => {
              setInitial(text);
              rotateKey();
            }}
            keyboardType="numbers-and-punctuation"
            placeholder={`${currencySymbol(currency)}0`}
            className="text-[17px]"
          />
        </View>
        <View className="flex-1 gap-1">
          <Text className="text-[13px] font-medium text-muted-foreground">Monthly limit (optional)</Text>
          <Input
            accessibilityLabel="Monthly spend limit"
            value={limit}
            onChangeText={(text) => {
              setLimit(text);
              rotateKey();
            }}
            keyboardType="decimal-pad"
            placeholder="No limit"
            className="text-[17px]"
          />
        </View>
      </View>

      <Text className="mt-1 text-[13px] font-medium text-muted-foreground">Colour</Text>
      <View className="flex-row flex-wrap gap-2">
        {ACCOUNT_COLORS.map((hue) => {
          const selected = hue === color;
          return (
            <Pressable
              key={hue}
              accessibilityRole="button"
              accessibilityLabel={`Colour ${hue}`}
              accessibilityState={{ selected }}
              onPress={() => {
                tick();
                setColor(hue);
                rotateKey();
              }}
              style={{ borderColor: selected ? hue : "transparent" }}
              className="h-[44px] w-[44px] items-center justify-center rounded-full border-2 active:opacity-70"
            >
              <View style={{ backgroundColor: hue }} className="h-[30px] w-[30px] items-center justify-center rounded-full">
                {selected ? <Icon name="checkmark" size={16} color="#ffffff" /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>

      <Text className="mt-1 text-[13px] font-medium text-muted-foreground">Icon</Text>
      <View className="flex-row flex-wrap gap-2">
        {ACCOUNT_ICONS.map((symbol) => {
          const selected = symbol === icon;
          return (
            <Pressable
              key={symbol}
              accessibilityRole="button"
              accessibilityLabel={`Icon ${symbol}`}
              accessibilityState={{ selected }}
              onPress={() => {
                tick();
                setIcon(symbol);
                rotateKey();
              }}
              style={selected ? { backgroundColor: `${color}26`, borderColor: color } : undefined}
              className="h-[44px] w-[44px] items-center justify-center rounded-control border border-transparent bg-secondary active:opacity-70"
            >
              <Icon name={symbol} size={22} color={selected ? color : c.foreground} />
            </Pressable>
          );
        })}
      </View>

      <View className="rounded-card bg-card px-inset py-2">
        <Toggle
          label="Exclude from total balance"
          detail="Kept out of the net balance on Home"
          value={excluded}
          onChange={(val) => {
            setExcluded(val);
            rotateKey();
          }}
        />
      </View>

      <Pressable
        accessibilityRole="button"
        disabled={submitting}
        onPress={save}
        className="mt-2 min-h-[52px] flex-row items-center justify-center gap-2 rounded-control bg-primary active:opacity-80 disabled:opacity-60"
      >
        {submitting ? <ActivityIndicator size="small" color={c.primaryForeground} /> : null}
        <Text className="text-[17px] font-semibold text-primary-foreground">{editing ? "Save changes" : "Add account"}</Text>
      </Pressable>

      {editing ? (
        <>
          <Pressable
            accessibilityRole="button"
            disabled={recalculating || submitting}
            onPress={recalculate}
            className="min-h-[48px] flex-row items-center justify-center gap-2 rounded-control bg-secondary active:opacity-70 disabled:opacity-60"
          >
            {recalculating ? (
              <ActivityIndicator size="small" color={c.foreground} />
            ) : (
              <Icon name="arrow.triangle.2.circlepath" size={18} color={c.foreground} />
            )}
            <Text className="text-[16px] font-semibold text-foreground">Recalculate balance</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={submitting}
            onPress={confirmRemove}
            className="min-h-[44px] items-center justify-center rounded-control active:bg-secondary disabled:opacity-60"
          >
            <Text className="text-[17px] font-medium text-destructive">Delete account</Text>
          </Pressable>
        </>
      ) : null}
    </ScrollView>
  );
}
