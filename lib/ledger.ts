// Formatting, parsing, and date helpers with no React Native imports.
// Financial balances, totals, aggregations, and groupings are computed server-side by the backend API.

import type { AnalysisGranularity, SpendingStatus, TransactionSection } from "./api/types";

export const DEFAULT_CURRENCY = "INR";

const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: "₹",
  USD: "$",
  EUR: "€",
  GBP: "£",
  JPY: "¥",
  AED: "AED ",
  SGD: "S$",
  AUD: "A$",
  CAD: "C$",
};

export function currencySymbol(currency = DEFAULT_CURRENCY): string {
  const code = currency.toUpperCase();
  return CURRENCY_SYMBOLS[code] ?? `${code} `;
}

export const CURRENCY = "₹";

/** Formats money using Indian digit grouping for INR (e.g. ₹1,84,250) and standard grouping otherwise. */
export function formatAmount(
  value: number,
  options: { sign?: boolean; currency?: string } = {},
): string {
  const code = (options.currency ?? DEFAULT_CURRENCY).toUpperCase();
  const symbol = currencySymbol(code);
  const negative = value < 0;
  const abs = Math.abs(Math.round(value * 100) / 100);
  const whole = Math.floor(abs);
  const paise = Math.round((abs - whole) * 100);
  let digits = String(whole);

  if (code === "INR") {
    if (digits.length > 3) {
      const last = digits.slice(-3);
      const rest = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
      digits = `${rest},${last}`;
    }
  } else {
    digits = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }

  const text = `${symbol}${digits}${paise ? `.${String(paise).padStart(2, "0")}` : ""}`;
  if (negative) return `−${text}`;
  return options.sign && abs > 0 ? `+${text}` : text;
}

export function formatCompactAmount(value: number, currency = DEFAULT_CURRENCY): string {
  const abs = Math.abs(value);
  const code = currency.toUpperCase();
  if (code === "INR") {
    if (abs >= 100000) return `${Math.round(abs / 10000) / 10}L`;
    if (abs >= 1000) return `${Math.round(abs / 100) / 10}k`;
    return String(Math.round(abs));
  }
  if (abs >= 1_000_000) return `${Math.round(abs / 100_000) / 10}M`;
  if (abs >= 1000) return `${Math.round(abs / 100) / 10}k`;
  return String(Math.round(abs));
}

/** Takes a non-negative amount the way people type it: "1,250", "₹ 450.5", "1 200". Returns 0 when invalid. */
export function parseAmount(text: string): number {
  const cleaned = text.replace(/[^0-9.]/g, "");
  const value = Number.parseFloat(cleaned);
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

/** Takes a signed amount (for account initial balance, which the backend accepts as signedMoney). */
export function parseSignedAmount(text: string): number {
  const trimmed = text.trim();
  const isNegative = trimmed.startsWith("-") || trimmed.startsWith("−");
  const abs = parseAmount(trimmed);
  if (abs === 0) return 0;
  return isNegative ? -abs : abs;
}

/** Returns JS timezone offset minutes (e.g. IST UTC+5:30 = -330), matching the backend API convention. */
export function getTzOffsetMinutes(): number {
  return new Date().getTimezoneOffset();
}

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function endOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
}

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, date.getHours(), date.getMinutes());
}

export type LimitState = "ok" | "near" | "over";

