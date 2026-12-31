import { reconcileReplayedSlot, toServerWrite } from "@/lib/sync-payload";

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

describe("saved copies after a register mark syncs", () => {
  const keys = ["student_id", "date", "period"];
  const slot = { student_id: "p1", date: "2026-12-31", period: 1 };
  const saved = { ...slot, id: "server", status: "absent" };

  it("removes the older copies of that slot and keeps the server row", () => {
    const cached = [
      { ...slot, id: "old-download" },
      { ...slot, id: "made-offline", period: "1" },
      { ...slot, id: "server" },
      { ...slot, id: "next-lesson", period: 2 },
    ];
    expect(reconcileReplayedSlot(cached, [], saved, keys)).toEqual({
      remove: ["old-download", "made-offline"],
      store: true,
    });
  });

  it("does not overwrite a newer mark still waiting to sync", () => {
    const newer = { ...slot, id: "newer", status: "late" };
    expect(reconcileReplayedSlot([newer, { ...slot, id: "stale" }], [newer], saved, keys)).toEqual({
      remove: ["stale"],
      store: false,
    });
  });
});
