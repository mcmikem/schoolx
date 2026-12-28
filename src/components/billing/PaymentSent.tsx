"use client";

import { formatCurrency } from "@/lib/currency";
import { generateSupportWhatsAppLink } from "@/lib/support-contact";

/** Shown after a school reports a payment: nobody is alerted unless they tell us. */
export default function PaymentSent({
  amount,
  code,
  schoolName,
}: {
  amount: number | null;
  code: string;
  schoolName?: string;
}) {
  const paid = amount ? formatCurrency(amount) : "my subscription";
  const link = generateSupportWhatsAppLink({
    schoolName,
    topic: `I paid ${paid}, transaction code ${code}. Please confirm it.`,
  });
  return (
    <div role="status" className="space-y-3">
      <p className="text-sm text-[var(--t1)]">
        We have your code <strong>{code}</strong>. It turns on after we check the money arrived.
      </p>
      <a
        href={link}
        target="_blank"
        rel="noopener noreferrer"
        className="flex min-h-[44px] items-center justify-center rounded-lg bg-[var(--primary)] px-4 text-sm font-semibold text-white"
      >
        Tell us on WhatsApp so we check it now
      </a>
    </div>
  );
}
