"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { DEMO_SUMMARY } from "@/lib/demo-summary";
import { isDemoSchool } from "@/lib/demo-utils";
import { getLocalDateString, timeoutFallback, withTimeout } from "@/lib/hooks/utils";
import { logger } from "@/lib/logger";
import { offlineDB } from "@/lib/offline";
import { supabase } from "@/lib/supabase";

// Stale-while-revalidate dashboard data backed by React Query + the canonical
// OfflineDB cache:
// 1. On mount, immediately show cached data (if available) — no loading spinner
// 2. Always fetch fresh data in the background
// 3. Loading spinner only appears when there is NO cached data at all
// 4. isStale=true indicates the displayed data is stale while revalidating

interface ClassAttendance {
  present: number;
  total: number;
}

interface DashboardExtraData {
  classAttendance: Record<string, ClassAttendance>;
  atRiskStudents: any[];
  smsStats: { sentToday: number; deliveryRate: number; remaining: number; total: number };
  pendingExpenses: number;
  pendingLeave: number;
  feesToday: number;
  feesThisWeek: number;
  feesThisTerm: number;
  staffOnDuty: number;
  overdueFeeCount: number;
  lowAttendanceClasses: number;
  hasAttendanceData: boolean;
  dropoutRiskCount: number;
  loading: boolean;
  isStale: boolean;
  timedOut: boolean;
}

interface DashboardPayload {
  classAttendance: Record<string, ClassAttendance>;
  atRiskStudents: any[];
  smsStats: { sentToday: number; deliveryRate: number; remaining: number; total: number };
  pendingExpenses: number;
  pendingLeave: number;
  feesToday: number;
  feesThisWeek: number;
  feesThisTerm: number;
  staffOnDuty: number;
  overdueFeeCount: number;
  lowAttendanceClasses: number;
  hasAttendanceData: boolean;
  dropoutRiskCount: number;
}

/** Shape returned by the dashboard_extra() SQL function (migration
 *  202611010017). It aggregates the eight queries this hook used to fire, so
 *  the browser only ever receives the numbers it was deriving from raw rows. */
interface RpcExtra {
  class_attendance: Record<string, { present: number; total: number }>;
  low_attendance_classes: number;
  at_risk_students: any[];
  sms_sent_today: number;
  sms_delivered_today: number;
  fees_today: number;
  fees_week: number;
  fees_term: number;
  staff_on_duty: number;
  pending_expenses: number;
  pending_leave: number;
  dropout_risk_count: number;
  overdue_count: number;
}

const DEMO_PAYLOAD: DashboardPayload = {
  classAttendance: {},
  atRiskStudents: [
    { id: "demo-1", first_name: "John", last_name: "Okello", classes: { name: "Primary 4" } },
    { id: "demo-2", first_name: "Sarah", last_name: "Nabukeera", classes: { name: "Primary 5" } },
  ],
  smsStats: { sentToday: 12, deliveryRate: 92, remaining: 0, total: 0 },
  pendingExpenses: 2,
  pendingLeave: 1,
  feesToday: 0,
  feesThisWeek: 0,
  feesThisTerm: DEMO_SUMMARY.feesCollected,
  staffOnDuty: 18,
  overdueFeeCount: DEMO_SUMMARY.owingInFull,
  lowAttendanceClasses: 0,
  hasAttendanceData: false,
  dropoutRiskCount: 3,
};

const EMPTY_PAYLOAD: DashboardPayload = {
  classAttendance: {},
  atRiskStudents: [],
  smsStats: { sentToday: 0, deliveryRate: 0, remaining: 0, total: 0 },
  pendingExpenses: 0,
  pendingLeave: 0,
  feesToday: 0,
  feesThisWeek: 0,
  feesThisTerm: 0,
  staffOnDuty: 0,
  overdueFeeCount: 0,
  lowAttendanceClasses: 0,
  hasAttendanceData: false,
  dropoutRiskCount: 0,
};

