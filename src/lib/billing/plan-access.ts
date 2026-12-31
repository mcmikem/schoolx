/**
 * What a paid Starter or Growth school can open, send and add.
 *
 * Limits apply only once a school is paying for one of those plans. Trials,
 * testers, lifetime and Enterprise open every screen, and schools that buy packs
 * are gated by their packs instead. Kept free of server imports so the proxy,
 * the menu and the API routes all read the same list.
 */

export type NeededPlan = "growth" | "enterprise";

export interface PlanSchool {
  subscription_plan?: string | null;
  subscription_status?: string | null;
  billing_mode?: string | null;
  is_tester?: boolean | null;
}

const SCREENS: Record<NeededPlan, string[]> = {
  growth: [
    "/parent-portal",
    "/dashboard/parent-inbox",
    "/dashboard/auto-sms",
    "/dashboard/money",
    "/dashboard/budget",
    "/dashboard/expense-approvals",
    "/dashboard/timetable",
    "/dashboard/analytics",
    "/dashboard/class-comparison",
    "/dashboard/trends",
  ],
  enterprise: [
    "/dashboard/dorm",
    "/dashboard/dorm-attendance",
    "/dashboard/dorm-supplies",
    "/dashboard/transport",
    "/dashboard/library",
    "/dashboard/health",
    "/dashboard/health-log",
    "/dashboard/payroll",
    "/dashboard/leave",
    "/dashboard/leave-approvals",
    "/dashboard/uneb",
    "/dashboard/uneb-registration",
    "/dashboard/moes",
    "/dashboard/moes-reports",
    "/dashboard/canteen",
    "/dashboard/store",
    "/dashboard/discipline",
    "/dashboard/behavior",
    "/dashboard/warnings",
    "/dashboard/assets",
    "/dashboard/inventory",
  ],
};

/** Office logins per plan. Teachers, parents and pupils are never counted. */
export const OFFICE_LOGINS = { starter: 3, growth: 10 } as const;
export const SMS_PER_TERM = { starter: 100, growth: 500, enterprise: 2000 } as const;
export const UNCOUNTED_LOGIN_ROLES = ["teacher", "parent", "student", "super_admin"];

function payingPlan(school: PlanSchool | null | undefined): "starter" | "growth" | "enterprise" | null {
  if (!school || school.is_tester || school.billing_mode === "modular") return null;
  if (school.subscription_status === "trial") return null;
  // Old rows carry the ledger's names for the same three plans.
  const stored = school.subscription_plan ?? "";
  const plan = { basic: "starter", premium: "growth", max: "enterprise" }[stored] ?? stored;
  return plan === "starter" || plan === "growth" || plan === "enterprise" ? plan : null;
}

/** The plan this screen needs, or null when the school may open it. */
export function planNeededFor(school: PlanSchool | null | undefined, path: string): NeededPlan | null {
  const plan = payingPlan(school);
  if (!plan || plan === "enterprise") return null;
  const clean = path.split(/[?#]/)[0];
  const needs = (tier: NeededPlan) => SCREENS[tier].some((p) => clean === p || clean.startsWith(`${p}/`));
  if (needs("enterprise")) return "enterprise";
  return plan === "starter" && needs("growth") ? "growth" : null;
}

export interface DocumentsEntitlement {
  module_key: string;
  status: string;
  ends_at?: string | null;
}

/**
 * Whether the school has to buy the Documents pack: it pays for Starter, or buys
 * packs. Trials, testers, Lifetime, Growth and Enterprise have it already.
 */
export function needsDocumentsPack(school: PlanSchool | null | undefined): boolean {
  if (!school || school.is_tester || school.subscription_plan === "lifetime") return false;
  return school.billing_mode === "modular" || payingPlan(school) === "starter";
}

/** Letters and Exam Lab printing. */
export function canUseDocuments(
  school: PlanSchool | null | undefined,
  entitlements: DocumentsEntitlement[],
  now: Date = new Date(),
): boolean {
  if (!needsDocumentsPack(school)) return true;
  return entitlements.some(
    (e) =>
      e.module_key === "documents" &&
      (e.status === "active" || e.status === "trial") &&
      (!e.ends_at || new Date(e.ends_at) > now),
  );
}

export function officeLoginLimit(school: PlanSchool | null | undefined): number | null {
  const plan = payingPlan(school);
  return plan === "starter" || plan === "growth" ? OFFICE_LOGINS[plan] : null;
}

export function smsTermLimit(school: PlanSchool | null | undefined): number | null {
  const plan = payingPlan(school);
  return plan ? SMS_PER_TERM[plan] : null;
}

export function automaticRemindersAllowed(school: PlanSchool | null | undefined): boolean {
  return payingPlan(school) !== "starter";
}

/** The month names `sms_usage` uses, for the four-month term that holds `date`. */
export function termMonths(date: Date): string[] {
  const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const start = Math.floor(date.getMonth() / 4) * 4;
  return months.slice(start, start + 4);
}
