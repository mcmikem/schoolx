"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import MaterialIcon from "@/components/MaterialIcon";
import RecordMoneyModals from "@/components/money/RecordMoneyModals";
import { PageErrorBoundary } from "@/components/PageErrorBoundary";
import { useToast } from "@/components/Toast";
import { Button, StatStrip } from "@/components/ui";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAcademic } from "@/lib/academic-context";
import { useAuth } from "@/lib/auth-context";
import { actuals, type BudgetLine, EXPENSE_LINES, FEES_KEY, INCOME_LINES, termPeriod } from "@/lib/budget";
import { formatCurrency } from "@/lib/currency";
import { DEMO_SUMMARY } from "@/lib/demo-summary";
import { useFeeSummary } from "@/lib/hooks/fees";
import { useMoney } from "@/lib/hooks/money";
import { timeoutFallback, withTimeout } from "@/lib/hooks/utils";
import { logger } from "@/lib/logger";
import { supabase } from "@/lib/supabase";

interface PlanRow {
  id?: string;
  planned: number;
}

export default function BudgetPage() {
  const { school, isDemo } = useAuth();
  const { academicYear, currentTerm } = useAcademic();
  const toast = useToast();
  const {
    expenses,
    otherIncome,
    loading: moneyLoading,
    error: moneyError,
    addExpense,
    addOtherIncome,
  } = useMoney(school?.id);
  const { summary: feeSummary } = useFeeSummary(school?.id, currentTerm, academicYear);

  const [plan, setPlan] = useState<Record<string, PlanRow>>({});
  const [changed, setChanged] = useState<Set<string>>(new Set());
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [terms, setTerms] = useState<{ term_number: number; academic_year: string; start_date: string }[]>([]);
  const [payments, setPayments] = useState<{ amount_paid: number; payment_date: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [recording, setRecording] = useState<"expense" | "income" | null>(null);

  const load = useCallback(async () => {
    if (!school?.id) return;
    setLoading(true);
    try {
      const [planRes, termRes] = await Promise.all([
        withTimeout(
          supabase
            .from("budget_items")
            .select("id, category, budgeted, term, academic_year")
            .eq("school_id", school.id),
          15000,
          timeoutFallback(),
        ),
        withTimeout(
          supabase.from("academic_terms").select("term_number, academic_year, start_date").eq("school_id", school.id),
          15000,
          timeoutFallback(),
        ),
      ]);
      if (planRes.error) throw planRes.error;

      // This term's plan; a row saved before plans had terms still counts until replaced.
      const next: Record<string, PlanRow> = {};
      for (const row of (planRes.data || []) as any[]) {
        const thisTerm = row.term === currentTerm && String(row.academic_year) === String(academicYear);
        if (thisTerm) next[row.category] = { id: row.id, planned: Number(row.budgeted) };
        else if (row.term === null && !next[row.category]) next[row.category] = { planned: Number(row.budgeted) };
      }
      setPlan(next);
      setChanged(new Set());
      setTerms((termRes.data || []) as typeof terms);

      const all: typeof payments = [];
      for (let start = 0; ; start += 1000) {
        const { data, error } = await withTimeout(
          supabase
            .from("fee_payments")
            .select("amount_paid, payment_date")
            .eq("school_id", school.id)
            .is("deleted_at", null)
            .range(start, start + 999),
          15000,
          timeoutFallback(),
        );
        if (error) throw error;
        all.push(...((data || []) as typeof payments));
        if (!data || data.length < 1000) break;
      }
      setPayments(all);
    } catch (err) {
      logger.error("Error loading budget:", err);
      toast.error("Could not load the budget");
    } finally {
      setLoading(false);
    }
  }, [school?.id, currentTerm, academicYear, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const period = useMemo(() => termPeriod(terms, currentTerm, academicYear), [terms, currentTerm, academicYear]);
  const { byKey, pending } = useMemo(() => {
    const collected = payments
      .filter(
        (p) => (p.payment_date || "").slice(0, 10) >= period.from && (p.payment_date || "").slice(0, 10) < period.to,
      )
      .reduce((sum, p) => sum + Number(p.amount_paid || 0), 0);
    return actuals(period, expenses, otherIncome, collected);
  }, [period, payments, expenses, otherIncome]);

  const billedFees = isDemo ? DEMO_SUMMARY.feesCollected + DEMO_SUMMARY.feesBalance : (feeSummary?.expectedTotal ?? 0);
  const planned = (key: string) => (key === FEES_KEY ? billedFees : (plan[key]?.planned ?? 0));
  const total = (lines: BudgetLine[], value: (key: string) => number) =>
    lines.reduce((sum, l) => sum + value(l.key), 0);
  const spentOf = (key: string) => byKey[key] ?? 0;

  const moneyIn = total(INCOME_LINES, spentOf);
  const moneyOut = total(EXPENSE_LINES, spentOf);
  const busy = loading || moneyLoading;

  const setPlanned = (key: string, value: number) => {
    setPlan((prev) => ({ ...prev, [key]: { ...prev[key], planned: Math.max(0, value) } }));
    setChanged((prev) => new Set(prev).add(key));
  };

  const savePlan = async () => {
    if (!school?.id) return;
    setSaving(true);
    try {
      for (const line of [...INCOME_LINES, ...EXPENSE_LINES]) {
        if (!changed.has(line.key)) continue;
        const row = plan[line.key];
        const { error } = await withTimeout(
          row.id
            ? supabase.from("budget_items").update({ budgeted: row.planned }).eq("id", row.id)
            : supabase.from("budget_items").insert({
                school_id: school.id,
                category: line.key,
                type: line.type,
                budgeted: row.planned,
                actual: 0,
                term: currentTerm,
                academic_year: academicYear,
              }),
          15000,
          timeoutFallback(),
        );
        if (error) throw error;
      }
      toast.success("Budget saved");
      await load();
    } catch (err: any) {
      toast.error(err?.message || "Failed to save the budget");
    } finally {
      setSaving(false);
    }
  };

  const section = (title: string, lines: BudgetLine[], type: "income" | "expense") => {
    const shown = lines.filter((l) => planned(l.key) > 0 || spentOf(l.key) > 0 || added.has(l.key) || l.key in plan);
    const hidden = lines.filter((l) => !shown.includes(l));
    return (
      <section aria-label={title}>
        <div className="flex items-baseline justify-between gap-3 border-b border-[var(--border)] pb-2">
          <h2 className="text-base font-bold text-[var(--t1)]">{title}</h2>
          <p className="text-sm tabular-nums text-[var(--t2)]">
            {formatCurrency(total(lines, spentOf))} of {formatCurrency(total(lines, planned))}
          </p>
        </div>
        {shown.length === 0 && <p className="py-4 text-sm text-[var(--t3)]">Nothing planned or recorded yet.</p>}
        <ul className="divide-y divide-[var(--border)]">
          {shown.map((line) => {
            const plan_ = planned(line.key);
            const done = spentOf(line.key);
            const left = plan_ - done;
            const over = type === "expense" && plan_ > 0 && left < 0;
            const share = plan_ > 0 ? Math.min(100, Math.round((done / plan_) * 100)) : 0;
            return (
              <li
                key={line.key}
                className="grid grid-cols-2 items-center gap-x-4 gap-y-2 py-3 sm:grid-cols-[1fr_11rem_9rem_10rem]"
              >
                <p className="col-span-2 text-sm font-semibold text-[var(--t1)] sm:col-span-1">{line.label}</p>
                <label className="block">
                  <span className="block text-xs text-[var(--t3)]">{line.key === FEES_KEY ? "Billed" : "Planned"}</span>
                  {line.key === FEES_KEY ? (
                    <span className="block py-2 text-sm tabular-nums text-[var(--t1)]">{formatCurrency(plan_)}</span>
                  ) : (
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      aria-label={`Planned for ${line.label}`}
                      value={plan[line.key]?.planned || ""}
                      placeholder="0"
                      onChange={(e) => setPlanned(line.key, Number(e.target.value))}
                      className="min-h-[44px] w-full rounded-sm border border-[var(--border)] bg-[var(--surface)] px-3 text-sm tabular-nums"
                    />
                  )}
                </label>
                <div>
                  <span className="block text-xs text-[var(--t3)]">{type === "income" ? "Received" : "Spent"}</span>
                  <span className="block py-2 text-sm font-semibold tabular-nums text-[var(--t1)]">
                    {formatCurrency(done)}
                  </span>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <p className={`text-xs tabular-nums ${over ? "font-bold text-[var(--red)]" : "text-[var(--t3)]"}`}>
                    {plan_ === 0
                      ? "Not planned"
                      : over
                        ? `Over by ${formatCurrency(-left)}`
                        : left <= 0
                          ? "Plan reached"
                          : `${formatCurrency(left)} ${type === "income" ? "to come" : "left"}`}
                  </p>
                  {plan_ > 0 && (
                    <div className="mt-1 h-1.5 bg-[var(--surface-container-high)]">
                      <div
                        className={`h-full ${over ? "bg-[var(--red)]" : "bg-[var(--primary)]"}`}
                        style={{ width: `${share}%` }}
                      />
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {hidden.length > 0 && (
          <select
            aria-label={`Add a ${title.toLowerCase()} category to the plan`}
            value=""
            onChange={(e) => setAdded((prev) => new Set(prev).add(e.target.value))}
            className="mt-2 min-h-[44px] w-full rounded-sm border border-[var(--border)] bg-[var(--surface)] px-3 text-sm sm:w-72"
          >
            <option value="">Plan another category…</option>
            {hidden.map((l) => (
              <option key={l.key} value={l.key}>
                {l.label}
              </option>
            ))}
          </select>
        )}
      </section>
    );
  };

  return (
    <PageErrorBoundary>
      <div className="space-y-6 p-4 pb-28 sm:p-6 sm:pb-6 lg:p-8">
        <PageHeader
          title="Budget"
          subtitle={`Term ${currentTerm} · ${academicYear} — your plan against what has come in and gone out`}
          actions={
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => setRecording("expense")}>
                <MaterialIcon icon="remove" />
                Add expense
              </Button>
              <Button variant="secondary" onClick={() => setRecording("income")}>
                <MaterialIcon icon="add" />
                Add income
              </Button>
            </div>
          }
        />

        {moneyError && <p className="text-sm text-[var(--red)]">{moneyError}</p>}

        <StatStrip
          variant="flat"
          columns={3}
          items={[
            { label: "Money in this term", value: busy ? "Loading…" : formatCurrency(moneyIn), tone: "positive" },
            { label: "Spent this term", value: busy ? "Loading…" : formatCurrency(moneyOut), tone: "negative" },
            {
              label: "Left",
              value: busy ? "Loading…" : formatCurrency(moneyIn - moneyOut),
              tone: moneyIn - moneyOut >= 0 ? "positive" : "negative",
            },
          ]}
        />

        {pending > 0 && (
          <p className="text-sm text-[var(--t2)]">
            {formatCurrency(pending)} of spending is waiting for approval and is not counted yet.{" "}
            <Link href="/dashboard/money" className="font-semibold text-[var(--primary)] underline">
              Review it
            </Link>
          </p>
        )}

        {section("Income", INCOME_LINES, "income")}
        {section("Spending", EXPENSE_LINES, "expense")}

        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={savePlan} loading={saving} disabled={changed.size === 0}>
            Save plan
          </Button>
          <Button variant="secondary" onClick={() => window.print()}>
            Print
          </Button>
          <Link href="/dashboard/money" className="text-sm font-semibold text-[var(--primary)] underline">
            See every entry
          </Link>
        </div>

        <RecordMoneyModals
          open={recording}
          onClose={() => setRecording(null)}
          addExpense={addExpense}
          addOtherIncome={addOtherIncome}
        />
      </div>
    </PageErrorBoundary>
  );
}
