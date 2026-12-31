"use client";

import { Button } from "@/components/ui";
import { formatCurrency } from "@/lib/currency";
import { ALL_PACKS, type ModulePack, type SchoolSizeBand } from "@/lib/modules/catalog";

interface Entitlement {
  module_key: string;
  status: string;
  ends_at: string | null;
}

/** Each pack and whether it is on; a school buying packs also sees the free basics. */
export default function ModulePacks({
  sizeBand,
  entitlements,
  highlight,
  onPay,
  addOnsOnly,
}: {
  sizeBand: SchoolSizeBand;
  entitlements: Entitlement[];
  highlight?: string | null;
  onPay: (pack: ModulePack) => void;
  /** For a school on a plan: just these packs, without the free basics. */
  addOnsOnly?: ModulePack["key"][];
}) {
  const current = (key: string) => entitlements.find((e) => e.module_key === key);
  const isOn = (key: string) => {
    const e = current(key);
    return Boolean(
      e && ["active", "trial", "lifetime"].includes(e.status) && (!e.ends_at || new Date(e.ends_at) > new Date()),
    );
  };

  return (
    <ul className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
      {!addOnsOnly && (
        <li className="py-3">
          <p className="font-semibold text-[var(--on-surface)]">Basics — free</p>
          <p className="text-sm text-[var(--t3)]">Pupils, staff, attendance, messages, classes, timetable and terms.</p>
        </li>
      )}
      {ALL_PACKS.filter((pack) => !addOnsOnly || addOnsOnly.includes(pack.key)).map((pack) => {
        const on = pack.modules.every(isOn);
        const waiting = !on && pack.modules.some((key) => current(key)?.status === "pending");
        const asked = Boolean(highlight && (pack.modules as string[]).includes(highlight));
        return (
          <li
            key={pack.key}
            className={`flex flex-wrap items-center justify-between gap-3 py-3 ${asked ? "border-l-4 border-l-[var(--amber)] pl-3" : ""}`}
          >
            <div className="min-w-0 flex-1 basis-60">
              <p className="font-semibold text-[var(--on-surface)]">{pack.name}</p>
              <p className="text-sm text-[var(--t3)]">{pack.description}</p>
              <p className="mt-1 text-sm font-semibold tabular-nums text-[var(--t1)]">
                {formatCurrency(pack.annual_price[sizeBand])} a year
              </p>
            </div>
            {on ? (
              <span className="text-sm font-semibold text-[var(--green-ink)]">On</span>
            ) : waiting ? (
              <span className="text-sm font-semibold text-[var(--amber-ink)]">Waiting for confirmation</span>
            ) : (
              <Button onClick={() => onPay(pack)}>Pay</Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
