/**
 * @jest-environment node
 */
import fs from "fs";
import path from "path";

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), "utf8");

describe("promo codes are read by the server only", () => {
  it("drops the rule that let any login list them", () => {
    expect(read("supabase/migrations/20261231000009_promo_codes_server_only.sql")).toContain(
      'drop policy if exists "Active promo codes readable"',
    );
    expect(read("supabase/schema.sql")).not.toContain('CREATE POLICY "Active promo codes readable"');
  });
});
