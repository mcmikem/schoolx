import { alevelPoints, collapsePaperRows, isUpperSecondaryClass } from "@/lib/alevel-report";
import { bucketUgandaSubject } from "@/lib/uganda-report";

const mark = (assessment_type: string, score: number) => ({ assessment_type, score, max_score: 100 });

// Figures follow a real S5 report: holiday package and mock count equally.
describe("S5 and S6 progressive report", () => {
  it.each([
    ["one mark each", [mark("holiday_package", 70), mark("mid_term", 43)], 57, "D"],
    ["two mock papers", [mark("holiday_package", 80), mark("mock_p1", 11), mark("mock_p2", 5)], 44, "E"],
    ["two papers each", [mark("hpg_p1", 35), mark("hpg_p2", 40), mark("mock_p1", 73), mark("mock_p2", 55)], 51, "D"],
  ])("works out the final mark from %s", (_label, rows, final, grade) => {
    const result = bucketUgandaSubject(collapsePaperRows(rows).rows, null, { progressive: true });
    expect([result.avg, result.grade]).toEqual([final, grade]);
  });

  it("keeps the paper lines in paper order", () => {
    expect(collapsePaperRows([mark("mock_p2", 50), mark("mock_p1", 35)]).papers.mid_term).toBe("P1-35\nP2-50");
  });

  it("uses the A to E scale when only an exam mark exists", () => {
    expect(bucketUgandaSubject([mark("eot", 66)], null, { progressive: true }).grade).toBe("C");
  });

  it("counts a subsidiary as one point", () => {
    const subjects = [
      { name: "General Paper", grade: "D" },
      { name: "Art and Design", grade: "D" },
      { name: "Entrepreneurship", grade: "D" },
      { name: "Mathematics", grade: "E" },
      { name: "Subsidiary ICT", grade: "C" },
    ];
    expect(alevelPoints(subjects)).toBe(7);
  });

  it("applies to S5 and S6 only", () => {
    expect(["S.5 Sciences", "Senior 6", "S.4", "P.5"].map(isUpperSecondaryClass)).toEqual([true, true, false, false]);
  });
});
