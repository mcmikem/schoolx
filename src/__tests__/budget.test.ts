import { severityToRow, rowToSeverity } from "@/lib/behavior-record";
import { actuals, EXPENSE_LINES, INCOME_LINES, termPeriod } from "@/lib/budget";

const expense = (category: string, amount: number, status = "approved", expense_date = "2026-10-01") =>
  ({ category, amount, status, expense_date }) as any;
const period = { from: "2026-09-14", to: "9999-12-31" };

describe("budget", () => {
  it("gives every category its own stored key", () => {
    const keys = [...INCOME_LINES, ...EXPENSE_LINES].map((l) => l.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("counts every category, but only approved or paid spending in the term", () => {
    const { byKey, pending } = actuals(
      period,
      [
        expense("food", 100),
        expense("other", 7),
        expense("food", 50, "paid"),
        expense("food", 999, "rejected"),
        expense("food", 30, "pending"),
        expense("food", 999, "approved", "2026-03-01"),
      ],
      [{ category: "grant", amount: 20, received_on: "2026-10-02" } as any],
      500,
    );
    expect(byKey).toEqual({ fees: 500, food: 150, other_expense: 7, government_grant: 20 });
    expect(pending).toBe(30);
  });

  it("runs a term until the next one starts", () => {
    const terms = [
      { term_number: 2, academic_year: "2026", start_date: "2026-05-25" },
      { term_number: 3, academic_year: "2026", start_date: "2026-09-14" },
    ];
    expect(termPeriod(terms, 2, "2026")).toEqual({ from: "2026-05-25", to: "2026-09-14" });
    expect(termPeriod([], 1, "2026")).toEqual({ from: "2026-01-01", to: "2027-01-01" });
  });
});

describe("behaviour severity", () => {
  it("survives being saved and read back", () => {
    for (const severity of ["Positive", "Minor", "Moderate", "Serious", "Critical"]) {
      expect(rowToSeverity(severityToRow(severity))).toBe(severity);
    }
  });
});
