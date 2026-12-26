import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Badge, Chip, Icon, SectionTitle } from "@/components/app/parts";
import { SegmentedControl } from "@/components/native";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { api, ApiError, type ExportFormat, type HealthReadyData, type ThemePreference } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { SUPPORTED_CURRENCIES } from "@/lib/catalog";
import { deliverExportFile } from "@/lib/exportFile";
import { error as hapticError, success, tick } from "@/lib/haptics";
import { keyboardScrollProps } from "@/lib/motion";
import { useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

export default function ProfileSheet() {
  const auth = useAuth();
  const store = useStore();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();

  const [displayName, setDisplayName] = useState(auth.user?.displayName ?? "");
  const [currency, setCurrency] = useState(auth.user?.currency ?? "INR");
  const [themePreference, setThemePreference] = useState<ThemePreference>(auth.user?.themePreference ?? "system");
  const [saving, setSaving] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<ExportFormat | null>(null);
  const [recalculating, setRecalculating] = useState(false);
  const [health, setHealth] = useState<HealthReadyData | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    let alive = true;
    auth.refreshProfile().then((fresh) => {
      if (!alive || !fresh) return;
      setDisplayName(fresh.displayName ?? "");
      setCurrency(fresh.currency);
      setThemePreference(fresh.themePreference);
    }).catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveProfile = async () => {
    if (saving) return;
    setErrorMsg("");
    const cleanName = displayName.trim();
    const cleanCurrency = currency.trim().toUpperCase();
    if (cleanName.length > 80) {
      setErrorMsg("Display name must be 80 characters or fewer.");
      return;
    }
    if (!/^[A-Z]{3}$/.test(cleanCurrency)) {
      setErrorMsg("Currency must be a 3-letter ISO code (e.g. INR, USD).");
      return;
    }

    setSaving(true);
    try {
      await auth.updateProfile({
        displayName: cleanName ? cleanName : null,
        currency: cleanCurrency,
        themePreference,
      });
      success();
      toast.show({ message: "Profile updated" });
    } catch (err) {
      hapticError();
      setErrorMsg(err instanceof ApiError ? err.userMessage : "Could not update profile.");
    } finally {
      setSaving(false);
    }
  };

  const handleExport = async (format: ExportFormat) => {
    if (exportingFormat) return;
    setExportingFormat(format);
    try {
      const payload = await api.export.transactions({ format });
      const shared = await deliverExportFile(payload);
      if (shared) {
        success();
        const countNote = payload.totalRows !== null ? ` (${payload.totalRows} rows)` : "";
        toast.show({ message: `Exported ${format.toUpperCase()}${countNote}` });
      }
    } catch (err) {
      hapticError();
      toast.show({ message: err instanceof ApiError ? err.userMessage : `Failed to export ${format.toUpperCase()}.` });
    } finally {
      setExportingFormat(null);
    }
  };

  const handleRecalculateAll = async () => {
    if (recalculating) return;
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

  const checkHealth = async () => {
    if (checkingHealth) return;
    setCheckingHealth(true);
    try {
      const { data } = await api.health.ready();
      setHealth(data);
      tick();
    } catch (err) {
      hapticError();
      toast.show({ message: err instanceof ApiError ? err.userMessage : "Server unreachable." });
    } finally {
      setCheckingHealth(false);
    }
  };

  const signOut = async (allDevices: boolean) => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      if (allDevices) {
        await auth.logoutAll();
      } else {
        await auth.logout();
      }
      router.dismissAll();
    } catch (err) {
      hapticError();
      toast.show({ message: err instanceof ApiError ? err.userMessage : "Could not sign out." });
      setSigningOut(false);
    }
  };

  const confirmDeleteAccount = () => {
    Alert.alert(
      "Delete account?",
      "This permanently deletes your account, all bank/wallet modes, and every transaction on the server. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete permanently",
          style: "destructive",
          onPress: async () => {
            setSigningOut(true);
            try {
              await auth.deleteAccount();
              router.dismissAll();
            } catch (err) {
              hapticError();
              toast.show({ message: err instanceof ApiError ? err.userMessage : "Could not delete account." });
              setSigningOut(false);
            }
          },
        },
      ],
    );
  };

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      {...keyboardScrollProps}
      contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 24, gap: 16 }}
    >
      <View className="flex-row items-center gap-item">
        <Badge icon="person.circle" color={c.primary} size={52} />
        <View className="flex-1">
          <Text numberOfLines={1} className="text-[19px] font-bold text-foreground">
            {auth.user?.displayName || "Pocket User"}
          </Text>
          <Text numberOfLines={1} className="text-[14px] text-muted-foreground">
            {auth.user?.email}
          </Text>
        </View>
      </View>

      <View className="gap-item rounded-card bg-card p-inset">
        <View className="gap-1">
          <Text className="text-[13px] font-medium text-muted-foreground">Display name</Text>
          <Input
            accessibilityLabel="Display name"
            value={displayName}
            onChangeText={setDisplayName}
            placeholder="Your name"
            maxLength={80}
          />
        </View>

        <View className="gap-2">
          <Text className="text-[13px] font-medium text-muted-foreground">Currency</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {SUPPORTED_CURRENCIES.map((code) => (
              <Chip key={code} label={code} selected={currency.toUpperCase() === code} onPress={() => setCurrency(code)} />
            ))}
          </ScrollView>
          <Input
            accessibilityLabel="Custom currency code"
            value={currency}
            onChangeText={(text) => setCurrency(text.toUpperCase().slice(0, 3))}
            placeholder="INR"
            autoCapitalize="characters"
            maxLength={3}
          />
        </View>

        <View className="gap-1.5">
          <Text className="text-[13px] font-medium text-muted-foreground">Appearance</Text>
          <SegmentedControl
            options={[
              { label: "System", value: "system" },
              { label: "Light", value: "light" },
              { label: "Dark", value: "dark" },
            ]}
            value={themePreference}
            onChange={setThemePreference}
          />
        </View>

        {errorMsg ? <Text className="text-[14px] font-medium text-expense">{errorMsg}</Text> : null}

        <Pressable
          accessibilityRole="button"
          disabled={saving}
          onPress={saveProfile}
          className="min-h-[48px] flex-row items-center justify-center gap-2 rounded-control bg-primary active:opacity-80 disabled:opacity-60"
        >
          {saving ? <ActivityIndicator size="small" color={c.primaryForeground} /> : null}
          <Text className="text-[16px] font-semibold text-primary-foreground">Save profile</Text>
        </Pressable>
      </View>

      <View className="gap-2">
        <SectionTitle>Data & tools</SectionTitle>
        <View className="flex-row gap-item">
          <Pressable
            accessibilityRole="button"
            disabled={Boolean(exportingFormat)}
            onPress={() => handleExport("csv")}
            className="min-h-[48px] flex-1 flex-row items-center justify-center gap-2 rounded-control bg-secondary active:opacity-70 disabled:opacity-60"
          >
            {exportingFormat === "csv" ? (
              <ActivityIndicator size="small" color={c.foreground} />
            ) : (
              <Icon name="square.and.arrow.down" size={18} color={c.foreground} />
            )}
            <Text className="text-[15px] font-semibold text-foreground">Export CSV</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={Boolean(exportingFormat)}
            onPress={() => handleExport("json")}
            className="min-h-[48px] flex-1 flex-row items-center justify-center gap-2 rounded-control bg-secondary active:opacity-70 disabled:opacity-60"
          >
            {exportingFormat === "json" ? (
              <ActivityIndicator size="small" color={c.foreground} />
            ) : (
              <Icon name="doc.text" size={18} color={c.foreground} />
            )}
            <Text className="text-[15px] font-semibold text-foreground">Export JSON</Text>
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="button"
          disabled={recalculating}
          onPress={handleRecalculateAll}
          className="min-h-[48px] flex-row items-center justify-center gap-2 rounded-control bg-secondary active:opacity-70 disabled:opacity-60"
        >
          {recalculating ? (
            <ActivityIndicator size="small" color={c.foreground} />
          ) : (
            <Icon name="arrow.triangle.2.circlepath" size={18} color={c.foreground} />
          )}
          <Text className="text-[15px] font-semibold text-foreground">Recalculate all balances</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          disabled={checkingHealth}
          onPress={checkHealth}
          className="min-h-[48px] flex-row items-center justify-between rounded-control bg-card px-inset active:opacity-70"
        >
          <View className="flex-row items-center gap-2">
            <Icon name="checkmark.circle" size={18} color={health?.status === "ready" ? c.incomeFill : c.mutedForeground} />
            <Text className="text-[15px] font-medium text-foreground">
              {health ? `Server ${health.status} (${health.store}, ${health.database})` : "Check server status"}
            </Text>
          </View>
          {checkingHealth ? <ActivityIndicator size="small" color={c.foreground} /> : null}
        </Pressable>
      </View>

      <View className="gap-2">
        <SectionTitle>Session</SectionTitle>
        <Pressable
          accessibilityRole="button"
          disabled={signingOut}
          onPress={() => signOut(false)}
          className="min-h-[48px] flex-row items-center justify-center gap-2 rounded-control bg-secondary active:opacity-70 disabled:opacity-60"
        >
          <Icon name="rectangle.portrait.and.arrow.right" size={18} color={c.foreground} />
          <Text className="text-[16px] font-semibold text-foreground">Sign out</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={signingOut}
          onPress={() => signOut(true)}
          className="min-h-[44px] items-center justify-center rounded-control active:bg-secondary disabled:opacity-60"
        >
          <Text className="text-[15px] font-medium text-muted-foreground">Sign out from all devices</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={signingOut}
          onPress={confirmDeleteAccount}
          className="min-h-[44px] items-center justify-center rounded-control active:bg-secondary disabled:opacity-60"
        >
          <Text className="text-[15px] font-medium text-destructive">Delete account</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}
