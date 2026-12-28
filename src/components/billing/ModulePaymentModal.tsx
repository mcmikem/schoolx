"use client";

import { useEffect, useState } from "react";
import PaymentSent from "@/components/billing/PaymentSent";
import { usePaymentMethods } from "@/lib/hooks/usePaymentMethods";
import { useToast } from "@/components/Toast";
import { Button, Modal } from "@/components/ui";
import { AIRTEL_MERCHANT, MANUAL_PAYMENT_ACCOUNT } from "@/lib/billing/config";
import { formatCurrency } from "@/lib/currency";
import { waitForMomoPayment } from "@/lib/payments/wait-for-momo";

const FIELD = "min-h-[44px] w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm";

/** Pays for one pack: by phone prompt, or by sending money and reporting the code. */
export default function ModulePaymentModal({
  pack,
  onClose,
  onChanged,
}: {
  pack: { key: string; name: string; modules: string[] } | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [total, setTotal] = useState<number | null>(null);
  const [problem, setProblem] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState("");
  const methods = usePaymentMethods();
  const prompts = methods.mtn || methods.airtel;
  const key = pack?.key;
  const modules = pack?.modules;

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    setTotal(null);
    setProblem("");
    setCode("");
    setSent("");
    fetch("/api/billing/quote/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "module", moduleKeys: modules }),
    })
      .then((response) => response.json())
      .then((result) => {
        if (cancelled) return;
        if (result.success) setTotal(Number(result.data.totalDue));
        else setProblem(result.error || "Could not work out the price.");
      })
      .catch(() => !cancelled && setProblem("Could not work out the price."));
    return () => {
      cancelled = true;
    };
  }, [key, modules]);

  const checkout = async (payment: Record<string, string>) => {
    setBusy(true);
    try {
      const response = await fetch("/api/billing/module-checkout/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ moduleKeys: modules, ...payment }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || "Payment request failed");
      if (payment.provider === "manual") {
        setSent(payment.reference);
        return;
      }
      toast.info(result.instructions);
      onClose();
      const provider = payment.provider;
      if (provider === "mtn" || provider === "airtel") {
        void waitForMomoPayment(result.reference, provider).then((status) => {
          if (status === "completed") {
            toast.success("Payment received. The pack is on.");
            onChanged();
          } else if (status === "failed") {
            toast.error("The payment was not completed. Nothing has changed.");
          } else {
            toast.info("Still waiting for the network. The pack turns on once it confirms.");
          }
        });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Payment request failed");
    } finally {
      setBusy(false);
    }
  };

  const payByPrompt = (provider: "mtn" | "airtel") => {
    if (phone.trim().length < 9) {
      toast.error("Enter the mobile money number that will pay");
      return;
    }
    void checkout({ provider, phoneNumber: phone.trim() });
  };

  const sendCode = () => {
    if (code.trim().length < 3) {
      toast.error("Enter the transaction code or receipt number");
      return;
    }
    void checkout({ provider: "manual", method: "cash", reference: code.trim() });
  };

  return (
    <Modal isOpen={Boolean(pack)} onClose={onClose} title={`Pay for ${pack?.name ?? ""}`}>
      {sent ? (
        <PaymentSent amount={total} code={sent} />
      ) : problem ? (
        <p role="alert" className="text-sm text-[var(--red)]">
          {problem}
        </p>
      ) : total === null ? (
        <p role="status" className="text-sm text-[var(--t3)]">
          Working out the price…
        </p>
      ) : (
        <div className="space-y-4">
          <p className="text-base text-[var(--t1)]">
            <strong className="tabular-nums">{formatCurrency(total)}</strong> for one year
          </p>
          {prompts && (
            <>
              <label className="block text-xs font-semibold text-[var(--t2)]">
                Mobile money number that will pay
                <input
                  type="tel"
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="e.g. 0772 000 000"
                  className={`${FIELD} mt-1`}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                {methods.mtn && (
                  <Button loading={busy} onClick={() => payByPrompt("mtn")}>
                    Pay by MTN
                  </Button>
                )}
                {methods.airtel && (
                  <Button variant="secondary" disabled={busy} onClick={() => payByPrompt("airtel")}>
                    Pay by Airtel
                  </Button>
                )}
              </div>
            </>
          )}
          <div className={prompts ? "space-y-2 border-t border-[var(--border)] pt-3" : "space-y-2"}>
            <p className="text-sm text-[var(--t2)]">
              {prompts ? "Or pay" : "Pay"} {formatCurrency(total)} to Airtel merchant code{" "}
              <strong className="tabular-nums">{AIRTEL_MERCHANT.code}</strong> (dial {AIRTEL_MERCHANT.dial}, name{" "}
              <strong>{AIRTEL_MERCHANT.name}</strong>), then enter the transaction code.
            </p>
            <p className="text-sm text-[var(--t2)]">
              Or send it to {MANUAL_PAYMENT_ACCOUNT.network}{" "}
              <strong className="tabular-nums">{MANUAL_PAYMENT_ACCOUNT.number}</strong>, name{" "}
              <strong>{MANUAL_PAYMENT_ACCOUNT.name}</strong>.
            </p>
            <input
              aria-label="Transaction code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Transaction code"
              className={FIELD}
            />
            <Button variant="secondary" disabled={busy} onClick={sendCode}>
              Submit for confirmation
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
