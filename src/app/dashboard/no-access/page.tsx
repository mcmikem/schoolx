"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo } from "react";
import MaterialIcon from "@/components/MaterialIcon";
import ContactSupport from "@/components/ContactSupport";
import { useAuth } from "@/lib/auth-context";
import { canOpenSettingsPage } from "@/lib/role-tab-access";

function formatModuleLabel(moduleName: string): string {
  return moduleName
    .split("-")
    .join(" ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function NoAccessPage() {
  const { user, refreshSchoolFromAPI } = useAuth();
  const params = useSearchParams();
  const reason = params.get("reason") || "permission";
  const moduleName = params.get("module") || "feature";
  const portal = user?.role === "parent" ? "/parent-portal" : user?.role === "student" ? "/student-portal" : null;
  const canReviewAccess = !portal && canOpenSettingsPage(user?.role);

  const upgrade = reason === "feature" || reason === "plan";

  // The saved copy of the school may predate an upgrade, so fetch the current plan.
  useEffect(() => {
    if (reason === "plan") refreshSchoolFromAPI?.()?.catch(() => {});
  }, [reason, refreshSchoolFromAPI]);
  const summary = useMemo(() => {
    if (reason === "plan") {
      const plan = params.get("plan") === "enterprise" ? "Enterprise" : "Growth";
      return {
        title: `Part of the ${plan} plan`,
        message: `This screen opens when your school is on ${plan}. Nothing you have saved is lost.`,
      };
    }
    if (reason === "feature" && moduleName === "documents") {
      return {
        title: "Documents pack needed",
        message: "Your head teacher or bursar can get it under Settings, Billing & Plans.",
      };
    }
    if (reason === "feature") {
      return {
        title: "Upgrade required",
        message: `Your current plan does not include ${formatModuleLabel(moduleName)}.`,
      };
    }
    return {
      title: "Access restricted",
      message: "Your role does not include this page. Ask your head teacher if you need it.",
    };
  }, [reason, moduleName, params]);

  return (
    <div className="min-h-[calc(100vh-120px)] flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-xl rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-7 shadow-[var(--sh2)]">
        <div className="w-12 h-12 rounded-2xl bg-[var(--amber-soft)] flex items-center justify-center mb-4">
          <MaterialIcon icon="lock" className="text-[var(--amber)] text-[22px]" />
        </div>

        <h1 className="text-2xl font-bold text-[var(--t1)]">{summary.title}</h1>
        <p className="text-sm text-[var(--t2)] mt-2">{summary.message}</p>

        <div className={`mt-6 grid grid-cols-1 gap-3 ${canReviewAccess ? "sm:grid-cols-2" : ""}`}>
          <Link
            href={portal ?? "/dashboard"}
            className="rounded-xl bg-[var(--primary)] text-white px-4 py-2.5 text-sm font-semibold text-center"
          >
            {portal ? "Go to my portal" : "Go to Dashboard Home"}
          </Link>
          {canReviewAccess && (
            <Link
              href={upgrade ? "/dashboard/settings?tab=subscription" : "/dashboard/settings"}
              className="rounded-xl border border-[var(--border)] px-4 py-2.5 text-sm font-semibold text-[var(--t1)] text-center"
            >
              {upgrade ? "View Upgrade Options" : "Review My Access"}
            </Link>
          )}
        </div>

        <div className="mt-5">
          <ContactSupport
            variant="banner"
            message={
              upgrade
                ? "Need help upgrading your plan or activating a module?"
                : "Need help resolving access permissions?"
            }
            context={{
              moduleName: reason === "feature" ? formatModuleLabel(moduleName) : undefined,
            }}
          />
        </div>
      </div>
    </div>
  );
}