// Raised when the core dashboard queries time out AND no cached payload is
// available to fall back on. The dashboard must NOT render a plausible-looking
// zero-stat payload when the data genuinely could not be fetched — that is what
// made live schools with hundreds of students appear empty.
class DashboardTimeoutsError extends Error {
  name = "DashboardTimeoutsError";
}

function computePayloadLegacy(
  schoolId: string,
  students: any[] | null,
  feeStructure: any[],
  currentTerm: string | number | undefined,
  academicYear: string | undefined,
  fallback?: DashboardPayload | null,
): Promise<DashboardPayload> {
  return (async () => {
    // The roster arrives from useAllStudents, which reports `null` when it
    // could not be read at all. That is UNKNOWN, not "this school has no
    // students" -- and every roster-wide figure below (students at risk,
    // dropout risk, overdue count) would otherwise render as a confident zero.
    if (!students) throw new DashboardTimeoutsError();

    const now = new Date();
    // Every boundary below is local. toISOString() renders in UTC, which in
    // Uganda (UTC+3) puts anything created between 00:00 and 03:00 on the
    // previous day — so the week window opened a day late, the 14-day dropout
    // window started a day early, and a payment logged just after midnight
    // never counted as this week's. The comment on `today` above already said
    // this; the other three were never converted.
    const today = getLocalDateString(now);
    const dayOfWeek = now.getDay();
    const monday = new Date(now);
    monday.setDate(now.getDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1));
    const weekStart = getLocalDateString(monday);

    const termLookbackDate = new Date(now);
    termLookbackDate.setDate(now.getDate() - 180);
    const termStart = getLocalDateString(termLookbackDate);

    const fourteenDaysAgo = new Date(now);
    fourteenDaysAgo.setDate(now.getDate() - 14);
    const dropoutStartDate = getLocalDateString(fourteenDaysAgo);
    const effectiveAcademicYear = academicYear || new Date().getFullYear().toString();

    const [attendanceRes, gradesRes, messagesRes, paymentsRes, staffAttRes, dropoutAttRes, feeStructureRes] =
      await Promise.all([
        withTimeout(
          supabase
            .from("attendance")
            .select("student_id, class_id, status, students!inner(school_id)")
            .eq("students.school_id", schoolId)
            .eq("date", today),
          15000,
          timeoutFallback(),
        ),
        withTimeout(
          supabase
            .from("grades")
            .select("student_id, score, term, academic_year, students!inner(school_id)")
            .eq("students.school_id", schoolId)
            .eq("term", currentTerm || 1)
            .eq("academic_year", effectiveAcademicYear),
          15000,
          timeoutFallback(),
        ),
        withTimeout(
          supabase.from("messages").select("status, created_at").eq("school_id", schoolId).gte("created_at", today),
          15000,
          timeoutFallback(),
        ),
        withTimeout(
          supabase
            .from("fee_payments")
            .select("student_id, amount_paid, payment_date, students!inner(school_id)")
            .eq("students.school_id", schoolId)
            .gte("payment_date", termStart),
          15000,
          timeoutFallback(),
        ),
        withTimeout(
          supabase
            .from("staff_attendance")
            // staff_id and recorded_by both point at users, so PostgREST
            // refused the embed with PGRST201. Name the constraint.
            .select("status, staff_id, users!staff_attendance_staff_id_fkey!inner(school_id)")
            .eq("users.school_id", schoolId)
            .eq("date", today)
            .in("status", ["present", "late"]),
          15000,
          timeoutFallback(),
        ),
        withTimeout(
          supabase
            .from("attendance")
            .select("student_id, status, date, students!inner(school_id)")
            .eq("students.school_id", schoolId)
            .gte("date", dropoutStartDate)
            .lte("date", today)
            .order("date", { ascending: false }),
          15000,
          timeoutFallback(),
        ),
        feeStructure.length > 0
          ? Promise.resolve({ data: feeStructure, error: null, status: 200 })
          : withTimeout(
              supabase
                .from("fee_structure")
                .select("class_id, amount")
                .eq("school_id", schoolId)
                .is("deleted_at", null),
              15000,
              timeoutFallback(),
            ),
      ]);

    // If ANY core query timed out (status 408 from timeoutFallback()), the
    // payload below would be full of plausible-looking zeros. Prefer the last
    // known-good cached payload; if there is none, raise so the caller can
    // surface a retry state instead of claiming the school has no data.
    const mainTimedOut = [
      attendanceRes,
      gradesRes,
      messagesRes,
      paymentsRes,
      staffAttRes,
      dropoutAttRes,
      feeStructureRes,
    ].some((r) => r.status === 408);
    if (mainTimedOut) {
      if (fallback) return { ...fallback };
      throw new DashboardTimeoutsError();
    }

    const [expensesRes, leaveRes] = await Promise.all([
      withTimeout(
        supabase
          .from("expenses")
          .select("*", { count: "exact", head: true })
          .eq("school_id", schoolId)
          .eq("status", "pending"),
        15000,
        timeoutFallback(),
      ).then((r) => {
        if (r.error) {
          logger.warn("expenses query skipped:", r.error.message);
          return { count: 0, error: null };
        }
        return r;
      }),
      withTimeout(
        supabase
          .from("leave_requests")
          .select("*", { count: "exact", head: true })
          .eq("school_id", schoolId)
          .eq("status", "pending"),
        15000,
        timeoutFallback(),
      ).then((r) => {
        if (r.error) {
          logger.warn("leave_requests query skipped:", r.error.message);
          return { count: 0, error: null };
        }
        return r;
      }),
    ]);

    // Attendance by class
    const attendanceByClass: Record<string, ClassAttendance> = {};
    const hasAttendanceMarkedToday = (attendanceRes.data?.length || 0) > 0;
    const studentClassMap: Record<string, string> = {};
    // Built once: at-risk used to run students.find() per candidate, which is
    // fine on a 100-row page and quadratic once the roster is the whole school.
    const studentById = new Map<string, (typeof students)[number]>();
    students.forEach((s) => {
      studentClassMap[s.id] = s.class_id;
      studentById.set(s.id, s);
    });

    if (hasAttendanceMarkedToday) {
      attendanceRes.data?.forEach((a) => {
        // Prefer the class_id stamped on the attendance row itself; fall back
        // to the roster for legacy rows without it.
        const classId = a.class_id || studentClassMap[a.student_id];
        if (!classId) return;
        if (!attendanceByClass[classId]) {
          attendanceByClass[classId] = { present: 0, total: 0 };
        }
        attendanceByClass[classId].total++;
        if (a.status === "present") attendanceByClass[classId].present++;
      });
    }

    let lowAtt = 0;
    if (hasAttendanceMarkedToday) {
      Object.values(attendanceByClass).forEach((c) => {
        if (c.total > 0 && c.present / c.total < 0.7) lowAtt++;
      });
    }

    // At-risk students
    const studentScores: Record<string, number[]> = {};
    gradesRes.data?.forEach((g) => {
      if (!studentScores[g.student_id]) studentScores[g.student_id] = [];
      studentScores[g.student_id].push(Number(g.score));
    });

    const atRisk = Object.entries(studentScores)
      .filter(([_, scores]) => scores.filter((s) => s < 50).length >= 2)
      .map(([studentId]) => studentById.get(studentId))
      .filter(Boolean)
      .slice(0, 5);

    // Dropout risk
    let computedDropoutCount = 0;
    try {
      const dropoutAttData = dropoutAttRes?.data || [];
      const studentAbsenceMap: Record<string, { allAbsent: boolean; count: number }> = {};
      const activeStudentIds = new Set(students.filter((s) => s.status === "active").map((s) => s.id));

      dropoutAttData.forEach((r: any) => {
        if (!activeStudentIds.has(r.student_id)) return;
        if (!studentAbsenceMap[r.student_id]) {
          studentAbsenceMap[r.student_id] = {
            allAbsent: r.status === "absent",
            count: r.status === "absent" ? 1 : 0,
          };
        } else if (studentAbsenceMap[r.student_id].allAbsent && r.status === "absent") {
          studentAbsenceMap[r.student_id].count++;
        } else {
          studentAbsenceMap[r.student_id].allAbsent = false;
        }
      });

      computedDropoutCount = Object.values(studentAbsenceMap).filter((v) => v.allAbsent && v.count >= 14).length;
    } catch (err) {
      logger.error("Dropout risk calculation error:", err);
    }

    // SMS stats
    const sentToday = messagesRes.data?.length || 0;
    const delivered = messagesRes.data?.filter((m: any) => m.status === "delivered").length || 0;
    const rate = sentToday > 0 ? Math.round((delivered / sentToday) * 100) : 0;

    // Fees by period
    const allPayments = paymentsRes.data;
    let todayTotal = 0;
    let weekTotal = 0;
    let termTotal = 0;

    allPayments?.forEach((p: any) => {
      const pDate = p.payment_date || "";
      const amt = Number(p.amount_paid) || 0;
      termTotal += amt;
      if (pDate >= weekStart) weekTotal += amt;
      if (pDate >= today) todayTotal += amt;
    });

    let overdueCount = 0;
    const feeRows = feeStructure.length > 0 ? feeStructure : feeStructureRes.data || [];
    if (feeRows.length > 0) {
      const paidByStudent: Record<string, number> = {};
      allPayments?.forEach((p: any) => {
        const sid = p.student_id || "";
        if (sid) paidByStudent[sid] = (paidByStudent[sid] || 0) + Number(p.amount_paid);
      });

      overdueCount = students.filter((student) => {
        const expectedForStudent = feeRows
          .filter((fee) => !fee.class_id || fee.class_id === student.class_id)
          .reduce((sum, fee) => sum + Number(fee.amount || 0), 0);

        if (expectedForStudent <= 0) {
          return false;
        }

        return (paidByStudent[student.id] || 0) < expectedForStudent * 0.5;
      }).length;
    }

    return {
      classAttendance: hasAttendanceMarkedToday ? attendanceByClass : {},
      atRiskStudents: atRisk,
      smsStats: { sentToday, deliveryRate: rate, remaining: 0, total: 0 },
      pendingExpenses: expensesRes.count || 0,
      pendingLeave: leaveRes.count || 0,
      feesToday: todayTotal,
      feesThisWeek: weekTotal,
      feesThisTerm: termTotal,
      staffOnDuty: staffAttRes.data?.length || 0,
      overdueFeeCount: overdueCount,
      lowAttendanceClasses: lowAtt,
      hasAttendanceData: hasAttendanceMarkedToday,
      dropoutRiskCount: computedDropoutCount,
    };
  })();
}

