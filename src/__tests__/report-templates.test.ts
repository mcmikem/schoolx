import { parseReportTemplates, templateBasis } from "@/lib/report-templates";
import { bucketUgandaSubject } from "@/lib/uganda-report";

const rows = [
  { assessment_type: "bot", score: 40 },
  { assessment_type: "mid_term", score: 60 },
  { assessment_type: "eot", score: 90 },
  { assessment_type: "holiday_package", score: 20 },
];

const template = (marks: string[]) => parseReportTemplates([{ id: "t", name: "Test", marks }])[0];

describe("school report templates", () => {
  it("builds the final mark from only the assessments the report shows", () => {
    expect(bucketUgandaSubject(rows, templateBasis(template(["bot", "mid_term"]), null)).avg).toBe(50);
    expect(bucketUgandaSubject(rows, templateBasis(template(["holiday_package"]), null)).avg).toBe(20);
    expect(bucketUgandaSubject(rows, templateBasis(template(["bot", "eot"]), null)).avg).toBe(65);
  });

  it("applies the school's weights", () => {
    const basis = templateBasis(template(["bot", "eot"]), { types: ["eot"], weights: { bot: 20, eot: 80 } });
    expect(bucketUgandaSubject(rows, basis).avg).toBe(80);
  });

  it("ignores broken settings instead of stopping the print", () => {
    expect(parseReportTemplates("not json")).toEqual([]);
    expect(
      parseReportTemplates([null, { id: "x", name: "", marks: ["eot"] }, { id: "y", name: "No marks", marks: ["z"] }]),
    ).toEqual([]);
  });
});
