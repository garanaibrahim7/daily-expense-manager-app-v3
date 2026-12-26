import { DarkTheme, DefaultTheme, type Theme } from "@react-navigation/native";
import { colorScheme, useColorScheme } from "nativewind";
import { type ColorValue, DynamicColorIOS, Platform, StyleSheet, type ViewStyle } from "react-native";

export { innerRadius, radius } from "./radius";

// Spacing steps in pt; the same names as the Tailwind spacing tokens.
export const space = { inline: 4, stack: 8, item: 12, inset: 16, margin: 20, group: 32, pause: 48, hero: 96 } as const;

// One device pixel: the width of every separator line (`border-hairline`, `h-hairline` in classes).
export const hairline = StyleSheet.hairlineWidth;

// Hex mirror of the RGB channels in global.css — change a token in both places.
export const palette = {
  light: {
    background: "#f8fafc",
    foreground: "#0f172a",
    card: "#ffffff",
    cardForeground: "#0f172a",
    primary: "#0f172a",
    primaryForeground: "#f8fafc",
    secondary: "#ecf1f6",
    secondaryForeground: "#0f172a",
    muted: "#e9eef4",
    mutedForeground: "#526077",
    destructive: "#dc2626",
    destructiveForeground: "#ffffff",
    border: "#e2e8f0",
    input: "#ecf1f6",
    income: "#047857",
    expense: "#dc2626",
    incomeFill: "#10b981",
    expenseFill: "#ef4444",
  },
  dark: {
    background: "#0f172a",
    foreground: "#f8fafc",
    card: "#1e293b",
    cardForeground: "#f8fafc",
    primary: "#f8fafc",
    primaryForeground: "#0f172a",
    secondary: "#29364c",
    secondaryForeground: "#f8fafc",
    muted: "#29364c",
    mutedForeground: "#a0adc1",
    destructive: "#f87171",
    destructiveForeground: "#0f172a",
    border: "#334155",
    input: "#29364c",
    income: "#34d399",
    expense: "#f87171",
    incomeFill: "#10b981",
    expenseFill: "#ef4444",
  },
} as const;

export type ColorScheme = keyof typeof palette;
export type ThemeColors = { [K in keyof (typeof palette)["light"]]: string };

// NativeWind's store is what `dark:` utilities read, so hook colors and utilities cannot disagree.
export function useAppColorScheme(): ColorScheme {
  return useColorScheme().colorScheme === "dark" ? "dark" : "light";
}

export function useThemeColors(): ThemeColors {
  return palette[useAppColorScheme()];
}

/** Pocket's idea: every rupee has an account and a colour. Depth for the surface that holds the main thing. */
export function useDepth(): ViewStyle {
  return useAppColorScheme() === "dark"
    ? { borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.10)" }
    : { boxShadow: "0 1px 2px rgba(15,23,42,0.06), 0 10px 24px rgba(15,23,42,0.07)" };
}

/**
 * A color with a light and a dark value, for style props on every platform (`DynamicColorIOS` throws on Android).
 *
 * iOS swaps it natively when the appearance changes. Android and web return the value for the scheme at the time
 * of the call, so call it while rendering a component that re-renders on a scheme change (one using `useThemeColors`).
 */
export function dynamicColor(light: string, dark: string): ColorValue {
  if (Platform.OS === "ios") return DynamicColorIOS({ light, dark });
  return colorScheme.get() === "dark" ? dark : light;
}

function navigationTheme(scheme: ColorScheme, base: Theme): Theme {
  const colors = palette[scheme];
  return {
    ...base,
    colors: {
      primary: colors.primary,
      background: colors.background,
      card: colors.card,
      text: colors.foreground,
      border: colors.border,
      notification: colors.destructive,
    },
  };
}

export const navigationThemes: Record<ColorScheme, Theme> = {
  light: navigationTheme("light", DefaultTheme),
  dark: navigationTheme("dark", DarkTheme),
};
