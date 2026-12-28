"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import MaterialIcon from "@/components/MaterialIcon";
import { Button, StatStrip } from "@/components/ui";
import { PageHeader } from "@/components/ui/PageHeader";
import { EXPENSE_CATEGORIES, OTHER_INCOME_CATEGORIES, useMoney, type ExpenseStatus } from "@/lib/hooks/money";
import RecordMoneyModals from "@/components/money/RecordMoneyModals";
import { formatCurrency } from "@/lib/currency";
import UnebQuarantinePanel from "@/components/fees/UnebQuarantinePanel";

/**
 * Money out, and the money in that is not fees.
 *
 * A bursar is asked two things every month: how much came in, and how much
 * went out. Before this the app only knew about fees going in, so the second
 * question had no answer anywhere in it.
 *
 * Built mobile-first: this is opened on a phone at a counter, often on a poor
 * connection, so figures are shown even when a refresh fails rather than
 * blanking the screen.
 */

type Tab = "position" | "expenses" | "income";

const STATUS_TONE: Record<ExpenseStatus, string> = {
  pending: "bg-[var(--amber-soft)] text-[var(--amber-ink)]",
  approved: "bg-blue-50 text-blue-700",
  paid: "bg-[var(--green-soft)] text-[var(--green-ink)]",
  rejected: "bg-red-50 text-red-700",
};

