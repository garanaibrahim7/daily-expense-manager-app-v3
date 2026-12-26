import { Tabs } from "expo-router";
import { Platform } from "react-native";

import { AppIcon } from "@/components/app/AppIcon";
import { TAB_ACTION_ROUTE } from "@/components/tab-action-shared";
import { tick } from "@/lib/haptics";
import { useStore } from "@/lib/store";
import { tabs } from "@/lib/tabs";
import { useThemeColors } from "@/lib/theme";

export default function TabsLayout() {
  const colors = useThemeColors();
  const store = useStore();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.mutedForeground,
        tabBarStyle: {
          backgroundColor: colors.card,
          borderTopColor: colors.border,
          paddingTop: 4,
          height: Platform.OS === "ios" ? 84 : 64,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "600",
        },
      }}
    >
      {tabs.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          listeners={
            tab.name === "transactions"
              ? {
                  tabPress: () => {
                    tick();
                    store.triggerTransactionsReset();
                  },
                }
              : {
                  tabPress: () => {
                    tick();
                  },
                }
          }
          options={{
            title: tab.title,
            tabBarIcon: ({ color, size, focused }) => (
              <AppIcon
                name={focused ? tab.sf.selected : tab.sf.default}
                md={tab.md}
                filled={focused}
                size={size ?? 24}
                color={color}
              />
            ),
          }}
        />
      ))}
      <Tabs.Screen name={TAB_ACTION_ROUTE} options={{ href: null }} />
    </Tabs>
  );
}
