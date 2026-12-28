import { MODULE_CATALOG, MODULE_PACKS, expandToPacks, isModuleInCoreBySize } from "@/lib/modules/catalog";

describe("module packs", () => {
  it("puts every area in exactly one place: the free basics or one pack", () => {
    for (const { module_key: key } of MODULE_CATALOG) {
      const packs = MODULE_PACKS.filter((pack) => pack.modules.includes(key));
      for (const size of ["small", "medium", "large"] as const) {
        expect([key, size, packs.length + Number(isModuleInCoreBySize(size, key))]).toEqual([key, size, 1]);
      }
    }
  });

  it("sells a pack whole", () => {
    expect(expandToPacks(["fees"])).toEqual(["finance", "parent_portal"]);
    expect(expandToPacks(["marks", "reports"])).toEqual(["marks", "exams", "reports", "analytics"]);
  });
});
