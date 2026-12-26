import { useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";

import { tick } from "@/lib/haptics";
import { useThemeColors } from "@/lib/theme";

import type { DateFieldProps } from "./types";

const two = (n: number) => String(n).padStart(2, "0");

/** Pure React Native date/time picker modal for Android (avoids missing @expo/ui/jetpack-compose/modifiers on SDK 54). */
export function DateField({ label, value, onChange, mode = "date" }: DateFieldProps) {
  const c = useThemeColors();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const isTime = mode === "time";

  const shown = isTime
    ? value.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    : value.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

  const openPicker = () => {
    tick();
    setDraft(new Date(value));
    setOpen(true);
  };

  const adjust = (unit: "day" | "month" | "year" | "hour" | "minute", delta: number) => {
    tick();
    setDraft((prev) => {
      const next = new Date(prev);
      if (unit === "day") next.setDate(next.getDate() + delta);
      else if (unit === "month") next.setMonth(next.getMonth() + delta);
      else if (unit === "year") next.setFullYear(next.getFullYear() + delta);
      else if (unit === "hour") next.setHours(next.getHours() + delta);
      else if (unit === "minute") next.setMinutes(next.getMinutes() + delta);
      return next;
    });
  };

  const confirm = () => {
    tick();
    onChange(draft);
    setOpen(false);
  };

  const StepRow = ({
    title,
    display,
    onDec,
    onInc,
  }: {
    title: string;
    display: string;
    onDec: () => void;
    onInc: () => void;
  }) => (
    <View className="flex-row items-center justify-between py-2">
      <Text style={{ color: c.mutedForeground }} className="w-[70px] text-[14px] font-medium">
        {title}
      </Text>
      <View className="flex-row items-center gap-3">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Decrease ${title}`}
          onPress={onDec}
          style={{ backgroundColor: c.secondary }}
          className="h-[40px] w-[44px] items-center justify-center rounded-control active:opacity-70"
        >
          <Text style={{ color: c.foreground }} className="text-[20px] font-semibold">
            −
          </Text>
        </Pressable>
        <Text
          style={{ color: c.foreground, fontVariant: ["tabular-nums"] }}
          className="min-w-[68px] text-center text-[17px] font-semibold"
        >
          {display}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Increase ${title}`}
          onPress={onInc}
          style={{ backgroundColor: c.secondary }}
          className="h-[40px] w-[44px] items-center justify-center rounded-control active:opacity-70"
        >
          <Text style={{ color: c.foreground }} className="text-[20px] font-semibold">
            +
          </Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <View className="flex-row items-center justify-between py-1">
      <Text style={{ color: c.foreground }} className="text-[16px]">
        {label}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${shown}. Tap to change.`}
        onPress={openPicker}
        style={{ backgroundColor: c.muted }}
        className="min-h-[38px] justify-center rounded-control px-3 py-1.5 active:opacity-70"
      >
        <Text style={{ color: c.foreground, fontVariant: ["tabular-nums"] }} className="text-[15px] font-medium">
          {shown}
        </Text>
      </Pressable>

      <Modal transparent visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
        <View className="flex-1 items-center justify-center bg-black/50 px-6">
          <View style={{ backgroundColor: c.card }} className="w-full max-w-[340px] gap-3 rounded-card p-5">
            <Text style={{ color: c.foreground }} className="text-[18px] font-bold">
              {label}
            </Text>

            {isTime ? (
              <>
                <StepRow
                  title="Hour"
                  display={two(draft.getHours())}
                  onDec={() => adjust("hour", -1)}
                  onInc={() => adjust("hour", 1)}
                />
                <StepRow
                  title="Minute"
                  display={two(draft.getMinutes())}
                  onDec={() => adjust("minute", -5)}
                  onInc={() => adjust("minute", 5)}
                />
              </>
            ) : (
              <>
                <StepRow
                  title="Day"
                  display={two(draft.getDate())}
                  onDec={() => adjust("day", -1)}
                  onInc={() => adjust("day", 1)}
                />
                <StepRow
                  title="Month"
                  display={draft.toLocaleDateString(undefined, { month: "short" })}
                  onDec={() => adjust("month", -1)}
                  onInc={() => adjust("month", 1)}
                />
                <StepRow
                  title="Year"
                  display={String(draft.getFullYear())}
                  onDec={() => adjust("year", -1)}
                  onInc={() => adjust("year", 1)}
                />
              </>
            )}

            <View className="mt-2 flex-row gap-3">
              <Pressable
                accessibilityRole="button"
                onPress={() => setOpen(false)}
                style={{ backgroundColor: c.secondary }}
                className="min-h-[44px] flex-1 items-center justify-center rounded-control active:opacity-70"
              >
                <Text style={{ color: c.foreground }} className="text-[15px] font-semibold">
                  Cancel
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={confirm}
                style={{ backgroundColor: c.primary }}
                className="min-h-[44px] flex-1 items-center justify-center rounded-control active:opacity-80"
              >
                <Text style={{ color: c.primaryForeground }} className="text-[15px] font-semibold">
                  Set
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
