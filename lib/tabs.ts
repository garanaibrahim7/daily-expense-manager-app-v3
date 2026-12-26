import type { TabAction } from "@/components/tab-action-shared";

/** The tabs, defined once for the phone layout and the Quick view layout. */
export const tabs = [
  { name: "index", title: "Home", sf: { default: "house", selected: "house.fill" }, md: "home" },
  { name: "transactions", title: "Transactions", sf: { default: "list.bullet", selected: "list.bullet" }, md: "receipt_long" },
  { name: "analysis", title: "Analysis", sf: { default: "chart.bar", selected: "chart.bar.fill" }, md: "bar_chart" },
  { name: "accounts", title: "Accounts", sf: { default: "creditcard", selected: "creditcard.fill" }, md: "account_balance_wallet" },
] as const;

/** Quick add: one tap to a new transaction from every tab. */
export const tabAction: TabAction = { title: "Add transaction", sf: "plus", md: "add", web: "add", href: "/transaction" };
