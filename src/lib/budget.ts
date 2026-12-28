/**
 * The budget is a plan per category, compared with what Money In & Out records.
 *
 * `budget_items` allows one row per category name, whatever its type, so the
 * names that exist on both sides are stored under their own keys (several of
 * them predate this screen).
 */
import { EXPENSE_CATEGORIES, OTHER_INCOME_CATEGORIES, type ExpenseRow, type OtherIncomeRow } from "@/lib/hooks/money";

export type BudgetType = "income" | "expense";

export interface BudgetLine {
  /** Key used in `budget_items.category`. */
  key: string;
  type: BudgetType;
  label: string;
  /** The category as Money In & Out records it; null for billed fees. */
  source: string | null;
}

const INCOME_KEYS: Record<string, string> = { grant: "government_grant", donation: "donations", other: "other_income" };
const EXPENSE_KEYS: Record<string, string> = { other: "other_expense", fees: "upe_fees" };

export const FEES_KEY = "fees";

export const INCOME_LINES: BudgetLine[] = [
  { key: FEES_KEY, type: "income", label: "School fees", source: null },
  ...OTHER_INCOME_CATEGORIES.map((c) => ({
    key: INCOME_KEYS[c.value] ?? c.value,
    type: "income" as const,
    label: c.label,
    source: c.value,
  })),
];

export const EXPENSE_LINES: BudgetLine[] = EXPENSE_CATEGORIES.map((c) => ({
  key: EXPENSE_KEYS[c.value] ?? c.value,
  type: "expense" as const,
  label: c.label,
  source: c.value,
}));

export interface Period {
  from: string;
  /** Exclusive. */
  to: string;
}

/** A term runs until the next one starts, so holiday spending is not lost. */
export function termPeriod(
  terms: { term_number: number; academic_year: string; start_date: string }[],
  term: number,
  academicYear: string,
): Period {
  const sorted = [...terms].filter((t) => t.start_date).sort((a, b) => a.start_date.localeCompare(b.start_date));
  const index = sorted.findIndex((t) => t.term_number === term && t.academic_year === academicYear);
  if (index < 0) return { from: `${academicYear}-01-01`, to: `${Number(academicYear) + 1}-01-01` };
  return { from: sorted[index].start_date, to: sorted[index + 1]?.start_date ?? "9999-12-31" };
}

const within = (date: string, period: Period) => date >= period.from && date < period.to;

/** Actual amounts by budget key. Only approved or paid spending has gone. */
export function actuals(
  period: Period,
  expenses: ExpenseRow[],
  income: OtherIncomeRow[],
  feesCollected: number,
): { byKey: Record<string, number>; pending: number } {
  const byKey: Record<string, number> = { [FEES_KEY]: feesCollected };
  let pending = 0;
  const add = (lines: BudgetLine[], category: string, amount: number) => {
    const line = lines.find((l) => l.source === category) ?? lines.find((l) => l.source === "other")!;
    byKey[line.key] = (byKey[line.key] ?? 0) + amount;
  };
  for (const e of expenses) {
    if (!within(e.expense_date, period)) continue;
    if (e.status === "pending") pending += Number(e.amount || 0);
    if (e.status === "approved" || e.status === "paid") add(EXPENSE_LINES, e.category, Number(e.amount || 0));
  }
  for (const r of income) {
    if (within(r.received_on, period)) add(INCOME_LINES, r.category, Number(r.amount || 0));
  }
  return { byKey, pending };
}
