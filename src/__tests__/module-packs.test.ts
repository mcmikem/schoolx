import { readFileSync } from "node:fs";
import {
  MODULE_CATALOG,
  ALL_PACKS,
  MODULE_PACKS,
  expandToPacks,
  getRequiredModuleForPath,
  isModuleInCoreBySize,
  isModuleInFeatureStage,
} from "@/lib/modules/catalog";

describe("module packs", () => {
  it("puts every area in exactly one place: the free basics or one pack", () => {
    for (const { module_key: key } of MODULE_CATALOG) {
      const packs = ALL_PACKS.filter((pack) => pack.modules.includes(key));
      for (const size of ["small", "medium", "large"] as const) {
        expect([key, size, packs.length + Number(isModuleInCoreBySize(size, key))]).toEqual([key, size, 1]);
      }
    }
  });

  it("puts letters behind the Documents pack, in every stage", () => {
    expect(getRequiredModuleForPath("/dashboard/letters")).toBe("documents");
    expect(expandToPacks(["documents"])).toEqual(["documents"]);
    for (const stage of ["core", "academic", "finance", "full"] as const) {
      expect(isModuleInFeatureStage(stage, "documents")).toBe(true);
    }
  });

  it("has a migration row for Documents at the same prices", () => {
    const sql = readFileSync("supabase/migrations/20261231000002_documents_module.sql", "utf8");
    const pack = ALL_PACKS.find((p) => p.key === "documents")!;
    const { small, medium, large } = pack.annual_price;
    expect(sql).toContain(`${small}, ${medium}, ${large}`);
  });

  it("keeps Documents off the sign-up list for now", () => {
    expect(MODULE_PACKS.map((pack) => pack.key)).not.toContain("documents");
  });

  it("sells a pack whole", () => {
    expect(expandToPacks(["fees"])).toEqual(["finance", "parent_portal"]);
    expect(expandToPacks(["marks", "reports"])).toEqual(["marks", "exams", "reports", "analytics"]);
  });
});
