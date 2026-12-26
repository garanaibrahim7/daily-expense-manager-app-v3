import type { ReactNode } from "react";
import { View, type ViewProps } from "react-native";

interface NativeHostProps extends ViewProps {
  seedColor?: string;
  colorScheme?: "light" | "dark";
  matchContents?: boolean | { vertical?: boolean; horizontal?: boolean };
  children?: ReactNode;
}

/** SDK 54-safe Host wrapper that renders children cleanly without requiring @expo/ui SDK 58 exports. */
export function NativeHost({ children, style, ...rest }: NativeHostProps) {
  return (
    <View style={style} {...rest}>
      {children}
    </View>
  );
}