/** Local midnight as an ISO instant. messages.created_at is a timestamptz, so
 *  comparing it against a bare date would snap to UTC midnight — Uganda is
 *  UTC+3 and that dropped the first three hours of every day. */
export function localMidnightIso(now: Date): string {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
}

/** Turns the dashboard_extra() row into the payload shape the dashboards read.
 *  Exported so the mapping (rounding, coercion, defaults) is unit-tested rather
 *  than only exercised against a live database. */
export function payloadFromRpc(extra: RpcExtra): DashboardPayload {
  const sentToday = extra.sms_sent_today || 0;
  const delivered = extra.sms_delivered_today || 0;

  return {
    classAttendance: extra.class_attendance || {},
    atRiskStudents: extra.at_risk_students || [],
    smsStats: {
      sentToday,
      deliveryRate: sentToday > 0 ? Math.round((delivered / sentToday) * 100) : 0,
      remaining: 0,
      total: 0,
    },
    pendingExpenses: extra.pending_expenses || 0,
    pendingLeave: extra.pending_leave || 0,
    feesToday: Number(extra.fees_today) || 0,
    feesThisWeek: Number(extra.fees_week) || 0,
    feesThisTerm: Number(extra.fees_term) || 0,
    staffOnDuty: extra.staff_on_duty || 0,
    overdueFeeCount: extra.overdue_count || 0,
    lowAttendanceClasses: extra.low_attendance_classes || 0,
    hasAttendanceData: true,
    dropoutRiskCount: extra.dropout_risk_count || 0,
  };
}

