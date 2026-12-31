import { assertSaved, topicPercentage } from "@/lib/syllabus-progress";

describe("syllabus progress", () => {
  it("does not report a failed, timed out or blocked save as saved", () => {
    expect(() => assertSaved({ error: new Error("denied"), status: 403 })).toThrow("denied");
    expect(() => assertSaved({ error: null, data: null, status: 408 })).toThrow(/timed out/);
    expect(() => assertSaved({ error: null, data: [], status: 200 }, { expectRows: true })).toThrow(/permission/);
    expect(() => assertSaved({ error: null, data: [{ id: "1" }], status: 200 }, { expectRows: true })).not.toThrow();
    expect(() => assertSaved({ error: null, data: null, status: 201 })).not.toThrow();
  });

  it("counts completed topics when there is no weekly timeline", () => {
    expect(topicPercentage("completed", 0, 0)).toBe(100);
    expect(topicPercentage("in_progress", 0, 0)).toBe(0);
    expect(topicPercentage("not_started", 1, 4)).toBe(25);
  });
});
