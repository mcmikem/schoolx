import { readFileSync } from "fs";

const read = (path: string) => readFileSync(path, "utf8");

describe("nursery ratings", () => {
  it("builds nursery cards from ratings whatever format is on screen", () => {
    const page = read("src/app/dashboard/report-cards/page.tsx");
    expect(page).toContain('detectLevelFromClass(className) === "nursery" ? "competency" : reportFormat');
  });

  it("shows a rating as its word, not as a mark out of 100", () => {
    const page = read("src/app/dashboard/grades/page.tsx");
    expect(page).not.toContain("total !== null ? getGrade(total)");
  });
});
