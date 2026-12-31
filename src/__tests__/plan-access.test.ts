import {
  automaticRemindersAllowed,
  canUseDocuments,
  needsDocumentsPack,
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

describe("Documents (letters and Exam Lab printing)", () => {
  const bought = [{ module_key: "documents", status: "active", ends_at: "2099-01-01" }];

  test("a paying Starter school and a pack school need the pack", () => {
    for (const school of [paying("starter"), { ...paying("starter"), billing_mode: "modular" }]) {
      expect(needsDocumentsPack(school)).toBe(true);
      expect(canUseDocuments(school, [])).toBe(false);
      expect(canUseDocuments(school, bought)).toBe(true);
      expect(canUseDocuments(school, [{ module_key: "documents", status: "trial", ends_at: null }])).toBe(true);
    }
  });

  test("trials, testers, lifetime, Growth and Enterprise have it already", () => {
    for (const school of [
      paying("growth"),
      paying("enterprise"),
      paying("lifetime"),
      { subscription_plan: "starter", subscription_status: "trial" },
      { ...paying("starter"), is_tester: true },
      null,
    ]) {
      expect(needsDocumentsPack(school)).toBe(false);
      expect(canUseDocuments(school, [])).toBe(true);
    }
  });

  test("an expired, pending or different pack does not count", () => {
    for (const entitlement of [
      { module_key: "documents", status: "active", ends_at: "2020-01-01" },
      { module_key: "documents", status: "pending", ends_at: "2099-01-01" },
      { module_key: "library", status: "active", ends_at: "2099-01-01" },
    ]) {
      expect(canUseDocuments(paying("starter"), [entitlement])).toBe(false);
    }
  });
});

it("keeps canteen, discipline and assets for Enterprise", () => {
  for (const path of ["/dashboard/canteen", "/dashboard/store/pos", "/dashboard/discipline", "/dashboard/assets"]) {
    expect(planNeededFor(paying("starter"), path)).toBe("enterprise");
    expect(planNeededFor(paying("enterprise"), path)).toBeNull();
  }
});

it("treats the old basic plan as Starter", () => {
  expect(canUseDocuments(paying("basic"), [])).toBe(false);
  expect(planNeededFor(paying("basic"), "/dashboard/budget")).toBe("growth");
});
