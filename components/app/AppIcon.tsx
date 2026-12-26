import { type SFSymbol, SymbolView } from "expo-symbols";
import { Platform, Text, type ColorValue, type StyleProp, type TextStyle } from "react-native";

import { materialSymbol } from "@/lib/symbols";

export interface AppIconProps {
  /** SF Symbol name (also mapped to Material Symbol ligature on Android/Web via `lib/symbols.ts`). */
  name: SFSymbol | string;
  /** Optional explicit Material Symbol ligature name override for Android/Web. */
  md?: string;
  size?: number;
  color: ColorValue;
  filled?: boolean;
  style?: StyleProp<TextStyle>;
}

/**
 * Cross-platform icon compatible with Expo SDK 54:
 * - iOS: native SF Symbols via `SymbolView`
 * - Android & Web: bundled `@expo-google-fonts/material-symbols` font ligatures
 */
export function AppIcon({ name, md, size = 20, color, filled, style }: AppIconProps) {
  if (Platform.OS === "ios") {
    return <SymbolView name={name as SFSymbol} size={size} tintColor={color} />;
  }

  const isFilled = filled ?? /\.fill$/.test(name);
  const glyph = md ?? materialSymbol(name) ?? "circle";

  return (
    <Text
      accessible={false}
      importantForAccessibility="no"
      allowFontScaling={false}
      style={[
        {
          fontFamily: isFilled ? "MaterialSymbols_400Regular_Filled" : "MaterialSymbols_400Regular",
          fontSize: size,
          lineHeight: size,
          width: size,
          height: size,
          color,
          textAlign: "center",
          textAlignVertical: "center",
          includeFontPadding: false,
        },
        style,
      ]}
    >
      {glyph}
    </Text>
  );
}
