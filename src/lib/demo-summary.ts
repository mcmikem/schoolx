/**
 * Headline figures for the demo school, counted from the same demo records the
 * Students and Fees pages list, so the dashboard can never disagree with them.
 */
import { DEMO_CLASSES, DEMO_FEE_PAYMENTS, DEMO_FEE_STRUCTURE, DEMO_STAFF, DEMO_STUDENTS } from "@/lib/demo-data";
import { confirmedFeePayments } from "@/lib/fee-payment-status";
import { calculateStudentFeePosition, feeAppliesToStudent } from "@/lib/operations";

const payments = confirmedFeePayments(DEMO_FEE_PAYMENTS);

const positions = DEMO_STUDENTS.map((student) =>
  calculateStudentFeePosition({
    feeTotal: DEMO_FEE_STRUCTURE.filter(
      (fee) =>
        (!fee.class_id || fee.class_id === student.class_id) &&
        feeAppliesToStudent({ ...fee, class_id: fee.class_id ?? undefined }, student),
    ).reduce((sum, fee) => sum + Number(fee.amount || 0), 0),
    payments: payments.filter((p) => p.student_id === student.id),
    adjustments: [],
    openingBalance: Number(student.opening_balance || 0),
  }),
);

const feesExpected = positions.reduce((sum, p) => sum + p.totalExpected, 0);
const feesCollected = positions.reduce((sum, p) => sum + p.totalPaid, 0);

export const DEMO_SUMMARY = {
  students: DEMO_STUDENTS.length,
  boys: DEMO_STUDENTS.filter((s) => s.gender === "M").length,
  girls: DEMO_STUDENTS.filter((s) => s.gender === "F").length,
  activeStudents: DEMO_STUDENTS.filter((s) => s.status === "active").length,
  classes: DEMO_CLASSES.length,
  teachers: DEMO_STAFF.filter((s) => s.role === "teacher").length,
  feesExpected,
  feesCollected,
  feesBalance: positions.reduce((sum, p) => sum + Math.max(p.balance, 0), 0),
  collectionRate: feesExpected > 0 ? Math.round((feesCollected / feesExpected) * 100) : 0,
  owingInFull: positions.filter((p) => p.balance > 0 && p.totalPaid === 0).length,
};

/** Every demo pupil who still owes money, largest balance first. */
export const DEMO_DEBTORS = DEMO_STUDENTS.map((student, i) => ({
  student_id: student.id,
  first_name: student.first_name,
  last_name: student.last_name,
  parent_name: student.parent_name,
  parent_phone: student.parent_phone,
  class_name: DEMO_CLASSES.find((c) => c.id === student.class_id)?.name ?? null,
  balance: positions[i].balance,
}))
  .filter((debtor) => debtor.balance > 0)
  .sort((a, b) => b.balance - a.balance);
