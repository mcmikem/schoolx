import { getNcdcTopics, ncdcSubjects } from "@/lib/ncdc";

describe("official NCDC syllabus", () => {
  it("has all three terms for P.4 to P.7 core subjects", () => {
    for (const level of [4, 5, 6, 7]) {
      for (const subject of ["English", "Mathematics", "Science", "Social Studies"]) {
        for (const term of [1, 2, 3]) {
          expect(getNcdcTopics("primary", level, subject, term).length).toBeGreaterThan(0);
        }
      }
    }
  });

  it("matches P.6 Science as printed: twelve topics, four in each term", () => {
    expect([1, 2, 3].map((term) => getNcdcTopics("primary", 6, "Science", term).length)).toEqual([4, 4, 4]);
    expect(getNcdcTopics("primary", 6, "SST", 1)[0]).toMatchObject({
      topic: "The East African Community",
      periods: 50,
    });
  });

  it("covers the published S.1 to S.4 subjects", () => {
    for (const level of [1, 2, 3, 4]) {
      expect(ncdcSubjects("secondary", level)).toEqual(
        expect.arrayContaining([
          "English",
          "Biology",
          "Chemistry",
          "Mathematics",
          "Physics",
          "Christian Religious Education",
          "Agriculture",
          "Entrepreneurship",
        ]),
      );
    }
    expect(getNcdcTopics("secondary", 1, "CRE", 1)[0].topic).toBe("Worship");
  });

  it("adds up to the period totals printed in each syllabus", () => {
    const total = (level: number, subject: string) =>
      [1, 2, 3]
        .flatMap((term) => getNcdcTopics("secondary", level, subject, term))
        .reduce((sum, t) => sum + (t.periods || 0), 0);
    expect([1, 2, 3, 4].map((l) => total(l, "English"))).toEqual([216, 216, 178, 155]);
    expect([1, 2, 3, 4].map((l) => total(l, "Biology"))).toEqual([108, 108, 144, 134]);
    expect([1, 2, 3, 4].map((l) => total(l, "Chemistry"))).toEqual([108, 108, 144, 128]);
  });

  it("offers nothing where no official syllabus has been loaded", () => {
    expect(getNcdcTopics("primary", 1, "English", 1)).toEqual([]);
    expect(getNcdcTopics("secondary", 5, "Physics", 1)).toEqual([]);
    expect(getNcdcTopics("secondary", 1, "History", 1)).toEqual([]);
  });
});
