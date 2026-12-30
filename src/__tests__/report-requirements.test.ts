import { followingTerm, nextTermRequirements } from "@/lib/report-requirements";
import { suggestSubjectRemark } from "@/lib/report-remarks";

const item = {
  class_id: null,
  name: "Toilet paper",
  is_mandatory: true,
  is_monetary: false,
  amount: null,
  unit: "4 rolls",
  term: null,
  academic_year: null,
};

describe("requirements on the report card", () => {
  it("rolls term 3 into the next year", () => {
    expect(followingTerm(3, "2026")).toEqual({ term: 1, year: "2027" });
    expect(followingTerm(1, "2026")).toEqual({ term: 2, year: "2026" });
  });

  it("lists only what applies next term", () => {
    const items = [
      item,
      { ...item, name: "Exam fee", class_id: "p6", is_monetary: true, amount: 5000, is_mandatory: false, term: 3 },
      { ...item, name: "This term only", term: 2 },
      { ...item, name: "Other class", class_id: "p5" },
    ];
    expect(nextTermRequirements(items, "p6", 2, "2026")).toEqual([
      "Toilet paper (4 rolls)",
      "Exam fee (UGX 5,000), optional",
    ]);
  });

  it("drops class lists after term 3, when the pupil moves up", () => {
    expect(nextTermRequirements([item, { ...item, name: "P6 set", class_id: "p6" }], "p6", 3, "2026")).toEqual([
      "Toilet paper (4 rolls)",
    ]);
  });
});

describe("automatic subject remarks", () => {
  it("follows the mark and stays blank without one", () => {
    expect(suggestSubjectRemark(87)).toBe("Excellent work");
    expect(suggestSubjectRemark(30)).toBe("Needs close support");
    expect(suggestSubjectRemark(null)).toBe("");
  });
});
