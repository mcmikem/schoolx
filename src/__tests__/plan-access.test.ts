import {
  automaticRemindersAllowed,
  officeLoginLimit,
  planNeededFor,
  smsTermLimit,
  termMonths,
} from "@/lib/billing/plan-access";

const paying = (plan: string) => ({ subscription_plan: plan, subscription_status: "active" });

test("a paying Starter school gets fees and report cards, not the Growth or Enterprise screens", () => {
  const school = paying("starter");
  for (const path of [
    "/dashboard/fees",
    "/dashboard/report-cards",
    "/dashboard/attendance",
    "/dashboard/exam-timetable",
  ])
    expect(planNeededFor(school, path)).toBeNull();
  expect(planNeededFor(school, "/parent-portal/fees/")).toBe("growth");
  expect(planNeededFor(school, "/dashboard/timetable")).toBe("growth");
  expect(planNeededFor(school, "/dashboard/payroll/")).toBe("enterprise");
  expect(officeLoginLimit(school)).toBe(3);
  expect(smsTermLimit(school)).toBe(100);
  expect(automaticRemindersAllowed(school)).toBe(false);
});

test("Growth adds parents and money, Enterprise opens the rest", () => {
  expect(planNeededFor(paying("growth"), "/dashboard/budget")).toBeNull();
  expect(planNeededFor(paying("growth"), "/dashboard/dorm-attendance")).toBe("enterprise");
  expect(planNeededFor(paying("enterprise"), "/dashboard/payroll")).toBeNull();
  expect(smsTermLimit(paying("enterprise"))).toBe(2000);
});

test("trials, testers, lifetime and pack schools lose nothing", () => {
  for (const school of [
    { subscription_plan: "starter", subscription_status: "trial" },
    { ...paying("starter"), is_tester: true },
    { ...paying("starter"), billing_mode: "modular" },
    paying("lifetime"),
    null,
  ]) {
    expect(planNeededFor(school, "/dashboard/payroll")).toBeNull();
    expect(officeLoginLimit(school)).toBeNull();
    expect(smsTermLimit(school)).toBeNull();
  }
});

test("terms are four-month blocks", () => {
  expect(termMonths(new Date(2026, 4, 15))).toEqual(["may", "jun", "jul", "aug"]);
  expect(termMonths(new Date(2026, 11, 28))).toEqual(["sep", "oct", "nov", "dec"]);
});
