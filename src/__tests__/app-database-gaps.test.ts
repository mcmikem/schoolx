/**
 * Each case is a write or read the live database refused. The database side is
 * in supabase/migrations/20261231000004_close_app_database_gaps.sql.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
const migration = read("supabase/migrations/20261231000004_close_app_database_gaps.sql");

describe("app writes match what the database accepts", () => {
  it("marks a school reply with the side that sent it, not the job title", () => {
    const page = read("src/app/dashboard/parent-inbox/page.tsx");
    expect(page).toContain('sender_role: "school",');
    expect(page).not.toMatch(/sender_role:\s*user\.role/);
  });

  it("stores notice pictures in a bucket that exists, under the school's folder", () => {
    expect(read("src/app/dashboard/messages/page.tsx")).toContain("`${school.id}/notice-");
    expect(migration).toMatch(/values \('notices', 'notices', true/);
  });

  it("lets enrollments be read back", () => {
    expect(migration).toMatch(/on public\.student_enrollments\s+for select/);
  });

  it("has a column for who deleted a fee adjustment", () => {
    expect(migration).toContain("add column if not exists deleted_by");
  });

  it("stops counting a deleted fee adjustment on every screen that reads them", () => {
    for (const file of ["src/app/parent-portal/page.tsx", "src/app/parent-portal/fees/page.tsx"]) {
      expect(read(file)).toMatch(/\.from\("fee_adjustments"\)[\s\S]{0,200}?\.is\("deleted_at", null\)/);
    }
  });

  it("sends the required fields for setup steps and incoming SMS", () => {
    expect(read("src/components/onboarding/PostOnboardingSetup.tsx")).toContain("item_label:");
    expect(read("src/app/api/sms/incoming/route.ts")).toContain('automation_type: "incoming_reply"');
  });

  it("accepts the status a payment webhook is claimed with", () => {
    expect(read("src/lib/payments/idempotency.ts")).toContain('status: "processing"');
    expect(migration).toContain("'received', 'processing', 'processed', 'failed'");
  });
});
