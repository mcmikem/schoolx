"use client";

import { useState } from "react";
import { useToast } from "@/components/Toast";
import { Button, Modal, ModalFooter } from "@/components/ui";
import { EXPENSE_CATEGORIES, OTHER_INCOME_CATEGORIES, type useMoney } from "@/lib/hooks/money";
import { getLocalDateString } from "@/lib/hooks/utils";

type Money = ReturnType<typeof useMoney>;

/** The "record an expense" and "record other income" forms, shared by Money and Budget. */
export default function RecordMoneyModals({
  open,
  onClose,
  addExpense,
  addOtherIncome,
}: {
  open: "expense" | "income" | null;
  onClose: () => void;
  addExpense: Money["addExpense"];
  addOtherIncome: Money["addOtherIncome"];
}) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);

  const [expenseForm, setExpenseForm] = useState({
    category: "supplies",
    description: "",
    amount: "",
    expense_date: getLocalDateString(),
    payee: "",
    document_ref: "",
    is_petty_cash: false,
    wht_applicable: false,
  });
  const [incomeForm, setIncomeForm] = useState({
    source: "",
    category: "grant",
    amount: "",
    received_on: getLocalDateString(),
    reference: "",
  });

  const submitExpense = async () => {
    const amount = Number(expenseForm.amount);
    if (!expenseForm.description.trim()) return toast.error("Say what the money was for");
    if (!amount || amount <= 0) return toast.error("Enter the amount spent");
    setSaving(true);
    try {
      await addExpense({
        category: expenseForm.category,
        description: expenseForm.description.trim(),
        amount,
        expense_date: expenseForm.expense_date,
        payee: expenseForm.payee.trim() || undefined,
        document_ref: expenseForm.document_ref.trim() || undefined,
        is_petty_cash: expenseForm.is_petty_cash,
        wht_applicable: expenseForm.wht_applicable,
      });
      toast.success("Expense recorded and sent for approval");
      onClose();
      setExpenseForm((f) => ({ ...f, description: "", amount: "", payee: "", document_ref: "" }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not record the expense");
    } finally {
      setSaving(false);
    }
  };

  const submitIncome = async () => {
    const amount = Number(incomeForm.amount);
    if (!incomeForm.source.trim()) return toast.error("Say where the money came from");
    if (!amount || amount <= 0) return toast.error("Enter the amount received");
    setSaving(true);
    try {
      await addOtherIncome({
        source: incomeForm.source.trim(),
        category: incomeForm.category,
        amount,
        received_on: incomeForm.received_on,
        reference: incomeForm.reference.trim() || undefined,
      });
      toast.success("Other income recorded");
      onClose();
      setIncomeForm((f) => ({ ...f, source: "", amount: "", reference: "" }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not record the income");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Modal isOpen={open === "expense"} onClose={onClose} title="Record an expense">
        <div className="space-y-4">
          <div className="space-y-3">
            <Field label="What was it for">
              <input
                value={expenseForm.description}
                onChange={(e) => setExpenseForm((f) => ({ ...f, description: e.target.value }))}
                className="min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"
                placeholder="e.g. Bought 20 exercise books"
              />
            </Field>
            <Field label="Category">
              <select
                value={expenseForm.category}
                onChange={(e) => setExpenseForm((f) => ({ ...f, category: e.target.value }))}
                className="min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Amount (UGX)">
              <input
                type="number"
                inputMode="numeric"
                value={expenseForm.amount}
                onChange={(e) => setExpenseForm((f) => ({ ...f, amount: e.target.value }))}
                className="min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"
              />
            </Field>
            <Field label="Date">
              <input
                type="date"
                value={expenseForm.expense_date}
                onChange={(e) => setExpenseForm((f) => ({ ...f, expense_date: e.target.value }))}
                className="min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"
              />
            </Field>
            <Field label="Paid to (optional)">
              <input
                value={expenseForm.payee}
                onChange={(e) => setExpenseForm((f) => ({ ...f, payee: e.target.value }))}
                className="min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"
              />
            </Field>
            <label className="flex min-h-[44px] items-center gap-3 text-sm text-[var(--t2)]">
              <input
                type="checkbox"
                checked={expenseForm.is_petty_cash}
                onChange={(e) => setExpenseForm((f) => ({ ...f, is_petty_cash: e.target.checked }))}
                className="h-5 w-5"
              />
              Paid from petty cash (needs a voucher)
            </label>
            <label className="flex min-h-[44px] items-center gap-3 text-sm text-[var(--t2)]">
              <input
                type="checkbox"
                checked={expenseForm.wht_applicable}
                onChange={(e) => setExpenseForm((f) => ({ ...f, wht_applicable: e.target.checked }))}
                className="h-5 w-5"
              />
              Withholding tax applies (6% above UGX 1,000,000)
            </label>
          </div>
        </div>
        <ModalFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submitExpense} loading={saving}>
            Save expense
          </Button>
        </ModalFooter>
      </Modal>

      <Modal isOpen={open === "income"} onClose={onClose} title="Record other income">
        <div className="space-y-4">
          <div className="space-y-3">
            <Field label="Where did it come from?">
              <input
                value={incomeForm.source}
                onChange={(e) => setIncomeForm((f) => ({ ...f, source: e.target.value }))}
                className="min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"
                placeholder="e.g. Capitation Term 2"
              />
            </Field>
            <Field label="Type">
              <select
                value={incomeForm.category}
                onChange={(e) => setIncomeForm((f) => ({ ...f, category: e.target.value }))}
                className="min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"
              >
                {OTHER_INCOME_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Amount (UGX)">
              <input
                type="number"
                inputMode="numeric"
                value={incomeForm.amount}
                onChange={(e) => setIncomeForm((f) => ({ ...f, amount: e.target.value }))}
                className="min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"
              />
            </Field>
            <Field label="Date received">
              <input
                type="date"
                value={incomeForm.received_on}
                onChange={(e) => setIncomeForm((f) => ({ ...f, received_on: e.target.value }))}
                className="min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"
              />
            </Field>
            <Field label="Reference (optional)">
              <input
                value={incomeForm.reference}
                onChange={(e) => setIncomeForm((f) => ({ ...f, reference: e.target.value }))}
                className="min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"
                placeholder="Receipt or transfer number"
              />
            </Field>
          </div>
        </div>
        <ModalFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submitIncome} loading={saving}>
            Save income
          </Button>
        </ModalFooter>
      </Modal>
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-[var(--t2)]">{label}</span>
      {children}
    </label>
  );
}
