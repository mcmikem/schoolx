import { planWeeks } from "@/lib/scheme-planner";

describe("scheme of work from the syllabus", () => {
  it("gives longer topics more weeks and keeps syllabus order", () => {
    const weeks = planWeeks([
      { topic: "A", periods: 36 },
      { topic: "B", periods: 12 },
    ]);
    expect(weeks).toHaveLength(12);
    expect(weeks.filter((w) => w.topic === "A")).toHaveLength(9);
    expect(weeks[0].topic).toBe("A");
    expect(weeks[11].topic).toBe("B");
  });

  it("shares weeks when there are more topics than weeks, dropping none", () => {
    const topics = Array.from({ length: 15 }, (_, i) => ({ topic: `T${i}` }));
    const all = planWeeks(topics)
      .map((w) => w.topic)
      .join("; ")
      .split("; ");
    expect(all).toEqual(topics.map((t) => t.topic));
  });

  it("returns nothing without topics", () => {
    expect(planWeeks([])).toEqual([]);
  });
});
