import { subjectsForClass, taughtSubjects } from "@/lib/subject-level";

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

describe("nursery and primary subjects", () => {
  const school = ["Health Habits", "Reading and Writing", "Literacy I(a)", "English", "Science"].map((name) => ({
    id: name,
    name,
    level: "primary",
  }));
  const names = (className: string) => subjectsForClass(school, className).map((s) => s.name);

  it("gives nursery classes only the learning areas", () => {
    expect(names("Baby Class")).toEqual(["Health Habits", "Reading and Writing"]);
  });

  it("keeps nursery areas off primary cards and Literacy off P.4 upwards", () => {
    expect(names("P.2")).toEqual(["Literacy I(a)", "English", "Science"]);
    expect(names("P.4")).toEqual(["English", "Science"]);
  });

  it("lists what is taught, ignoring an allocation that does not fit the class", () => {
    expect(taughtSubjects(school, "P.5", ["Science"]).map((s) => s.name)).toEqual(["Science"]);
    expect(taughtSubjects(school, "Top Class", ["English"]).map((s) => s.name)).toEqual([
      "Health Habits",
      "Reading and Writing",
    ]);
  });
});