/** One round trip instead of eight. Falls back to the original eight-query
 *  path when the function is unavailable (a database that predates migration
 *  202611010017) so a missing migration degrades to slow rather than broken. */
function computePayload(
  schoolId: string,
  students: any[] | null,
  feeStructure: any[],
  currentTerm: string | number | undefined,
  academicYear: string | undefined,
  fallback?: DashboardPayload | null,
): Promise<DashboardPayload> {
  return (async () => {
    // Same guard as the legacy path: a null roster means the school's data
    // could not be read at all, and a confident-looking zero payload would be
    // a lie — even though every figure below now comes from the database.
    if (!students) throw new DashboardTimeoutsError();

    const now = new Date();
    const today = getLocalDateString(now);
    const dayOfWeek = now.getDay();
    const monday = new Date(now);
    monday.setDate(now.getDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1));

    const termLookbackDate = new Date(now);
    termLookbackDate.setDate(now.getDate() - 180);

    const fourteenDaysAgo = new Date(now);
    fourteenDaysAgo.setDate(now.getDate() - 14);

    const rpc = await withTimeout(
      supabase.rpc("dashboard_extra", {
        p_school_id: schoolId,
        p_academic_year: academicYear || new Date().getFullYear().toString(),
        p_term: currentTerm === undefined || currentTerm === null ? "1" : String(currentTerm),
        p_today: today,
        p_week_start: getLocalDateString(monday),
        p_term_start: getLocalDateString(termLookbackDate),
        p_dropout_start: getLocalDateString(fourteenDaysAgo),
        p_today_ts: localMidnightIso(now),
      }),
      15000,
      timeoutFallback<RpcExtra>(),
    );

    if (rpc.status === 408) {
      if (fallback) return { ...fallback };
      throw new DashboardTimeoutsError();
    }

    if (rpc.error || !rpc.data) {
      // Most likely PGRST202 — the function has not been created on this
      // database yet. Say so once and serve the data the old way.
      logger.warn("[dashboard-extra] dashboard_extra unavailable, using the 8-query path:", rpc.error?.message);
      return computePayloadLegacy(schoolId, students, feeStructure, currentTerm, academicYear, fallback);
    }

    return payloadFromRpc(rpc.data as RpcExtra);
  })();
}

