/** @jest-environment node */
import { canUseDocuments } from "@/lib/billing/plan-access";
import { buildQuote, confirmManualPayment, createPendingSubscriptionPayment } from "@/lib/billing/service";

type Row = Record<string, any>;

/** Just enough of the Supabase client for a quote, a ledger row and an entitlement. */
function fakeAdmin(tables: Record<string, Row[]>, fail = "") {
  const from = (table: string) => {
    const rows = (tables[table] ??= []);
    const filters: ((row: Row) => boolean)[] = [];
    let patch: Row | null = null;
    let added: Row | null = null;
    const run = () => {
      if (added) return [added];
      const hit = rows.filter((row) => filters.every((f) => f(row)));
      if (patch) hit.forEach((row) => Object.assign(row, patch));
      return hit;
    };
    const one = async () => ({ data: run()[0] ?? null, error: null });
    const query: any = {
      select: () => query,
      eq: (key: string, value: unknown) => (filters.push((row) => row[key] === value), query),
      neq: (key: string, value: unknown) => (filters.push((row) => row[key] !== value), query),
      update: (values: Row) => ((patch = values), query),
      insert: (values: Row) => ((added = { id: `${table}-${rows.length + 1}`, ...values }), rows.push(added), query),
      upsert: (values: Row | Row[]) => {
        if (fail) return Promise.resolve({ error: { message: fail } });
        for (const value of [values].flat()) query.insert(value);
        return query;
      },
      single: one,
      maybeSingle: one,
      then: (resolve: (value: unknown) => unknown) => {
        const data = run();
        return Promise.resolve(resolve({ data, count: data.length, error: null }));
      },
    };
    return query;
  };
  return { from } as any;
}

test("confirming a Starter school's manual payment turns Documents on and leaves the plan alone", async () => {
  const school = {
    id: "school-1",
    subscription_plan: "starter",
    subscription_status: "active",
    billing_mode: "full_suite",
    school_size_band: "medium",
    next_payment_date: "2027-03-01T00:00:00.000Z",
  };
  const tables: Record<string, Row[]> = { schools: [{ ...school }] };
  const admin = fakeAdmin(tables);
  expect(canUseDocuments(school, [])).toBe(false);

  const { quote, intent } = await buildQuote(admin, {
    schoolId: school.id,
    action: "module",
    moduleKeys: ["documents"],
  });
  expect(quote.totalDue).toBe(300000);

  const payment = await createPendingSubscriptionPayment(admin, {
    schoolId: school.id,
    provider: "cash",
    quote,
    intent,
  });
  await confirmManualPayment(admin, payment.id, "super-admin");

  expect(canUseDocuments(school, tables.school_module_entitlements as any)).toBe(true);
  expect(tables.schools[0]).toEqual(school);
});

test("a payment stays pending when the pack cannot be saved", async () => {
  const tables: Record<string, Row[]> = {
    subscription_payments: [
      {
        id: "pay-1",
        school_id: "school-1",
        transaction_id: "MOD-1",
        payment_status: "pending",
        provider: "cash",
        intent: { type: "module", moduleKeys: ["documents"], months: 12 },
      },
    ],
  };

  await expect(confirmManualPayment(fakeAdmin(tables, "disk full"), "pay-1", "super-admin")).rejects.toThrow(
    "disk full",
  );
  expect(tables.subscription_payments[0].payment_status).toBe("pending");
});
