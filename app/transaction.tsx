import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { accountSymbol, Chip, ErrorCard, Icon, LoadingState } from "@/components/app/parts";
import { DateField, SegmentedControl, Toggle } from "@/components/native";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { api, ApiError, generateIdempotencyKey, type SpendLimitAlert, type Transaction, type TransactionType } from "@/lib/api";
import { CATEGORIES } from "@/lib/catalog";
import { error as hapticError, success, tick, warning } from "@/lib/haptics";
import { currencySymbol, formatAmount, getTzOffsetMinutes, parseAmount } from "@/lib/ledger";
import { keyboardScrollProps } from "@/lib/motion";
import { useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

type SheetMode = TransactionType | "transfer";
const MAX_MONEY = 999_999_999_999.99;

export default function TransactionSheet() {
  const { id, mode: initialModeParam, defaultModeId } = useLocalSearchParams<{
    id?: string;
    mode?: SheetMode;
    defaultModeId?: string;
  }>();
  const isEditing = Boolean(id);
  const store = useStore();
  const { modes, currency, frequentNotes } = store;
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();

  const [loadingTxn, setLoadingTxn] = useState(isEditing);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Transaction | null>(null);

  const defaultMode: SheetMode = !isEditing && (initialModeParam === "transfer" || initialModeParam === "in" || initialModeParam === "out")
    ? initialModeParam
    : "out";

  const [sheetMode, setSheetMode] = useState<SheetMode>(defaultMode);
  const [amount, setAmount] = useState("");
  const [modeId, setModeId] = useState("");
  const [targetModeId, setTargetModeId] = useState("");
  const [category, setCategory] = useState<string | null>(CATEGORIES.out[0].name);
  const [note, setNote] = useState("");
  const [date, setDate] = useState(() => new Date());
  const [isExcluded, setIsExcluded] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const defaultAppliedRef = useRef(false);
  const idempotencyKeyRef = useRef(generateIdempotencyKey(defaultMode === "transfer" ? "xfer" : "txn"));
  const rotateKey = (prefix: string) => {
    idempotencyKeyRef.current = generateIdempotencyKey(prefix);
  };

  // Default account selection (applied once): explicit defaultModeId -> "Cash" (case-insensitive) -> first account.
  useEffect(() => {
    if (isEditing || modes.length === 0 || defaultAppliedRef.current) return;
    defaultAppliedRef.current = true;
    const picked =
      (defaultModeId && modes.find((m) => m.id === defaultModeId)?.id) ||
      modes.find((m) => m.name.trim().toLowerCase() === "cash")?.id ||
      modes[0].id;
    setModeId(picked);
  }, [isEditing, modes, defaultModeId]);

  useEffect(() => {
    if (isEditing || modes.length < 2) return;
    setTargetModeId((current) => {
      if (current && current !== modeId && modes.some((m) => m.id === current)) return current;
      return modes.find((m) => m.id !== modeId)?.id ?? "";
    });
  }, [isEditing, modes, modeId]);

  // Load existing transaction directly from backend when editing.
  useEffect(() => {
    if (!id) return;
    let alive = true;
    setLoadingTxn(true);
    setLoadError(null);
    api.transactions
      .get(id, { skipCache: true })
      .then(({ data }) => {
        if (!alive) return;
        setEditing(data);
        setSheetMode(data.type);
        setAmount(String(data.amount));
        setModeId(data.modeId);
        setCategory(data.category);
        setNote(data.note ?? "");
        setDate(new Date(data.date));
        setIsExcluded(data.isExcluded);
      })
      .catch((err) => {
        if (!alive) return;
        setLoadError(err instanceof ApiError ? err.userMessage : "Could not load transaction.");
      })
      .finally(() => {
        if (alive) setLoadingTxn(false);
      });
    return () => {
      alive = false;
    };
  }, [id]);

  const changeMode = (next: SheetMode) => {
    tick();
    setSheetMode(next);
    setErrorMsg("");
    rotateKey(next === "transfer" ? "xfer" : "txn");
    if (next !== "transfer" && category && !CATEGORIES[next].some((k) => k.name === category)) {
      setCategory(CATEGORIES[next][0].name);
    }
  };

  const suggestedNotes = useMemo(() => {
    const trimmed = note.trim().toLowerCase();
    return frequentNotes.filter((item) => {
      const candidate = item.note.toLowerCase();
      if (candidate === trimmed) return false;
      if (!trimmed) return true;
      return candidate.includes(trimmed);
    });
  }, [frequentNotes, note]);

  const showLimitAlerts = (alerts: SpendLimitAlert[]) => {
    for (const alert of alerts) {
      toast.show({
        message: alert.message,
        symbol: "exclamationmark.triangle.fill",
        duration: 5000,
      });
    }
  };

  const save = async () => {
    if (submitting) return;
    setErrorMsg("");

    const value = parseAmount(amount);
    if (value <= 0 || value > MAX_MONEY) {
      setErrorMsg("Enter an amount above zero.");
      hapticError();
      return;
    }

    if (!modeId) {
      setErrorMsg("Add an account first.");
      hapticError();
      return;
    }

    const trimmedNote = note.trim();

    if (sheetMode === "transfer") {
      if (!targetModeId) {
        setErrorMsg("Select a destination account.");
        hapticError();
        return;
      }
      if (modeId === targetModeId) {
        setErrorMsg("Source and destination accounts must be different.");
        hapticError();
        return;
      }
      if (trimmedNote.length > 200) {
        setErrorMsg("Transfer note must be 200 characters or fewer.");
        hapticError();
        return;
      }

      setSubmitting(true);
      try {
        const { data } = await api.transactions.transfer(
          {
            sourceModeId: modeId,
            targetModeId,
            amount: value,
            note: trimmedNote || null,
            date: date.getTime(),
          },
          idempotencyKeyRef.current,
        );
        store.setLastModeId(modeId);
        store.invalidateData();
        success();
        router.back();
        toast.show({
          message: `Transferred ${formatAmount(value, { currency })} from ${data.sourceMode.name} to ${data.targetMode.name}`,
        });
      } catch (err) {
        hapticError();
        setErrorMsg(err instanceof ApiError ? err.userMessage : "Could not complete transfer.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (trimmedNote.length > 300) {
      setErrorMsg("Note must be 300 characters or fewer.");
      hapticError();
      return;
    }

    setSubmitting(true);
    try {
      if (editing) {
        const { data } = await api.transactions.update(editing.id, {
          modeId,
          amount: value,
          type: sheetMode,
          category: category ?? null,
          note: trimmedNote || null,
          date: date.getTime(),
          isExcluded,
          tzOffsetMinutes: getTzOffsetMinutes(),
        });
        store.setLastModeId(modeId);
        store.invalidateData();
        success();
        router.back();
        toast.show({
          message: `${sheetMode === "in" ? "Income" : "Expense"} of ${formatAmount(value, { currency })} updated`,
        });
        showLimitAlerts(data.alerts);
      } else {
        const { data } = await api.transactions.create(
          {
            modeId,
            amount: value,
            type: sheetMode,
            category: category ?? null,
            note: trimmedNote || null,
            date: date.getTime(),
            isExcluded,
            tzOffsetMinutes: getTzOffsetMinutes(),
          },
          idempotencyKeyRef.current,
        );
        store.setLastModeId(modeId);
        store.invalidateData();
        success();
        router.back();
        toast.show({
          message: `${sheetMode === "in" ? "Income" : "Expense"} of ${formatAmount(value, { currency })} added`,
        });
        showLimitAlerts(data.alerts);
      }
    } catch (err) {
      hapticError();
      setErrorMsg(err instanceof ApiError ? err.userMessage : "Could not save transaction.");
    } finally {
      setSubmitting(false);
    }
  };

  const remove = async () => {
    if (!editing || submitting) return;
    warning();
    setSubmitting(true);
    try {
      const { data } = await api.transactions.delete(editing.id);
      store.invalidateData();
      router.back();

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
              toast.show({ message: "Transaction restored" });
            } catch {
              toast.show({ message: "Could not restore transaction" });
            }
          },
        },
      });
    } catch (err) {
      hapticError();
      setErrorMsg(err instanceof ApiError ? err.userMessage : "Could not delete transaction.");
      setSubmitting(false);
    }
  };

  if (loadingTxn) {
    return (
      <View className="flex-1 bg-background p-margin">
        <LoadingState label="Loading transaction..." />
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

  const isTransfer = sheetMode === "transfer";
  const tone = isTransfer ? "text-foreground" : sheetMode === "in" ? "text-income" : "text-expense";
  const activeType: TransactionType = sheetMode === "in" ? "in" : "out";

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      {...keyboardScrollProps}
      contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 20, gap: 12 }}
    >
      {isEditing ? (
        <SegmentedControl
          options={[
            { label: "Expense", value: "out" },
            { label: "Income", value: "in" },
          ]}
          value={activeType}
          onChange={changeMode}
        />
      ) : (
        <SegmentedControl
          options={[
            { label: "Expense", value: "out" },
            { label: "Income", value: "in" },
            { label: "Transfer", value: "transfer" },
          ]}
          value={sheetMode}
          onChange={changeMode}
        />
      )}

      {editing?.transferId ? (
        <View className="flex-row items-center gap-2 rounded-control bg-secondary px-inset py-2.5">
          <Icon name="arrow.left.arrow.right" size={16} color={c.mutedForeground} />
          <Text className="flex-1 text-[13px] text-muted-foreground">
            Linked transfer entry ({editing.transferRole === "source" ? "outgoing" : "incoming"}).
          </Text>
        </View>
      ) : null}

      <View className="items-center py-2">
        <View className="flex-row items-center justify-center gap-1">
          <Text style={{ fontSize: 28, lineHeight: 56 }} className={cn("font-semibold", tone)}>
            {currencySymbol(currency).trim()}
          </Text>
          <TextInput
            accessibilityLabel="Amount"
            value={amount}
            onChangeText={(text) => {
              setAmount(text);
              setErrorMsg("");
              rotateKey(isTransfer ? "xfer" : "txn");
            }}
            autoFocus={!editing}
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={c.mutedForeground}
            style={{
              fontSize: 48,
              lineHeight: 56,
              width: Math.min(270, Math.max(1, amount.length) * 29 + 10),
              fontVariant: ["tabular-nums"],
              paddingVertical: 0,
              outlineWidth: 0,
            }}
            className={cn("font-bold", tone)}
          />
        </View>
        {errorMsg ? <Text className="text-center text-[15px] font-medium text-expense">{errorMsg}</Text> : null}
      </View>

      {modes.length === 0 ? (
        <Pressable accessibilityRole="button" onPress={() => router.replace("/account")} className="min-h-[44px] justify-center active:opacity-60">
          <Text className="text-[17px] font-semibold text-foreground underline">Add an account first</Text>
        </Pressable>
      ) : isTransfer ? (
        <View className="gap-item">
          <View className="gap-1.5">
            <Text className="text-[13px] font-medium text-muted-foreground">From account</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              style={{ marginHorizontal: -20 }}
              contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}
            >
              {modes.map((a) => (
                <Chip
                  key={a.id}
                  label={a.name}
                  icon={accountSymbol(a.icon)}
                  color={a.color}
                  selected={a.id === modeId}
                  onPress={() => {
                    setModeId(a.id);
                    rotateKey("xfer");
                    if (a.id === targetModeId) {
                      setTargetModeId(modes.find((m) => m.id !== a.id)?.id ?? "");
                    }
                  }}
                />
              ))}
            </ScrollView>
          </View>

          <View className="gap-1.5">
            <Text className="text-[13px] font-medium text-muted-foreground">To account</Text>
            {modes.length < 2 ? (
              <Text className="text-[14px] text-muted-foreground">Add a second account to make transfers.</Text>
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                style={{ marginHorizontal: -20 }}
                contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}
              >
                {modes
                  .filter((a) => a.id !== modeId)
                  .map((a) => (
                    <Chip
                      key={a.id}
                      label={a.name}
                      icon={accountSymbol(a.icon)}
                      color={a.color}
                      selected={a.id === targetModeId}
                      onPress={() => {
                        setTargetModeId(a.id);
                        rotateKey("xfer");
                      }}
                    />
                  ))}
              </ScrollView>
            )}
          </View>
        </View>
      ) : (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            style={{ marginHorizontal: -20 }}
            contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}
          >
            {modes.map((a) => (
              <Chip
                key={a.id}
                label={a.name}
                icon={accountSymbol(a.icon)}
                color={a.color}
                selected={a.id === modeId}
                onPress={() => {
                  setModeId(a.id);
                  rotateKey("txn");
                }}
              />
            ))}
          </ScrollView>

          <View className="flex-row flex-wrap gap-2">
            {CATEGORIES[activeType].map((k) => (
              <Chip
                key={k.name}
                label={k.name}
                icon={k.icon}
                selected={k.name === category}
                onPress={() => {
                  setCategory(k.name);
                  rotateKey("txn");
                }}
              />
            ))}
          </View>
        </>
      )}

      <View className="gap-2">
        <Input
          accessibilityLabel="Note"
          value={note}
          onChangeText={(text) => {
            setNote(text);
            rotateKey(isTransfer ? "xfer" : "txn");
          }}
          placeholder={isTransfer ? "Transfer note (optional)" : "Note (optional)"}
          maxLength={isTransfer ? 200 : 300}
          returnKeyType="done"
          className="text-[17px]"
        />
        {!isTransfer && suggestedNotes.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
            {suggestedNotes.map((s) => (
              <Pressable
                key={s.note}
                accessibilityRole="button"
                onPress={() => {
                  setNote(s.note);
                  rotateKey("txn");
                }}
                className="min-h-[34px] flex-row items-center gap-1.5 rounded-full bg-secondary px-3 active:opacity-70"
              >
                <Text className="text-[13px] font-medium text-foreground">{s.note}</Text>
                <Text className="text-[11px] text-muted-foreground">{s.count}×</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
      </View>

      <View className="gap-1 rounded-card bg-card px-inset py-2">
        <DateField
          label="Date"
          value={date}
          onChange={(d) => {
            setDate(d);
            rotateKey(isTransfer ? "xfer" : "txn");
          }}
          mode="date"
        />
        <View className="h-hairline bg-border" />
        <DateField
          label="Time"
          value={date}
          onChange={(d) => {
            setDate(d);
            rotateKey(isTransfer ? "xfer" : "txn");
          }}
          mode="time"
        />
        {!isTransfer ? (
          <>
            <View className="h-hairline bg-border" />
            <Toggle
              label="Exclude from total"
              detail="Not counted as income or expense"
              value={isExcluded}
              onChange={(val) => {
                setIsExcluded(val);
                rotateKey("txn");
              }}
            />
          </>
        ) : null}
      </View>

      {isTransfer ? (
        <Text className="text-[13px] text-muted-foreground">
          Transfers create linked outgoing and incoming entries marked excluded from totals.
        </Text>
      ) : null}

      <Pressable
        accessibilityRole="button"
        disabled={submitting || (isTransfer && modes.length < 2)}
        onPress={save}
        className="mt-2 min-h-[52px] flex-row items-center justify-center gap-2 rounded-control bg-primary active:opacity-80 disabled:opacity-60"
      >
        {submitting ? <ActivityIndicator size="small" color={c.primaryForeground} /> : null}
        <Text className="text-[17px] font-semibold text-primary-foreground">
          {editing ? "Save changes" : isTransfer ? "Transfer funds" : `Add ${sheetMode === "in" ? "income" : "expense"}`}
        </Text>
      </Pressable>
      {editing ? (
        <Pressable
          accessibilityRole="button"
          disabled={submitting}
          onPress={remove}
          className="min-h-[44px] items-center justify-center rounded-control active:bg-secondary disabled:opacity-60"
        >
          <Text className="text-[17px] font-medium text-destructive">Delete transaction</Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}
