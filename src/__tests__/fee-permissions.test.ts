/**
 * @jest-environment node
 */
import fs from "fs";
import path from "path";

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), "utf8");

describe("who may change fee adjustments and enrollments", () => {
  const migration = read("supabase/migrations/20261231000006_fee_adjustments_role_rules.sql");

  it("limits fee adjustment writes to fee managers", () => {
    expect(migration).toMatch(/fee_adjustments_write[\s\S]*?using \(public\.can_manage_fees\(school_id\)\)/);
  });

  it("does not let schema.sql re-open the tables to the whole school", () => {
    expect(read("supabase/schema.sql")).not.toMatch(/School users (fee_adjustments|student_enrollments) all/);
  });

  it("checks the role for money rows in the offline sync route", () => {
    expect(read("src/app/api/sync/route.ts")).toMatch(/SYNC_FEE_TABLES\.has\(item\.table\) && !SYNC_FEE_ROLES/);
  });
});
