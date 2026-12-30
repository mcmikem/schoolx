import {
  buildSecondarySummaryMarkup,
  isLowerSecondaryClass,
  scoreSubject,
  summaryAverage,
  summaryBand,
  type SummarySubjectInput,
} from "@/lib/secondary-summary-report";

const subject = (
  name: string,
  a1: number | null,
  a2: number | null,
  examPercent: number | null,
): SummarySubjectInput => ({
  name,
  a1,
  a2,
  examPercent,
});

describe("lower secondary summary report", () => {
  it.each([
    [1, 1.2, 35, 7, 28, 35, "D"],
    [3, null, 20, 20, 16, 36, "D"],
    [2.5, null, 50, 17, 40, 57, "C"],
    [1.4, null, null, 9, null, null, null],
    [null, null, 52.5, null, 42, 42, "C"],
  ])("scores activities %s/%s and exam %s%%", (a1, a2, examPercent, formative, exam, total, grade) => {
    const scored = scoreSubject(subject("x", a1, a2, examPercent));
    expect(scored).toEqual({ formative, exam, total });
    if (grade) expect(summaryBand(scored.total as number).grade).toBe(grade);
  });

  it("applies to S1 to S4 only", () => {
    expect(["S1", "S.4 East", "Senior 2"].every(isLowerSecondaryClass)).toBe(true);
    expect(["S5", "S6 Arts", "P.1", "S10", ""].some(isLowerSecondaryClass)).toBe(false);
  });

  it("leaves out untaken subjects and escapes names", () => {
    const html = buildSecondarySummaryMarkup({
      school: { name: "Test School", phone: "", email: "", logoUrl: "" },
      term: 3,
      year: "2026",
      student: { name: "<b>Pupil</b>", admissionNo: "1", className: "S1 East", photoUrl: "", status: "", result: "" },
      subjects: [subject("English", 3, 3, 100), subject("Latin", null, null, null)],
      classTeacher: { name: "A", comment: "", signatureUrl: "" },
      headTeacher: { name: "B", comment: "", signatureUrl: "" },
      termEnds: null,
      nextTermBegins: null,
      qrSvg: "",
    });
    expect(html).toContain("English");
    expect(html).not.toContain("Latin");
    expect(html).not.toContain("<b>Pupil</b>");
    expect(html).toContain('<td class="n">100</td><td class="n">A</td>');
  });

  it("lists a subject with no exam as pending and keeps it out of the average", () => {
    const subjects = [subject("English", 3, 3, 100), subject("Physics", 1.4, null, null)];
    expect(summaryAverage(subjects)).toBe(100);
    const html = buildSecondarySummaryMarkup({
      school: { name: "Test School", phone: "", email: "", logoUrl: "" },
      term: 3,
      year: "2026",
      student: { name: "Pupil", admissionNo: "1", className: "S1", photoUrl: "", status: "", result: "" },
      subjects,
      classTeacher: { name: "A", comment: "", signatureUrl: "" },
      headTeacher: { name: "B", comment: "", signatureUrl: "" },
      termEnds: null,
      nextTermBegins: null,
      qrSvg: "",
    });
    expect(html).toContain("Physics");
    expect(html).toContain("Exam mark pending");
    expect(html).not.toContain("Elementary");
  });
});

describe("project work on the S1–S4 card", () => {
  const input = {
    school: { name: "Test School", phone: "", email: "", logoUrl: "" },
    term: 1,
    year: "2027",
    student: { name: "P", admissionNo: "1", className: "S3", photoUrl: "", status: "", result: "" },
    classTeacher: { name: "A", comment: "", signatureUrl: "" },
    headTeacher: { name: "B", comment: "", signatureUrl: "" },
    termEnds: null,
    nextTermBegins: null,
    qrSvg: "",
  };

  it("adds a column only when a project score exists, without changing the total", () => {
    const without = buildSecondarySummaryMarkup({ ...input, subjects: [subject("English", 3, 3, 100)] });
    const withProject = buildSecondarySummaryMarkup({
      ...input,
      subjects: [{ ...subject("English", 3, 3, 100), project: 73 }],
    });
    expect(without).not.toContain("PROJECT");
    expect(withProject).toContain("PROJECT<br>(%)");
    expect(withProject).toContain('<td class="n">73</td>');
    expect(withProject).toContain('<td class="n">100</td>');
  });
});
