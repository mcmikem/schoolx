"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import NotifyTeachersModal from "@/components/dashboard/NotifyTeachersModal";
import SchoolHero from "@/components/dashboard/SchoolHero";
import UpcomingEvents from "@/components/dashboard/UpcomingEvents";
import ErrorBoundary from "@/components/ErrorBoundary";
import MaterialIcon from "@/components/MaterialIcon";
import CollapsibleSection from "@/components/ui/CollapsibleSection";
import LoadingState from "@/components/ui/LoadingState";
import { StuckLoadingOverlay, TopLoadingBar } from "@/components/ui/Skeleton";
import { useAcademic } from "@/lib/academic-context";
import { useAuth } from "@/lib/auth-context";
import { useDashboardStats } from "@/lib/hooks/analytics";
import { useStaff } from "@/lib/hooks/staff";
import { useAllStudents, useClasses } from "@/lib/hooks/students";
import { useDashboardExtraData } from "@/lib/hooks/useDashboardExtraData";
import { askOwly } from "@/lib/owly-bus";
import { refreshFailedComm } from "@/lib/owly-comm";
import { isWeekend } from "@/lib/school-day";
import { useSyncStatus } from "@/lib/useSyncStatus";
import { formatNumber, greetingFor, todayLabelFor } from "@/lib/utils";

const SetupChecklist = dynamic(() => import("@/components/onboarding/SetupChecklist"), {
  loading: () => <div className="h-16 rounded-xl bg-[var(--surface)]" aria-hidden="true" />,
});
const TaskManager = dynamic(() => import("@/components/dashboard/TaskManager"));
const TeamPreview = dynamic(() => import("@/components/dashboard/TeamPreview"), {
  loading: () => <div className="h-32 rounded-xl bg-[var(--surface)]" aria-hidden="true" />,
});
const SchoolCalendar = dynamic(() => import("@/components/dashboard/SchoolCalendar"), {
  loading: () => <div className="h-48 rounded-xl bg-[var(--surface)]" aria-hidden="true" />,
});