export default function MoneyPage() {
  const { school } = useAuth();
  const {
    expenses,
    otherIncome,
    loading,
    error,
    position,
    byCategory,
    refresh,
    addExpense,
    setExpenseStatus,
    addOtherIncome,
  } = useMoney(school?.id);

  const [tab, setTab] = useState<Tab>("position");
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [incomeOpen, setIncomeOpen] = useState(false);
  const maxSpend = useMemo(() => Math.max(...byCategory.map((c) => c.amount), 1), [byCategory]);

  const label = (value: string) =>
    EXPENSE_CATEGORIES.find((c) => c.value === value)?.label ??
    OTHER_INCOME_CATEGORIES.find((c) => c.value === value)?.label ??
    value;

  return (
    <div className="space-y-5 p-4 pb-28 sm:p-6 sm:pb-6">
      <PageHeader
        title="Money in and out"
        subtitle="Everything recorded so far"
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => setIncomeOpen(true)}>
              <MaterialIcon className="text-base mr-1">add</MaterialIcon> Income
            </Button>
            <Button variant="primary" size="sm" onClick={() => setExpenseOpen(true)}>
              <MaterialIcon className="text-base mr-1">remove</MaterialIcon> Expense
            </Button>
          </div>
        }
      />

      {error && (
        <div className="rounded-xl border border-[var(--amber)]/30 bg-[var(--amber-soft)] px-4 py-3 text-sm text-[var(--t2)]">
          {error}{" "}
          <button className="font-semibold underline" onClick={() => void refresh()}>
            Try again
          </button>
        </div>
      )}

      {/* Position first — it is the answer bursars are asked for. */}
      <StatStrip
        variant="flat"
        columns={5}
        items={[
          {
            label: "Money in",
            value: loading ? "Loading…" : formatCurrency(position.moneyIn),
            tone: "positive",
            hint: loading ? "Loading balances" : `Fees ${formatCurrency(position.feesCollected)}`,
          },
          {
            label: "Money out",
            value: loading ? "Loading…" : formatCurrency(position.moneyOut),
            tone: "negative",
            hint: loading ? "Loading expenses" : `${formatCurrency(position.pendingOut)} pending`,
          },
          {
            label: "Balance",
            value: loading ? "Loading…" : formatCurrency(position.balance),
            tone: position.balance >= 0 ? "positive" : "negative",
          },
          {
            label: "Available",
            value: loading ? "Loading…" : formatCurrency(position.available),
            tone: position.available >= 0 ? "positive" : "negative",
            hint: loading
              ? "Loading position"
              : position.unebHeld > 0
                ? `UNEB held ${formatCurrency(position.unebHeld)}`
                : "Excludes UNEB money held",
          },
          {
            label: "Other income",
            value: loading ? "Loading…" : formatCurrency(position.otherIncome),
            tone: "info",
            hint: "Not school fees",
          },
        ]}
      />

      <div className="flex gap-2 border-b border-[var(--border)]">
        {(
          [
            ["position", "Position"],
            ["expenses", "Expenses"],
            ["income", "Other income"],
          ] as const
        ).map(([id, text]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`min-h-[44px] px-4 text-sm font-semibold border-b-2 -mb-px ${
              tab === id ? "border-[var(--primary)] text-[var(--primary)]" : "border-transparent text-[var(--t3)]"
            }`}
          >
            {text}
          </button>
        ))}
      </div>

      {tab === "position" && (
        <div className="space-y-5">
          <UnebQuarantinePanel />
          <section className="border-t border-[var(--border)] pt-4">
            <h2 className="text-sm font-bold text-[var(--t1)]">Where the money went</h2>
            <p className="mt-1 text-xs text-[var(--t3)]">Approved and paid spending.</p>
            {loading ? (
              <p role="status" className="mt-4 text-sm text-[var(--t3)]">
                Loading spending…
              </p>
            ) : byCategory.length === 0 ? (
              <p className="mt-4 text-sm text-[var(--t3)]">No spending recorded yet.</p>
            ) : (
              <ul className="mt-4 space-y-3">
                {byCategory.map((row) => (
                  <li key={row.category}>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-[13px] text-[var(--t2)]">{label(row.category)}</span>
                      <span className="text-[13px] font-bold tabular-nums text-[var(--t1)]">
                        {formatCurrency(row.amount)}
                      </span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--surface-container-high)]">
                      <div
                        className="h-full rounded-full bg-[var(--primary)]"
                        style={{ width: `${Math.round((row.amount / maxSpend) * 100)}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="border-t border-[var(--border)] pt-4">
            <h2 className="text-sm font-bold text-[var(--t1)]">Spending waiting for approval</h2>
            <p className="mt-1 text-xs text-[var(--t3)]">
              Not yet counted as gone. Approve it once the head teacher has seen it.
            </p>
            <p className="mt-3 text-2xl font-bold tabular-nums text-[var(--amber)]">
              {formatCurrency(position.pendingOut)}
            </p>
            <Link
              href="/dashboard/expense-approvals"
              className="mt-3 inline-flex min-h-[44px] items-center text-sm font-semibold text-[var(--primary)] underline"
            >
              Go to approvals
            </Link>
          </section>
        </div>
      )}

      {tab === "expenses" && (
        <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
          {loading ? (
            <p role="status" className="py-6 text-center text-sm text-[var(--t3)]">
              Loading expenses…
            </p>
          ) : expenses.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--t3)]">
              Nothing spent yet. Record the first expense with the Expense button above.
            </p>
          ) : (
            expenses.map((e) => (
              <article key={e.id} className="py-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[15px] font-semibold text-[var(--t1)]">{e.description}</p>
                    <p className="mt-0.5 text-xs text-[var(--t3)]">
                      {label(e.category)} · {e.expense_date}
                      {e.payee ? ` · ${e.payee}` : ""}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[15px] font-bold tabular-nums text-[var(--t1)]">{formatCurrency(e.amount)}</p>
                    <span
                      className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_TONE[e.status]}`}
                    >
                      {e.status}
                    </span>
                  </div>
                </div>
                {e.is_petty_cash && (
                  <p className="mt-2 text-xs font-semibold text-[var(--t3)]">Petty cash · needs a voucher</p>
                )}
                {e.wht_amount > 0 && (
                  <p className="mt-1 text-xs text-[var(--t3)]">
                    Withholding tax {formatCurrency(e.wht_amount)} (6%, above UGX 1,000,000)
                  </p>
                )}
                {e.status === "pending" && (
                  <div className="mt-3 flex gap-2">
                    <button
                      onClick={() => void setExpenseStatus(e.id, "approved")}
                      className="min-h-[44px] flex-1 rounded-xl bg-[var(--primary)] px-3 text-[13px] font-semibold text-[var(--on-primary)]"
                    >
                      Approve
                    </button>
                    <button
                      onClick={() => void setExpenseStatus(e.id, "rejected")}
                      className="min-h-[44px] rounded-xl border border-[var(--border)] px-4 text-[13px] font-semibold text-[var(--t2)]"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </article>
            ))
          )}
        </div>
      )}

      {tab === "income" && (
        <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
          {loading ? (
            <p role="status" className="py-6 text-center text-sm text-[var(--t3)]">
              Loading income…
            </p>
          ) : otherIncome.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--t3)]">
              Nothing yet. Capitation, grants, donations and farm income belong here.
            </p>
          ) : (
            otherIncome.map((r) => (
              <article key={r.id} className="flex items-center justify-between gap-3 py-4">
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold text-[var(--t1)]">{r.source}</p>
                  <p className="mt-0.5 text-xs text-[var(--t3)]">
                    {label(r.category)} · {r.received_on}
                    {r.reference ? ` · ${r.reference}` : ""}
                  </p>
                </div>
                <p className="shrink-0 text-[15px] font-bold tabular-nums text-[var(--green)]">
                  {formatCurrency(r.amount)}
                </p>
              </article>
            ))
          )}
        </div>
      )}

      <RecordMoneyModals
        open={expenseOpen ? "expense" : incomeOpen ? "income" : null}
        onClose={() => {
          setExpenseOpen(false);
          setIncomeOpen(false);
        }}
        addExpense={addExpense}
        addOtherIncome={addOtherIncome}
      />
    </div>
  );
}
