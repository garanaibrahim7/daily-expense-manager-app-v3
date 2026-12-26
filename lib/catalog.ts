import type { TransactionType } from "./api/types";

/** Categories in the order they are picked most. Icons are SF Symbol names with a Material twin in lib/symbols. */
export const CATEGORIES: Record<TransactionType, { name: string; icon: string }[]> = {
  out: [
    { name: "Food", icon: "fork.knife" },
    { name: "Groceries", icon: "cart" },
    { name: "Transport", icon: "car" },
    { name: "Shopping", icon: "bag" },
    { name: "Bills", icon: "bolt" },
    { name: "Rent", icon: "house" },
    { name: "Health", icon: "pills" },
    { name: "Fun", icon: "tv" },
    { name: "Other", icon: "tag" },
  ],
  in: [
    { name: "Salary", icon: "briefcase" },
    { name: "Freelance", icon: "keyboard" },
    { name: "Refund", icon: "arrow.uturn.backward" },
    { name: "Gift", icon: "gift" },
    { name: "Interest", icon: "building.columns" },
    { name: "Other", icon: "tag" },
  ],
};

export function categoryIcon(type: TransactionType, name: string | null | undefined): string {
  if (!name) return "tag";
  return CATEGORIES[type].find((c) => c.name.toLowerCase() === name.toLowerCase())?.icon ?? "tag";
}

export const ACCOUNT_ICONS = ["building.columns", "banknote", "creditcard", "iphone", "bag", "briefcase", "gift", "star"];

/** Maps common backend default icon strings to known SF Symbols. */
const ICON_ALIASES: Record<string, string> = {
  wallet: "wallet",
  bank: "building.columns",
  cash: "banknote",
  card: "creditcard",
  "credit-card": "creditcard",
  savings: "star",
  phone: "iphone",
};

export function normalizeAccountIcon(icon: string | null | undefined): string {
  if (!icon) return "wallet";
  return ICON_ALIASES[icon.toLowerCase()] ?? icon;
}

/** One lightness for every account hue, dark enough to carry an icon on its own tint. */
export const ACCOUNT_COLORS = ["#2563eb", "#d97706", "#0891b2", "#7c3aed", "#db2777", "#059669", "#ea580c", "#64748b"];

export const SUPPORTED_CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "SGD"] as const;