function cacheKeyFor(
  schoolId: string,
  currentTerm: string | number | undefined,
  academicYear: string | undefined,
): string {
  return `dashboard-extra:${schoolId}:${currentTerm ?? "none"}:${academicYear ?? "none"}`;
}

async function readDashboardCache(cacheKey: string): Promise<DashboardPayload | null> {
  try {
    const cached = await offlineDB.get("dashboard_cache", cacheKey);
    return cached ? (cached.payload as DashboardPayload) : null;
  } catch {
    return null;
  }
}

async function writeDashboardCache(cacheKey: string, payload: DashboardPayload): Promise<void> {
  try {
    await offlineDB.cacheFromServer("dashboard_cache", [
      { id: cacheKey, payload } as unknown as Record<string, unknown>,
    ]);
  } catch (err) {
    logger.error("Failed to write dashboard cache:", err);
  }
}

export function useDashboardExtraData(
  schoolId: string | undefined,
  students: any[] | null,
  feeStructure: any[],
  currentTerm: string | number | undefined,
  academicYear: string | undefined,
): DashboardExtraData {
  const { isDemo } = useAuth();
  const queryClient = useQueryClient();
  const isDemoSchoolId = isDemoSchool(schoolId);
  const enabled = !!schoolId && !isDemo && !isDemoSchoolId;
  const cacheKey = schoolId ? cacheKeyFor(schoolId, currentTerm, academicYear) : "";
  const [isStale, setIsStale] = useState(false);
  const [cachedPayload, setCachedPayload] = useState<DashboardPayload | null>(null);
  const usedFallbackRef = useRef(false);

  const query = useQuery<DashboardPayload>({
    // Both the roster and the fee structure are inputs to computePayload but
    // arrive on their own clocks. Leaving them out of the key meant the first
    // run (inputs still empty) produced 0 overdue / 0 at-risk and kept that
    // answer for the whole staleTime window — and once computePayload started
    // refusing to run without a roster, it left the board spinning forever.
    queryKey: [
      "dashboard-extra",
      schoolId,
      currentTerm,
      academicYear,
      students ? students.length : "pending",
      feeStructure.length,
    ],
    // Wait for the roster. Running without it counted as a timeout, fell back to
    // the saved copy and warned "couldn't refresh" when nothing had failed.
    enabled: enabled && students !== null,
    staleTime: 2 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: 1,
    queryFn: async () => {
      usedFallbackRef.current = false;
      try {
        return await computePayload(schoolId as string, students, feeStructure, currentTerm, academicYear);
      } catch (error) {
        if (error instanceof DashboardTimeoutsError) {
          const cached = await readDashboardCache(cacheKey);
          if (cached) {
            // Core queries timed out but the OfflineDB has a last-known-good
            // payload — show that (marked stale) rather than zeroing the board.
            usedFallbackRef.current = true;
            return cached;
          }
        }
        throw error;
      }
    },
  });

  // Seed instantly from offline cache so the dashboard renders without a spinner.
  useEffect(() => {
    if (!enabled || !cacheKey) return;
    let cancelled = false;
    readDashboardCache(cacheKey).then((cached) => {
      if (cancelled || !cached) return;
      setCachedPayload(cached);
      setIsStale(true);
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, cacheKey]);

  // Write-through: persist fresh data to the offline cache.
  useEffect(() => {
    if (!enabled || query.data === undefined) return;
    if (usedFallbackRef.current) {
      // The payload came from the OfflineDB fallback — nothing new to write.
      return;
    }
    setCachedPayload(null);
    setIsStale(false);
    writeDashboardCache(cacheKey, query.data);
  }, [enabled, cacheKey, query.data]);

  // Refresh immediately when attendance/fees change elsewhere in the app so the
  // "Attendance not taken for today" / low-attendance tasks stay in sync.
  useEffect(() => {
    if (!enabled) return;
    const invalidate = () =>
      void queryClient.invalidateQueries({ queryKey: ["dashboard-extra", schoolId], refetchType: "all" });
    window.addEventListener("dashboard-stats:refresh", invalidate);
    return () => window.removeEventListener("dashboard-stats:refresh", invalidate);
  }, [enabled, schoolId, queryClient]);

  useEffect(() => {
    if (!enabled) return;
    const handleOnline = () => setIsStale(true);
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [enabled]);

  if (isDemo || isDemoSchoolId) {
    return { ...DEMO_PAYLOAD, loading: false, isStale: false, timedOut: false };
  }

  const data = query.data ?? cachedPayload;

  return {
    ...(data ?? EMPTY_PAYLOAD),
    loading: !data,
    isStale: isStale || (query.data !== undefined && usedFallbackRef.current),
    timedOut: query.data !== undefined && usedFallbackRef.current,
  };
}