/** Maps backend `monthlySpending.status` to visual LimitBar state. */
export function limitStateFromStatus(status: SpendingStatus | undefined, spent: number, limit: number): LimitState {
  if (status === "exceeded") return "over";
  if (status === "warning") return "near";
  if (status === "ok" || status === "no_limit") return "ok";
  if (!limit || limit <= 0) return "ok";
  if (spent > limit) return "over";
  return spent >= limit * 0.9 ? "near" : "ok";
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const FULL_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function monthName(monthIndex: number, short = false): string {
  const name = FULL_MONTHS[monthIndex] ?? FULL_MONTHS[0];
  return short ? name.slice(0, 3) : name;
}

export function shortDate(date: Date): string {
  return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

export function longDate(date: Date): string {
  return `${DAYS[date.getDay()]}, ${shortDate(date)}`;
}

export function timeOfDay(date: Date): string {
  const h = date.getHours();
  const m = String(date.getMinutes()).padStart(2, "0");
  return `${h % 12 === 0 ? 12 : h % 12}:${m} ${h < 12 ? "am" : "pm"}`;
}

/** Parses a local `"YYYY-MM-DD"` key returned by the backend without UTC shifting. */
export function parseDateKey(dateKey: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return new Date(year, month - 1, day);
}

/** "Today", "Yesterday", then the date; the year is added once it is not this year. */
export function dayLabel(date: Date, now: Date): string {
  const diff = Math.round((startOfDay(now).getTime() - startOfDay(date).getTime()) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  const label = `${DAYS[date.getDay()].slice(0, 3)}, ${shortDate(date)}`;
  return date.getFullYear() === now.getFullYear() ? label : `${label} ${date.getFullYear()}`;
}

export function dayLabelFromKey(dateKey: string, now: Date): string {
  const parsed = parseDateKey(dateKey);
  return parsed ? dayLabel(parsed, now) : dateKey;
}

/** Converts a backend `transactionsByDate` bucket key into compact tick and full display label. */
export function formatAnalysisBucket(
  dateKey: string,
  granularity: AnalysisGranularity,
): { tick: string; label: string } {
  const monthMatch = /^(\d{4})-(\d{2})$/.exec(dateKey);
  if (monthMatch) {
    const year = Number(monthMatch[1]);
    const month = Number(monthMatch[2]) - 1;
    const mName = MONTHS[month] ?? dateKey;
    return { tick: mName, label: `${mName} ${year}` };
  }

  const parsed = parseDateKey(dateKey);
  if (!parsed) {
    return { tick: dateKey, label: dateKey };
  }

  if (granularity === "month") {
    return {
      tick: MONTHS[parsed.getMonth()],
      label: `${MONTHS[parsed.getMonth()]} ${parsed.getFullYear()}`,
    };
  }

  if (granularity === "week") {
    const end = addDays(parsed, 6);
    return {
      tick: `${parsed.getDate()}–${end.getDate()}`,
      label: `${shortDate(parsed)} – ${shortDate(end)}`,
    };
  }

  return {
    tick: DAYS[parsed.getDay()].slice(0, 3),
    label: longDate(parsed),
  };
}

/** Merges paginated server-grouped date sections without duplicating headers or items. */
export function mergeTransactionSections(
  existing: readonly TransactionSection[],
  incoming: readonly TransactionSection[],
): TransactionSection[] {
  if (existing.length === 0) return [...incoming];
  if (incoming.length === 0) return [...existing];

  const seenIds = new Set<string>();
  for (const section of existing) {
    for (const item of section.items) {
      seenIds.add(item.id);
    }
  }

  const out: TransactionSection[] = existing.map((s) => ({ ...s, items: [...s.items] }));

  for (const section of incoming) {
    const freshItems = section.items.filter((item) => {
      if (seenIds.has(item.id)) return false;
      seenIds.add(item.id);
      return true;
    });
    if (freshItems.length === 0) continue;

    const matchIndex = out.findIndex((s) => s.date === section.date);
    const sameCount = freshItems.length === section.items.length;

    if (matchIndex >= 0) {
      const target = out[matchIndex];
      target.items.push(...freshItems);
      if (sameCount) {
        target.dayIncome = Math.round((target.dayIncome + section.dayIncome) * 100) / 100;
        target.dayExpense = Math.round((target.dayExpense + section.dayExpense) * 100) / 100;
        target.net = Math.round((target.net + section.net) * 100) / 100;
      }
    } else {
      out.push({
        date: section.date,
        dayIncome: sameCount ? section.dayIncome : 0,
        dayExpense: sameCount ? section.dayExpense : 0,
        net: sameCount ? section.net : 0,
        items: freshItems,
      });
    }
  }

  return out;
}