function HeadmasterDashboardContent() {
  const { school, user } = useAuth();
  const { academicYear, currentTerm } = useAcademic();

  const { stats, loading: statsLoading } = useDashboardStats(school?.id, { term: currentTerm, academicYear });
  const { students, ready: rosterReady } = useAllStudents(school?.id);
  const { classes = [] } = useClasses(school?.id);
  // Staff contacts are only loaded once the headmaster opens the reminder
  // modal, so the dashboard does not pull a users scan on every load.
  const [nudgeOpen, setNudgeOpen] = useState(false);
  const [nudgeLoaded, setNudgeLoaded] = useState(false);
  const { staff = [], loading: staffLoading } = useStaff(nudgeLoaded ? school?.id : undefined);
  const openNudge = () => {
    setNudgeOpen(true);
    setNudgeLoaded(true);
  };
  const remindTeachers = { label: "Remind teachers", onClick: openNudge };

  const {
    pendingExpenses,
    pendingLeave,
    overdueFeeCount,
    lowAttendanceClasses,
    atRiskStudents,
    dropoutRiskCount,
    classAttendance,
    loading: loadingExtra,
    timedOut,
  } = useDashboardExtraData(school?.id, rosterReady ? students : null, [], currentTerm, academicYear);

  // One announcement per episode: a retry that keeps timing out must not stack
  // copies of the same chat message.
  const [refreshFailedDelivered, setRefreshFailedDelivered] = useState(false);
  const announcedRefreshFailure = useRef(false);
  useEffect(() => {
    if (!timedOut) {
      announcedRefreshFailure.current = false;
      if (refreshFailedDelivered) setRefreshFailedDelivered(false);
      return;
    }
    if (announcedRefreshFailure.current) return;
    announcedRefreshFailure.current = true;
    const comm = refreshFailedComm();
    const delivered = askOwly({ kind: "notify", ...comm });
    // No assistant mounted (does not use the owl): keep the strip on the page.
    setRefreshFailedDelivered(delivered);
  }, [timedOut, refreshFailedDelivered]);
  const currentDate = useMemo(() => new Date(), []);
  const greeting = greetingFor(currentDate);
  const weekend = isWeekend(currentDate);

  const boysCount = stats.maleStudents;
  const girlsCount = stats.femaleStudents;

  const totalExpected = stats.feesCollected + stats.feesBalance;
  const compactMoney = useMemo(
    () => new Intl.NumberFormat("en-UG", { notation: "compact", maximumFractionDigits: 1 }),
    [],
  );
  const compactFeesCollected = useMemo(
    () => new Intl.NumberFormat("en-UG", { notation: "compact", maximumFractionDigits: 1 }).format(stats.feesCollected),
    [stats.feesCollected],
  );

  const collectionRate = useMemo(
    () => (totalExpected > 0 ? Math.round((stats.feesCollected / totalExpected) * 100) : 0),
    [totalExpected, stats.feesCollected],
  );

  // Attendance is only marked for students still enrolled, so the rate divides
  // by the active head count — the whole roster now includes dropouts, which
  // would drag the percentage down for a school that marked everyone present.
  // The fallback covers stats snapshots cached before `activeStudents` existed.
  const attendanceBase = stats.activeStudents > 0 ? stats.activeStudents : stats.totalStudents;
  const attendanceKnown = stats.presentToday >= 0;
  const attendanceRate = useMemo(() => {
    if (!attendanceKnown || stats.presentToday <= 0 || attendanceBase <= 0) return 0;
    return Math.round((stats.presentToday / attendanceBase) * 100);
  }, [stats.presentToday, attendanceBase, attendanceKnown]);

  // Classes with attendance below 70% today — surfaced so the HM can see
  // which classes need attention without clicking through.
  const lowAttendanceClassList = useMemo(() => {
    if (!classAttendance || !classes.length) return [];
    return Object.entries(classAttendance)
      .map(([classId, info]) => {
        const cls = classes.find((c) => c.id === classId);
        const rate = info.total > 0 ? Math.round((info.present / info.total) * 100) : 0;
        return { id: classId, name: cls?.name || "Class", present: info.present, total: info.total, rate };
      })
      .filter((c) => c.total > 0 && c.rate < 70)
      .sort((a, b) => a.rate - b.rate);
  }, [classAttendance, classes]);

  const todayLabel = todayLabelFor(currentDate);

  const tasks = useMemo(() => {
    const items = [];
    if (!weekend && !statsLoading && stats.presentToday === 0 && classes.length > 0) {
      items.push({
        id: "attendance",
        label: "Attendance not taken for today",
        icon: "how_to_reg",
        priority: "urgent" as const,
        href: "/dashboard/attendance",
        cta: "Take now",
        secondary: remindTeachers,
      });
    }
    const unassignedClassCount = classes.filter((c) => !c.class_teacher_id).length;
    if (unassignedClassCount > 0) {
      items.push({
        id: "class-teachers",
        label: `${unassignedClassCount} ${unassignedClassCount === 1 ? "class" : "classes"} with no class teacher`,
        icon: "person_search",
        priority: "attention" as const,
        href: "/dashboard/classes",
        cta: "Assign",
      });
    }
    if (overdueFeeCount > 0) {
      items.push({
        id: "fees",
        label: `${overdueFeeCount} student${overdueFeeCount > 1 ? "s" : ""} with overdue fees`,
        icon: "payments",
        priority: "urgent" as const,
        href: "/dashboard/fees",
        cta: "View",
      });
    }
    // The class-by-class panel below says this, with the reminder button.
    if (lowAttendanceClasses > 0 && lowAttendanceClassList.length === 0) {
      items.push({
        id: "low-attendance",
        label: `${lowAttendanceClasses} class${lowAttendanceClasses > 1 ? "es" : ""} below 70% attendance`,
        icon: "warning",
        priority: "attention" as const,
        href: "/dashboard/attendance",
        cta: "View",
        secondary: remindTeachers,
      });
    }
    if (dropoutRiskCount > 0) {
      items.push({
        id: "dropout-risk",
        label: `${dropoutRiskCount} student${dropoutRiskCount > 1 ? "s" : ""} at risk of dropping out`,
        icon: "priority_high",
        priority: "urgent" as const,
        href: "/dashboard/attendance",
        cta: "Check",
      });
    }
    if (atRiskStudents.length > 0) {
      items.push({
        id: "at-risk-academics",
        label: `${atRiskStudents.length} student${atRiskStudents.length > 1 ? "s" : ""} with failing grades`,
        icon: "school",
        priority: "attention" as const,
        href: "/dashboard/grades",
        cta: "View",
      });
    }
    if (pendingLeave > 0) {
      items.push({
        id: "leave",
        label: `${pendingLeave} leave request${pendingLeave > 1 ? "s" : ""} to review`,
        icon: "event_busy",
        priority: "attention" as const,
        href: "/dashboard/leave-approvals",
        cta: "Review",
      });
    }
    if (pendingExpenses > 0) {
      items.push({
        id: "expenses",
        label: `${pendingExpenses} expense${pendingExpenses > 1 ? "s" : ""} to approve`,
        icon: "receipt",
        priority: "attention" as const,
        href: "/dashboard/expense-approvals",
        cta: "Approve",
      });
    }
    // Urgent first; the sort is stable, so the order above holds within each.
    return items.sort((a, b) => Number(b.priority === "urgent") - Number(a.priority === "urgent"));
  }, [
    weekend,
    statsLoading,
    stats.presentToday,
    classes,
    overdueFeeCount,
    lowAttendanceClasses,
    lowAttendanceClassList.length,
    atRiskStudents,
    dropoutRiskCount,
    pendingLeave,
    pendingExpenses,
  ]);

  const isDataLoading = statsLoading || loadingExtra;

  const { isOnline, pendingCount } = useSyncStatus();

  // Simple trend vs previous period. The hooks don't yet emit historical
  // snapshots, so these are computed from the live snapshot and marked
  // neutral when there's no basis to compare. Wiring real period-over-period
  // deltas here is a one-line change once the stats hook carries a
  // `previous` payload.
  const statTrends = useMemo(
    () => ({
      students: null as { value: number; direction: "up" | "down" | "neutral"; label: string } | null,
      attendance: null as { value: number; direction: "up" | "down" | "neutral"; label: string } | null,
      fees: null as { value: number; direction: "up" | "down" | "neutral"; label: string } | null,
    }),
    [],
  );

  if (!school?.id) {
    return (
      <div className="min-h-screen bg-[var(--bg)] flex flex-col">
        <TopLoadingBar />
        <div className="flex-1 flex items-center justify-center">
          <LoadingState size="section" label="Loading your dashboard…" />
        </div>
        <StuckLoadingOverlay />
      </div>
    );
  }

  // Two things this deliberately does not test, and one it now does.
  //
  // Not `classes.length === 0`: the 10-step onboarding creates the classes,
  // terms and fee structure before a single learner is imported, so requiring
  // an empty class list meant this welcome never appeared for the schools it
  // was written for.
  //
  // Not `stats.totalStudents === 0` either: an unread school and an empty
  // school both look like zero there, and the welcome would take over a
  // dashboard that simply could not be reached.
  //
  // `rosterReady` is only true after a read actually succeeded, so it is the
  // one signal that separates "no students" from "we do not know".
  const isFirstRun = school?.id && !isDataLoading && rosterReady && students.length === 0;

  const trendChip = ({
    value,
    direction,
    label,
  }: {
    value: number;
    direction: "up" | "down" | "neutral";
    label: string;
  }) => {
    const colorClass =
      direction === "up" ? "text-[var(--green)]" : direction === "down" ? "text-[var(--red)]" : "text-[var(--t3)]";
    const icon = direction === "up" ? "trending_up" : direction === "down" ? "trending_down" : "trending_flat";
    return (
      <span className={`inline-flex items-center gap-1 text-[10px] font-medium ${colorClass}`}>
        <MaterialIcon icon={icon} style={{ fontSize: 10 }} />
        {value}% {label}
      </span>
    );
  };

  return (
    <div className="content !gap-6 overflow-x-hidden">
      {isDataLoading && <TopLoadingBar />}
      {timedOut && !refreshFailedDelivered ? (
        // Transient status belongs in Owly. This banner is only the fallback
        // for mounts with no assistant listening; the message is identical.
        <div className="rounded-xl border border-[var(--amber)]/30 bg-[var(--amber-soft)] px-4 py-3 mb-4 flex items-start gap-2">
          <span className="material-symbols-outlined text-[var(--amber-ink)] mt-0.5" aria-hidden>
            wifi_off
          </span>
          <div>
            <p className="text-sm font-semibold text-[var(--amber-ink)]">Some dashboard data couldn&apos;t refresh</p>
            <p className="text-xs text-[var(--amber-ink)] mt-0.5">
              Showing the most recent available data. This usually means your internet or the school server is slow — it
              will retry automatically.
            </p>
          </div>
        </div>
      ) : null}
      {isFirstRun ? (
        <div className="rounded-[24px] border border-[var(--border)] bg-[var(--green-soft)] p-6 text-center mb-6">
          <span className="material-symbols-outlined text-[var(--t1)] text-4xl">rocket_launch</span>
          <h2 className="text-lg font-bold text-[var(--t1)] mt-2">Welcome to {school?.name || "your school"}!</h2>
          <p className="text-sm text-[var(--t3)] mt-1 max-w-md mx-auto">
            {classes.length === 0
              ? "Start by adding students and setting up your classes."
              : "Your classes are ready — add your first student to get going."}
          </p>
          <div className="flex flex-wrap justify-center gap-3 mt-4">
            <Link
              href="/dashboard/students?action=add"
              title="Add your first student"
              className="rounded-xl bg-[var(--t1)] px-5 py-2.5 text-xs font-bold text-[var(--surface)] hover:opacity-90"
            >
              Add first student
            </Link>
            <Link
              href="/dashboard/settings?tab=checklist"
              title="View setup progress"
              className="rounded-xl border border-[var(--t1)] px-5 py-2.5 text-xs font-bold text-[var(--t1)] hover:bg-[var(--primary-50)]"
            >
              Setup guide
            </Link>
          </div>
        </div>
      ) : (
        <>
          <SchoolHero
            school={school}
            userName={user?.full_name?.split(" ")[0] || "there"}
            dateLabel={todayLabel}
            subtitle={[todayLabel, `Term ${currentTerm}, ${academicYear}`].join(" · ")}
            rightSection={
              <Link href="/dashboard/students?action=add" className="btn-pill btn-primary">
                <MaterialIcon icon="add" style={{ fontSize: 16 }} />
                Add student
              </Link>
            }
          />

          {!isOnline && (
            <div className="rounded-xl border border-[var(--amber)]/30 bg-[var(--amber-soft)] px-4 py-3 mb-4 flex items-start gap-2">
              <span className="material-symbols-outlined text-[var(--amber-ink)] mt-0.5" aria-hidden>
                wifi_off
              </span>
              <div>
                <p className="text-sm font-semibold text-[var(--amber-ink)]">Working offline</p>
                <p className="text-xs text-[var(--amber-ink)] mt-0.5">
                  Your changes are saved on this device and will sync when you reconnect.{" "}
                  {pendingCount > 0 && `(${pendingCount} pending)`}
                </p>
              </div>
            </div>
          )}

          {/* First while unfinished; it hides itself once setup is complete. */}
          <SetupChecklist autoHide />

          <section aria-label="School at a glance" className="border-y border-[var(--border)] sm:py-4">
            <div className="divide-y divide-[var(--border)] sm:grid sm:divide-y-0 sm:grid-cols-3 sm:gap-0 sm:divide-x sm:divide-[var(--border)] lg:grid-cols-2 xl:grid-cols-3">
              <Link
                href="/dashboard/students"
                data-testid="stat-Students"
                aria-label="Open students"
                className="group grid min-w-0 grid-cols-[1fr_auto] items-center gap-x-4 py-3 sm:block sm:py-0 sm:pr-5"
              >
                <p className="col-start-1 text-sm font-medium text-[var(--t2)] sm:text-xs sm:text-[var(--t3)]">
                  Students
                </p>
                <p className="col-start-2 row-span-2 row-start-1 text-right text-xl font-bold tracking-tight text-[var(--t1)] tabular-nums sm:mt-1 sm:text-left sm:text-2xl">
                  {statsLoading ? "—" : formatNumber(stats.totalStudents)}
                </p>
                <p className="col-start-1 mt-0.5 text-xs text-[var(--t3)]">
                  {formatNumber(boysCount)}B · {formatNumber(girlsCount)}G
                </p>
                {statTrends.students && <p className="col-start-1 mt-1">{trendChip(statTrends.students)}</p>}
              </Link>
              {weekend && stats.presentToday === 0 ? (
                <Link
                  href="/dashboard/fees"
                  aria-label="Open balances"
                  className="group grid min-w-0 grid-cols-[1fr_auto] items-center gap-x-4 py-3 sm:block sm:py-0 sm:px-5"
                >
                  <p className="col-start-1 text-sm font-medium text-[var(--t2)] sm:text-xs sm:text-[var(--t3)]">
                    Fees outstanding
                  </p>
                  <p className="col-start-2 row-span-2 row-start-1 text-right text-xl font-bold tracking-tight text-[var(--t1)] tabular-nums sm:mt-1 sm:text-left sm:text-2xl">
                    {statsLoading ? "—" : `UGX ${compactMoney.format(stats.feesBalance)}`}
                  </p>
                  <p className="col-start-1 mt-0.5 text-xs text-[var(--t3)]">Still to collect this term</p>
                </Link>
              ) : (
                <Link
                  href="/dashboard/attendance"
                  data-testid="stat-Attendance today"
                  aria-label="Open attendance"
                  className="group grid min-w-0 grid-cols-[1fr_auto] items-center gap-x-4 py-3 sm:block sm:py-0 sm:px-5"
                >
                  <p className="col-start-1 text-sm font-medium text-[var(--t2)] sm:text-xs sm:text-[var(--t3)]">
                    Attendance today
                  </p>
                  <p className="col-start-2 row-span-2 row-start-1 text-right text-xl font-bold tracking-tight text-[var(--t1)] tabular-nums sm:mt-1 sm:text-left sm:text-2xl">
                    {statsLoading || !attendanceKnown
                      ? "—"
                      : stats.presentToday > 0
                        ? `${attendanceRate}%`
                        : "Not recorded"}
                  </p>
                  <p className="col-start-1 mt-0.5 text-xs text-[var(--t3)]">
                    {statsLoading || !attendanceKnown
                      ? "Updating…"
                      : stats.presentToday > 0
                        ? `${stats.presentToday} present`
                        : "Not taken yet"}
                  </p>
                  {statTrends.attendance && <p className="col-start-1 mt-1">{trendChip(statTrends.attendance)}</p>}
                </Link>
              )}
              <Link
                href="/dashboard/fees"
                data-testid="stat-Fees collected"
                aria-label="Open fees"
                className="group grid min-w-0 grid-cols-[1fr_auto] items-center gap-x-4 py-3 sm:block sm:py-0 sm:px-5 sm:last:pr-0 sm:border-l-2 sm:border-l-[var(--primary)] sm:bg-[var(--primary-50)]/50"
              >
                <p className="col-start-1 text-sm font-medium text-[var(--t2)] sm:text-xs sm:text-[var(--t3)]">
                  Fees collected
                </p>
                <p className="col-start-2 row-span-2 row-start-1 text-right text-xl font-bold tracking-tight text-[var(--t1)] tabular-nums sm:mt-1 sm:text-left sm:text-2xl">
                  {statsLoading ? (
                    "—"
                  ) : totalExpected > 0 ? (
                    <>
                      <span className="text-xs font-medium text-[var(--t3)] sm:text-xl">UGX</span>{" "}
                      {compactFeesCollected}
                    </>
                  ) : (
                    "Not set"
                  )}
                </p>
                <p className="col-start-1 mt-0.5 text-xs text-[var(--t3)]">
                  {statsLoading ? (
                    "Updating…"
                  ) : totalExpected > 0 ? (
                    <>
                      {collectionRate}%<span className="hidden sm:inline"> of expected</span> this term
                      {overdueFeeCount > 0 ? ` · ${overdueFeeCount} overdue` : ""}
                    </>
                  ) : (
                    "No fees set"
                  )}
                </p>
                {statTrends.fees && <p className="col-start-1 mt-1">{trendChip(statTrends.fees)}</p>}
              </Link>
            </div>
          </section>

          <NotifyTeachersModal
            open={nudgeOpen}
            onClose={() => setNudgeOpen(false)}
            classes={classes}
            staff={staff}
            kind="attendance"
            schoolName={school?.name}
            staffLoading={staffLoading}
          />

          {/* ── Two-Column Layout ── */}
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2 xl:grid-cols-3">
            {/* ── Left Column: Metrics + Task Manager ── */}
            <div className="xl:col-span-2 space-y-6">
              <section
                aria-labelledby="needs-you-title"
                className="rounded-[22px] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5"
              >
                <h2 id="needs-you-title" className="text-sm font-bold text-[var(--t1)]">
                  Needs you{tasks.length > 0 ? ` (${tasks.length})` : ""}
                </h2>
                <TaskManager
                  tasks={tasks}
                  emptyMessage="All caught up! No pending tasks."
                  variant="list"
                  highlightFirst
                />
              </section>
              {lowAttendanceClassList.length > 0 && (
                <section
                  aria-label="Classes needing attendance attention"
                  className="rounded-[22px] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5"
                >
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[var(--t1)]">Classes below 70% attendance today</h3>
                    <button
                      type="button"
                      onClick={openNudge}
                      className="ml-auto text-xs font-semibold text-[var(--primary)] hover:underline"
                    >
                      Remind teachers
                    </button>
                    <Link
                      href="/dashboard/attendance/history"
                      className="text-xs font-semibold text-[var(--primary)] hover:underline"
                    >
                      History
                    </Link>
                  </div>
                  <ul className="space-y-2">
                    {lowAttendanceClassList.map((cls) => (
                      <li key={cls.id}>
                        <Link
                          href="/dashboard/attendance"
                          className="flex items-center justify-between gap-3 rounded-xl px-2 py-1.5 transition-colors hover:bg-[var(--surface-container-low)]"
                        >
                          <span className="truncate text-sm font-medium text-[var(--t1)]">{cls.name}</span>
                          <span className="shrink-0 text-xs font-bold tabular-nums text-[var(--red-ink)]">
                            {cls.rate}%{" "}
                            <span className="font-normal text-[var(--t3)]">
                              ({cls.present}/{cls.total})
                            </span>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>

            <div className="space-y-6">
              <UpcomingEvents schoolId={school?.id} userId={user?.id} />
              <TeamPreview schoolId={school?.id} />
            </div>
          </div>

          <CollapsibleSection title="School calendar" storageKey={`hm-calendar-${school?.id}`} defaultOpen={false}>
            <SchoolCalendar schoolId={school?.id} userId={user?.id} />
          </CollapsibleSection>
        </>
      )}
    </div>
  );
}

export default function HeadmasterDashboard() {
  return (
    <ErrorBoundary>
      <HeadmasterDashboardContent />
    </ErrorBoundary>
  );
}
