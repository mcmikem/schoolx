import { toServerWrite } from "@/lib/sync-payload";

describe("queued offline records sent to the server", () => {
  it("drops the joined class and house cached with a pupil", () => {
    const { row, onConflict } = toServerWrite("students", {
      id: "s1",
      status: "completed",
      updated_at: "2026-12-31T00:00:00Z",
      classes: { name: "P7" },
      houses: { name: "Nile" },
    });
    expect(row).toEqual({ id: "s1", status: "completed" });
    expect(onConflict).toBeNull();
  });

  it("drops the school and joined subject from a timetable lesson", () => {
    const { row } = toServerWrite("teacher_timetable", {
      id: "t1",
      teacher_id: "u1",
      school_id: "x",
      subjects: { name: "Maths" },
    });
    expect(row).toEqual({ id: "t1", teacher_id: "u1" });
  });

  it.each([
    ["dorm_attendance", "student_id,dorm_id,date,check_type"],
    ["period_attendance", "student_id,date,period"],
  ])("replaces an earlier %s mark for the same pupil and slot", (table, key) => {
    const { row, onConflict } = toServerWrite(table, { id: "local-1", student_id: "p1", status: "absent" });
    expect(onConflict).toBe(key);
    expect(row).toEqual({ student_id: "p1", status: "absent" });
  });

  it("keeps other records as they are, including JSON columns", () => {
    const data = { id: "c1", subjects: [{ name: "Maths" }], school_id: "x" };
    expect(toServerWrite("report_cards", data).row).toEqual(data);
  });
});
