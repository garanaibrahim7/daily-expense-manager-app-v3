import { expect, test } from "bun:test";

import type { Transaction, TransactionSection } from "./api/types";
import {
  dayLabel,
  dayLabelFromKey,
  formatAmount,
  formatAnalysisBucket,
  formatCompactAmount,
  limitStateFromStatus,
  mergeTransactionSections,
  parseAmount,
  parseSignedAmount,
} from "./ledger";

const makeTxn = (id: string, amount: number, type: Transaction["type"] = "out", date = 1700000000000): Transaction => ({
  id,
  modeId: "m1",
  amount,
  type,
  category: "Food",
  note: null,
  date,
  createdAt: date,
  updatedAt: date,
  synced: true,
  isExcluded: false,
  transferId: null,
  transferRole: null,
});

test("amounts are formatted in INR with Indian grouping and in USD with standard grouping", () => {
  expect(formatAmount(184250)).toBe("₹1,84,250");
  expect(formatAmount(450.5)).toBe("₹450.50");
  expect(formatAmount(-1200)).toBe("−₹1,200");
  expect(formatAmount(85000, { sign: true })).toBe("+₹85,000");
  expect(formatAmount(1234567, { currency: "USD" })).toBe("$1,234,567");
  expect(formatCompactAmount(150000, "INR")).toBe("1.5L");
  expect(formatCompactAmount(1500000, "USD")).toBe("1.5M");
});

test("amounts are parsed cleanly for positive and signed inputs", () => {
  expect(parseAmount("1,250")).toBe(1250);
  expect(parseAmount("₹ 450.5")).toBe(450.5);
  expect(parseAmount("")).toBe(0);
  expect(parseSignedAmount("-1,500.25")).toBe(-1500.25);
  expect(parseSignedAmount("−250")).toBe(-250);
  expect(parseSignedAmount("500")).toBe(500);
});

test("spend limit state maps backend status and fallback thresholds", () => {
  expect(limitStateFromStatus("ok", 500, 1000)).toBe("ok");
  expect(limitStateFromStatus("warning", 900, 1000)).toBe("near");
  expect(limitStateFromStatus("exceeded", 1000, 1000)).toBe("over");
  expect(limitStateFromStatus(undefined, 900, 1000)).toBe("near");
  expect(limitStateFromStatus(undefined, 1001, 1000)).toBe("over");
});

test("day labels and analysis bucket formatting match local dates", () => {
  const now = new Date(2026, 11, 25, 15, 0);
  expect(dayLabel(new Date(2026, 11, 25, 9, 0), now)).toBe("Today");
  expect(dayLabelFromKey("2026-12-24", now)).toBe("Yesterday");
  expect(formatAnalysisBucket("2026-12", "month")).toEqual({ tick: "Dec", label: "Dec 2026" });
  expect(formatAnalysisBucket("2026-12-25", "day").label).toContain("25 Dec");
});

test("paginated server sections merge without duplicating items or headers", () => {
  const page1: TransactionSection[] = [
    { date: "2026-12-25", dayIncome: 0, dayExpense: 100, net: -100, items: [makeTxn("t1", 100)] },
  ];
  const page2: TransactionSection[] = [
    { date: "2026-12-25", dayIncome: 0, dayExpense: 50, net: -50, items: [makeTxn("t1", 100), makeTxn("t2", 50)] },
    { date: "2026-12-24", dayIncome: 500, dayExpense: 0, net: 500, items: [makeTxn("t3", 500, "in")] },
  ];
  const merged = mergeTransactionSections(page1, page2);
  expect(merged).toHaveLength(2);
  expect(merged[0].items.map((i) => i.id)).toEqual(["t1", "t2"]);
  expect(merged[1].items.map((i) => i.id)).toEqual(["t3"]);
});
