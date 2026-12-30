import { schoolImageFormat } from "@/lib/school-image";

describe("school image format", () => {
  it("never turns a transparent-capable image into a JPEG", () => {
    for (const type of ["image/png", "image/webp", "image/gif", ""]) {
      expect(schoolImageFormat(type).type).toBe("image/png");
    }
    expect(schoolImageFormat("image/jpeg").type).toBe("image/jpeg");
  });
});
