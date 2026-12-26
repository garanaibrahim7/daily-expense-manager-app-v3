import { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Badge, Chip, Icon } from "@/components/app/parts";
import { SegmentedControl } from "@/components/native";
import { Input } from "@/components/ui/Input";
import { API_BASE_URL, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { SUPPORTED_CURRENCIES } from "@/lib/catalog";
import { error as hapticError, success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { keyboardScrollProps } from "@/lib/motion";
import { useDepth, useThemeColors } from "@/lib/theme";

type Mode = "login" | "register" | "forgot";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AuthScreen() {
  const auth = useAuth();
  const c = useThemeColors();
  const depth = useDepth();
  const insets = useSafeAreaInsets();

  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [currency, setCurrency] = useState("INR");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [infoMsg, setInfoMsg] = useState("");

  const switchMode = (next: Mode) => {
    setMode(next);
    setErrorMsg("");
    setInfoMsg("");
    auth.clearSessionNotice();
  };

  const submit = async () => {
    if (submitting) return;
    setErrorMsg("");
    setInfoMsg("");
    auth.clearSessionNotice();

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || cleanEmail.length > 254 || !EMAIL_RE.test(cleanEmail)) {
      setErrorMsg("Enter a valid email address.");
      hapticError();
      return;
    }

    if (mode === "forgot") {
      setSubmitting(true);
      try {
        const message = await auth.forgotPassword(cleanEmail);
        success();
        setInfoMsg(message);
      } catch (err) {
        hapticError();
        setErrorMsg(err instanceof ApiError ? err.userMessage : "Could not send reset request.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (password.length < 6 || password.length > 128) {
      setErrorMsg("Password must be between 6 and 128 characters.");
      hapticError();
      return;
    }

    const cleanName = displayName.trim();
    if (mode === "register" && cleanName.length > 80) {
      setErrorMsg("Display name must be 80 characters or fewer.");
      hapticError();
      return;
    }

    const cleanCurrency = currency.trim().toUpperCase();
    if (mode === "register" && !/^[A-Z]{3}$/.test(cleanCurrency)) {
      setErrorMsg("Enter a 3-letter currency code (e.g. INR, USD).");
      hapticError();
      return;
    }

    setSubmitting(true);
    try {
      if (mode === "login") {
        await auth.login({ email: cleanEmail, password });
      } else {
        await auth.register({
          email: cleanEmail,
          password,
          displayName: cleanName || undefined,
          currency: cleanCurrency,
        });
      }
      success();
    } catch (err) {
      hapticError();
      setErrorMsg(err instanceof ApiError ? err.userMessage : "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      className="bg-background"
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        {...keyboardScrollProps}
        contentContainerStyle={[
          readable,
          {
            flexGrow: 1,
            justifyContent: "center",
            paddingHorizontal: 20,
            paddingTop: insets.top + 24,
            paddingBottom: insets.bottom + 24,
            gap: 20,
          },
        ]}
      >
        <View className="items-center gap-3">
          <Badge icon="wallet" color={c.incomeFill} size={60} />
          <View className="items-center gap-1">
            <Text accessibilityRole="header" className="text-[34px] font-bold tracking-tight text-foreground">
              Pocket
            </Text>
            <Text className="text-center text-[15px] text-muted-foreground">
              Daily Expense Manager synced securely with your account.
            </Text>
          </View>
        </View>

        {auth.sessionNotice ? (
          <View
            style={{ borderColor: "#f59e0b55", backgroundColor: "#f59e0b14" }}
            className="flex-row items-center gap-item rounded-card border px-inset py-3"
          >
            <Icon name="exclamationmark.triangle.fill" size={18} color="#f59e0b" />
            <Text className="flex-1 text-[14px] text-foreground">{auth.sessionNotice}</Text>
          </View>
        ) : null}

        <View style={depth} className="gap-item rounded-hero bg-card p-margin">
          {mode !== "forgot" ? (
            <SegmentedControl
              options={[
                { label: "Sign in", value: "login" },
                { label: "Create account", value: "register" },
              ]}
              value={mode}
              onChange={(next) => switchMode(next)}
            />
          ) : (
            <View className="flex-row items-center gap-2">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Back to sign in"
                onPress={() => switchMode("login")}
                className="-ml-2 h-[44px] w-[44px] items-center justify-center rounded-full active:bg-secondary"
              >
                <Icon name="arrow.left" size={20} color={c.foreground} />
              </Pressable>
              <Text accessibilityRole="header" className="text-[20px] font-bold text-foreground">
                Reset password
              </Text>
            </View>
          )}

          {mode === "register" ? (
            <View className="gap-1">
              <Text className="text-[13px] font-medium text-muted-foreground">Name (optional)</Text>
              <Input
                accessibilityLabel="Display name"
                value={displayName}
                onChangeText={setDisplayName}
                placeholder="Your name"
                autoComplete="name"
                textContentType="name"
                maxLength={80}
                returnKeyType="next"
              />
            </View>
          ) : null}

          <View className="gap-1">
            <Text className="text-[13px] font-medium text-muted-foreground">Email</Text>
            <Input
              accessibilityLabel="Email address"
              value={email}
              onChangeText={(text) => {
                setEmail(text);
                if (errorMsg) setErrorMsg("");
              }}
              placeholder="you@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              maxLength={254}
              returnKeyType={mode === "forgot" ? "done" : "next"}
              onSubmitEditing={mode === "forgot" ? submit : undefined}
            />
          </View>

          {mode !== "forgot" ? (
            <View className="gap-1">
              <Text className="text-[13px] font-medium text-muted-foreground">Password</Text>
              <View className="flex-row items-center rounded-control bg-input pr-1">
                <Input
                  accessibilityLabel="Password"
                  value={password}
                  onChangeText={(text) => {
                    setPassword(text);
                    if (errorMsg) setErrorMsg("");
                  }}
                  placeholder={mode === "register" ? "At least 8 characters" : "Enter your password"}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete={mode === "register" ? "new-password" : "current-password"}
                  textContentType={mode === "register" ? "newPassword" : "password"}
                  maxLength={128}
                  returnKeyType="done"
                  onSubmitEditing={submit}
                  className="flex-1 bg-transparent"
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? "Hide password" : "Show password"}
                  onPress={() => setShowPassword((v) => !v)}
                  className="h-[44px] w-[44px] items-center justify-center rounded-full active:opacity-60"
                >
                  <Icon name={showPassword ? "eye.slash" : "eye"} size={20} color={c.mutedForeground} />
                </Pressable>
              </View>
            </View>
          ) : null}

          {mode === "register" ? (
            <View className="gap-2">
              <Text className="text-[13px] font-medium text-muted-foreground">Currency</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {SUPPORTED_CURRENCIES.map((code) => (
                  <Chip
                    key={code}
                    label={code}
                    selected={currency === code}
                    onPress={() => setCurrency(code)}
                  />
                ))}
              </ScrollView>
            </View>
          ) : null}

          {errorMsg ? (
            <Text accessibilityRole="alert" className="text-[14px] font-medium text-expense">
              {errorMsg}
            </Text>
          ) : null}
          {infoMsg ? (
            <Text accessibilityRole="alert" className="text-[14px] font-medium text-income">
              {infoMsg}
            </Text>
          ) : null}

          <Pressable
            accessibilityRole="button"
            disabled={submitting}
            onPress={submit}
            className="mt-1 min-h-[52px] flex-row items-center justify-center gap-2 rounded-control bg-primary active:opacity-80 disabled:opacity-60"
          >
            {submitting ? <ActivityIndicator size="small" color={c.primaryForeground} /> : null}
            <Text className="text-[17px] font-semibold text-primary-foreground">
              {mode === "login" ? "Sign in" : mode === "register" ? "Create account" : "Send reset link"}
            </Text>
          </Pressable>

          {mode === "login" ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => switchMode("forgot")}
              className="min-h-[44px] items-center justify-center active:opacity-60"
            >
              <Text className="text-[15px] font-medium text-muted-foreground underline">Forgot password?</Text>
            </Pressable>
          ) : null}
        </View>

        <Text className="text-center text-[12px] text-muted-foreground" numberOfLines={2}>
          API: {API_BASE_URL}
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
