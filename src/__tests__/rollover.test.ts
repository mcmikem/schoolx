import { calculateStudentFeePosition, feeAppliesToStudent } from "../lib/operations";
import {
  buildRolloverChanges,
  carriedBalances,
  newSchoolYear,
  planRollover,
  repeatReasons,
  rolledOverRecently,
} from "../lib/rollover";

const classes = ["Baby Class", "Middle Class", "Top Class", "P.1", "P.2", "P.6", "P.7"].map((name) => ({
  id: name,
  name,
}));
const pupil = (id: string, class_id: string, status = "active") => ({ id, class_id, status });

describe("new school year", () => {
  const plan = planRollover(classes, [
    pupil("baby", "Baby Class"),
    pupil("top", "Top Class"),
    pupil("one", "P.1"),
    pupil("one-repeats", "P.1"),
    pupil("six", "P.6"),
    pupil("seven", "P.7"),
    pupil("gone", "P.1", "transferred"),
    pupil("two", "P.2"),
  ]);
  const changes = buildRolloverChanges(plan, new Set(["one-repeats"]));

  it("moves nursery and primary pupils up one class each", () => {
    expect(changes.moves).toEqual({
      "Middle Class": ["baby"],
      "P.1": ["top"],
      "P.2": ["one"],
      "P.7": ["six"],
    });
  });

  it("marks only the last class as leaving, and leaves repeaters alone", () => {
    expect(changes.leavers).toEqual(["seven"]);
  });

  it("keeps a class with nowhere to go and says why", () => {
    expect(plan.find((item) => item.from === "P.2")).toMatchObject({
      outcome: "stay",
      reason: "No class above; add it first",
    });
  });

  it("matches streams", () => {
    const streams = ["P.5 A", "P.5 B", "P.6 A", "P.6 B"].map((name) => ({ id: name, name }));
    const result = planRollover(streams, [pupil("a", "P.5 A"), pupil("b", "P.5 B")]);
    expect(result.map((item) => item.to)).toEqual(["P.6 A", "P.6 B"]);
  });

  it("names the year being started in January and in December", () => {
    expect(newSchoolYear(new Date(2027, 0, 2))).toBe("2027");
    expect(newSchoolYear(new Date(2026, 11, 20))).toBe("2027");
  });

  it("refuses a second rollover in the same half year", () => {
    const saved = { completed_at: "2027-01-02", to_year: "2027", status: "done" as const, moves: {}, leavers: [] };
    expect(rolledOverRecently(saved, new Date("2027-01-10"))).toBe(true);
    expect(rolledOverRecently(saved, new Date("2027-12-20"))).toBe(false);
  });
});

describe("fee balances across a class change", () => {
  const fees = [
    { class_id: "p1", amount: 300000, academic_year: "2026" },
    { class_id: "p2", amount: 350000, academic_year: "2026" },
    { class_id: "p2", amount: 400000, academic_year: "2027" },
    { class_id: null, amount: 50000, academic_year: "2026" },
  ];
  const owes = (pupil: { class_id: string; opening_balance: number }, years: string[]) =>
    calculateStudentFeePosition({
      feeTotal: fees
        .filter((fee) => years.includes(fee.academic_year))
        .filter((fee) => feeAppliesToStudent(fee as never, pupil as never))
        .reduce((sum, fee) => sum + fee.amount, 0),
      openingBalance: pupil.opening_balance,
      payments: [{ amount_paid: 250000 }],
    }).balance;

  it("keeps what was owed and then adds only the new year's fees", () => {
    const pupil = { id: "a", class_id: "p1", opening_balance: 20000 };
    const balances = carriedBalances([pupil], { p2: ["a"] }, fees, "2027");
    const moved = { ...pupil, class_id: "p2", opening_balance: balances.a };

    expect(owes(moved, ["2026"])).toBe(owes(pupil, ["2026"]));
    expect(owes(moved, ["2026", "2027"])).toBe(owes(pupil, ["2026"]) + 400000);
  });
});

describe("auto promotion rules", () => {
  const rules = { passMark: 50, minAttendance: 75, maxFailed: 2 };

  it("holds nobody back for records that were never entered", () => {
    expect(repeatReasons(undefined, rules)).toEqual([]);
    expect(repeatReasons({ subjects: [80], daysMarked: 0, daysPresent: 0 }, rules)).toEqual([]);
    // A register taken a few times all year is not a record of attendance.
    expect(repeatReasons({ subjects: [80], daysMarked: 3, daysPresent: 0 }, rules)).toEqual([]);
  });

  it("says why a pupil should repeat", () => {
    expect(repeatReasons({ subjects: [30, 35, 38, 90], daysMarked: 40, daysPresent: 20 }, rules)).toEqual([
      "average 48%",
      "3 subjects below 40",
      "attendance 50%",
    ]);
  });
});
