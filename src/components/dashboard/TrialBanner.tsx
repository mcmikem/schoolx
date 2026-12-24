"use client";
import { useState, useEffect } from "react";
import { safeLocalStorage } from "@/lib/safe-storage";
import { useAuth } from "@/lib/auth-context";
import MaterialIcon from "@/components/MaterialIcon";
import { isRouteAllowed } from "@/components/dashboard/AccessControlGuard";
import type { UserRole } from "@/lib/roles";

export default function TrialBanner() {
  const { school, isDemo, user } = useAuth();
  const [dismissed, setDismissed] = useState(false);
  const [daysLeft, setDaysLeft] = useState(0);

  useEffect(() => {
    if (school?.trial_ends_at) {
      const end = new Date(school.trial_ends_at).getTime();
      const now = Date.now();
      const days = Math.max(0, Math.ceil((end - now) / (1000 * 60 * 60 * 24)));
      setDaysLeft(days);
    }

    const stored = safeLocalStorage.getItem("trial-banner-dismissed");
    if (stored) {
      const dismissedAt = parseInt(stored);
      if (Date.now() - dismissedAt < 24 * 60 * 60 * 1000) {
        setDismissed(true);
      }
    }
  }, [school?.trial_ends_at]);

  const handleDismiss = () => {
    setDismissed(true);
    safeLocalStorage.setItem("trial-banner-dismissed", Date.now().toString());
  };

  // Tester schools are comped through the current and next academic term —
  // an "Upgrade now!" banner to a comp school is just noise. Also hide for
  // enterprise/lifetime plans (which is what tester schools receive) and when
  // tester status is unknown (stale cached data).
  const isTester = school?.is_tester === true;
  const plan = String(school?.subscription_plan || "");
  const isPaidPlan = plan === "enterprise" || plan === "lifetime" || plan === "max" || plan === "premium";
  // The school's bill is not a parent's or pupil's business.
  if (user?.role === "parent" || user?.role === "student") return null;
  if (dismissed || isDemo || isTester || isPaidPlan || school?.subscription_status !== "trial") return null;

  return (
    <div className="bg-[#0045ad] border-b border-[#0045ad] px-3 py-1 sm:py-2">
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-2 sm:gap-3">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <div className="hidden sm:flex w-7 h-7 bg-amber-400 rounded-lg items-center justify-center shrink-0">
            <MaterialIcon icon="school" className="text-white" style={{ fontSize: 16 }} />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-white [overflow-wrap:break-word]">
              {daysLeft > 0
                ? `${daysLeft} day${daysLeft > 1 ? "s" : ""} left in free trial`
                : "Trial expired - Upgrade now!"}
            </div>
            <div className="text-xs text-white/85 mt-0.5 hidden sm:block">
              Powered by{" "}
              <a
                href="https://omuto.org/osx.php"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-amber-400"
              >
                Omuto Foundation
              </a>
              : Empowering Schools through OSX
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <a
            href="https://essentials.omuto.org"
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:inline-flex items-center gap-1 text-xs font-medium text-white/85 hover:text-white px-2 py-1.5 rounded-lg hover:bg-white/10 transition-colors"
          >
            <MaterialIcon icon="shopping_bag" style={{ fontSize: 14 }} />
            Shop Omuto Essentials
          </a>
          {isRouteAllowed(user?.role as UserRole | undefined, "/dashboard/billing") ? (
            <a
              href="/dashboard/billing"
              className="inline-flex items-center gap-1 text-xs font-bold text-[var(--t1)] px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-500 transition-all shadow-lg shadow-amber-500/20"
            >
              <MaterialIcon icon="rocket_launch" style={{ fontSize: 14 }} />
              Upgrade Now
            </a>
          ) : (
            <span className="hidden sm:inline-flex items-center gap-1 text-xs font-medium text-amber-200 px-3 py-1.5 rounded-lg bg-white/10">
              Ask an administrator to upgrade
            </span>
          )}
          <button
            aria-label="Dismiss trial banner"
            onClick={handleDismiss}
            className="tap-44 p-1 text-white/80 hover:text-white transition-colors"
          >
            <MaterialIcon icon="close" style={{ fontSize: 16 }} />
          </button>
        </div>
      </div>
    </div>
  );
}
