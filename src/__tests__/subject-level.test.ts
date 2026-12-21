import { subjectsForClass } from "@/lib/subject-level";

const subjects = [
  { id: "p", name: "Mathematics", level: "primary" },
  { id: "s", name: "Mathematics", level: "secondary" },
];

describe("subjectsForClass", () => {
  it("offers a class only its own level", () => {
    expect(subjectsForClass(subjects, "S.1").map((s) => s.id)).toEqual(["s"]);
    expect(subjectsForClass(subjects, "P.6").map((s) => s.id)).toEqual(["p"]);
  });

  it("keeps everything for unknown classes or a single-level list", () => {
    expect(subjectsForClass(subjects, "Top Class")).toHaveLength(2);
    expect(subjectsForClass(subjects.slice(0, 1), "S.1")).toHaveLength(1);
  });
});
