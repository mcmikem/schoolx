"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { safeLocalStorage } from "@/lib/safe-storage";
import { useAuth } from "@/lib/auth-context";
import MaterialIcon from "@/components/MaterialIcon";
import { isRouteAllowed } from "@/components/dashboard/AccessControlGuard";
import type { UserRole } from "@/lib/roles";

/** The notice starts this many days before the trial ends. */
const WARN_FROM_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
const DISMISS_KEY = "trial-banner-dismissed";

export default function TrialBanner() {
  const { school, isDemo, user } = useAuth();
  const pathname = usePathname();
  const [dismissedAt, setDismissedAt] = useState(0);

  useEffect(() => {
    setDismissedAt(Number(safeLocalStorage.getItem(DISMISS_KEY)) || 0);
  }, []);

  const handleDismiss = () => {
    const now = Date.now();
    setDismissedAt(now);
    safeLocalStorage.setItem(DISMISS_KEY, String(now));
  };

  // Who: only people who can act on the bill. Teachers, parents and pupils
  // never see it. Comped tester schools and paid plans have nothing to renew.
  if (isDemo || school?.is_tester === true || school?.subscription_status !== "trial") return null;
  if (["enterprise", "lifetime", "max", "premium"].includes(String(school?.subscription_plan || ""))) return null;
  if (!isRouteAllowed(user?.role as UserRole | undefined, "/dashboard/billing")) return null;

  // When: on the home screen, in the last two weeks of the trial.
  if ((pathname || "").replace(/\/$/, "") !== "/dashboard" || !school?.trial_ends_at) return null;
  const daysLeft = Math.max(0, Math.ceil((new Date(school.trial_ends_at).getTime() - Date.now()) / DAY_MS));
  if (daysLeft > WARN_FROM_DAYS) return null;
  // Closing it buys three quiet days, but only one day in the final three.
  if (Date.now() - dismissedAt < (daysLeft <= 3 ? 1 : 3) * DAY_MS) return null;

  return (
    <div className="mx-4 sm:mx-6 mt-3 flex items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
      <MaterialIcon icon="schedule" className="text-[var(--t3)]" style={{ fontSize: 18 }} />
      <p className="min-w-0 flex-1 text-sm text-[var(--t1)]">
        {daysLeft > 0
          ? `Your free trial ends in ${daysLeft} day${daysLeft > 1 ? "s" : ""}.`
          : "Your free trial has ended."}
      </p>
      <Link
        href="/dashboard/billing"
        className="shrink-0 text-sm font-semibold text-[var(--primary)] underline underline-offset-4"
      >
        Choose a plan
      </Link>
      <button
        type="button"
        aria-label="Dismiss trial banner"
        onClick={handleDismiss}
        className="tap-44 p-1 text-[var(--t3)] hover:text-[var(--t1)]"
      >
        <MaterialIcon icon="close" style={{ fontSize: 16 }} />
      </button>
    </div>
  );
}
