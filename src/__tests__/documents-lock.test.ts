/** @jest-environment node */
import { NextRequest } from "next/server";

let school: Record<string, unknown>;
let entitlement: Record<string, unknown> | null;

jest.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "auth-1" } }, error: null }) },
    from: (table: string) => {
      const data = {
        users: { is_active: true, role: "headmaster", school_id: "school-1" },
        schools: school,
        school_module_entitlements: entitlement,
      }[table];
      const query: any = {
        select: () => query,
        eq: () => query,
        in: () => query,
        single: async () => ({ data, error: null }),
        maybeSingle: async () => ({ data, error: null }),
      };
      return query;
    },
  }),
}));

const env = process.env as Record<string, string | undefined>;
const saved = { ...env };
beforeAll(() => {
  env.NODE_ENV = "production";
  env.NEXT_PUBLIC_SUPABASE_URL = "https://abcdefgh.supabase.co";
  env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_publishable_placeholder_for_tests";
});
afterAll(() => {
  process.env = saved as NodeJS.ProcessEnv;
});

async function openLetters(plan: string, bought = false) {
  school = {
    billing_mode: "full_suite",
    feature_stage: "core",
    subscription_plan: plan,
    subscription_status: "active",
  };
  entitlement = bought ? { status: "active", ends_at: "2099-01-01" } : null;
  const { proxy } = await import("@/proxy");
  const response = await proxy(
    new NextRequest("https://skoolmate.test/dashboard/letters/", {
      headers: { cookie: "sb-abcdefgh-auth-token=x" },
    }),
  );
  return response.headers.get("location");
}

it("turns a Starter school without the pack away from Letters", async () => {
  expect(await openLetters("starter")).toContain("/dashboard/no-access?reason=feature&module=documents");
});

it("opens Letters for Starter with the pack, and for Growth", async () => {
  expect(await openLetters("starter", true)).toBeNull();
  expect(await openLetters("growth")).toBeNull();
});
