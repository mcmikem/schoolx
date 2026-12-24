"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import SchoolCalendar from "@/components/dashboard/SchoolCalendar";
import TaskManager from "@/components/dashboard/TaskManager";
import UpcomingEvents from "@/components/dashboard/UpcomingEvents";
import { EmptyState } from "@/components/EmptyState";
import ErrorBoundary from "@/components/ErrorBoundary";
import MaterialIcon from "@/components/MaterialIcon";
import CollapsibleSection from "@/components/ui/CollapsibleSection";
import LoadingState from "@/components/ui/LoadingState";
import { StuckLoadingOverlay, TopLoadingBar } from "@/components/ui/Skeleton";
import { useAcademic } from "@/lib/academic-context";
import { useAuth } from "@/lib/auth-context";
import { useAllStudents, useClasses, useDashboardStats, useSubjects } from "@/lib/hooks";
import { getLocalDateString, withTimeout } from "@/lib/hooks/utils";
import { type FeatureStage, getRequiredModuleForPath, isModuleInFeatureStage } from "@/lib/modules/catalog";
import { offlineDB, useOnlineStatus } from "@/lib/offline";
import { askOwly } from "@/lib/owly-bus";
import { isClassScopedRole } from "@/lib/roles";
import { isWeekend } from "@/lib/school-day";
import { supabase } from "@/lib/supabase";
import { getNextLessonReminder } from "@/lib/timetable/lesson-reminders";
import { greetingFor, todayLabelFor } from "@/lib/utils";

interface TodaySlot {
  id: string;
  day_of_week: number;
  period_number: number | null;
  start_time: string | null;
  end_time: string | null;
  room: string | null;
  classes?: { name?: string | null } | null;
  subjects?: { name?: string | null } | null;
}

interface StoredLessonReminder {
  lessonId: string;
  startTime: string;
  label: string;
  room: string | null;
  dueAt: number;
  startsAt: number;
  fired: boolean;
}

export function TeacherDashboardContent() {
  const router = useRouter();
  const { school, user, isDemo } = useAuth();
  const isOnline = useOnlineStatus();
  const { academicYear, currentTerm, termBreak } = useAcademic();
  const onBreak = Boolean(termBreak);
  // The whole roster, not `useStudents`' first 100 rows: per-class counts off a
  // capped page stop rising at 100 and start reporting healthy classes as empty.
  const { students, ready: rosterReady } = useAllStudents(school?.id);
  const { classes, loading: classesLoading } = useClasses(school?.id);
  const { subjects, loading: subjectsLoading } = useSubjects(school?.id);
  const { stats } = useDashboardStats(school?.id, { term: currentTerm, academicYear });
  const [settingUp, setSettingUp] = useState(false);
  const [loadingTimedOut, setLoadingTimedOut] = useState(false);
  // Distinct class_ids with at least one attendance row today. RLS scopes the
  // rows to this teacher's classes. null = still checking (or check failed).
  const [markedClassIds, setMarkedClassIds] = useState<Set<string> | null>(null);
  const [todaySlots, setTodaySlots] = useState<TodaySlot[] | null>(null);
  // Marks this teacher has typed but not yet sent on, one entry per class and subject.
  const [draftSheets, setDraftSheets] = useState<
    Array<{ classId: string; className: string; subjectName: string; count: number }>
  >([]);
  const [reminderClock, setReminderClock] = useState(() => new Date());
  const [lessonReminder, setLessonReminder] = useState<StoredLessonReminder | null>(null);
  const [classSearch, setClassSearch] = useState("");
  const [showEmptyClasses, setShowEmptyClasses] = useState(false);
  // Only the essentials block the first paint: classes and subjects. The
  // roster and dashboard stats stream in afterwards so a slow phone shows
  // something useful instead of a spinner for the whole load.
  const isOffline = !isOnline;
  const lessonReminderKey = user?.id
    ? `skoolmate:next-lesson:${school?.id || "school"}:${user.id}:${getLocalDateString(reminderClock)}`
    : null;
  // Offline: never block on loading — serve cached (or empty) data immediately
  // so the user is not stuck on a spinner that can never resolve.
  const dataLoading = isOffline ? false : classesLoading || subjectsLoading;

  useEffect(() => {
    if (!dataLoading) {
      setLoadingTimedOut(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setLoadingTimedOut(true);
    }, 15000);
    return () => window.clearTimeout(timer);
  }, [dataLoading]);

  useEffect(() => {
    if (dataLoading || !user?.id) return;
    if (isDemo) {
      // No registers to read in demo mode: none marked yet.
      setMarkedClassIds(new Set());
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const rows = await withTimeout(
          supabase
            .from("attendance")
            .select("class_id")
            .eq("date", getLocalDateString())
            .then((r) => {
              if (r.error) throw r.error;
              return (r.data || []) as { class_id: string | null }[];
            }),
          15000,
          null,
        );
        if (cancelled || rows == null) return;
        setMarkedClassIds(new Set(rows.map((r) => r.class_id).filter(Boolean) as string[]));
      } catch {
        // Keep markedClassIds null: the card shows "Checking…" rather than lying.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dataLoading, user?.id, isDemo]);

  useEffect(() => {
    if (dataLoading || !user?.id || isDemo || !isOnline) return;
    let cancelled = false;
    (async () => {
      try {
        const rows = await withTimeout(
          supabase
            .from("grades")
            .select("class_id, subject_id, classes(name), subjects(name)")
            .eq("term", currentTerm)
            .eq("academic_year", academicYear)
            .eq("status", "draft")
            .eq("recorded_by", user.id)
            .limit(2000)
            .then((r) => {
              if (r.error) throw r.error;
              return (r.data || []) as unknown as Array<{
                class_id: string;
                subject_id: string;
                classes?: { name?: string | null } | null;
                subjects?: { name?: string | null } | null;
              }>;
            }),
          15000,
          null,
        );
        if (cancelled || rows == null) return;
        const sheets = new Map<string, { classId: string; className: string; subjectName: string; count: number }>();
        for (const row of rows) {
          const key = `${row.class_id}:${row.subject_id}`;
          const sheet = sheets.get(key);
          if (sheet) sheet.count += 1;
          else
            sheets.set(key, {
              classId: row.class_id,
              className: row.classes?.name || "Class",
              subjectName: row.subjects?.name || "Subject",
              count: 1,
            });
        }
        setDraftSheets([...sheets.values()]);
      } catch {
        // No reminder is better than a wrong one.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dataLoading, user?.id, isDemo, isOnline, currentTerm, academicYear]);

  useEffect(() => {
    if (dataLoading || !user?.id) return;
    let cancelled = false;
    (async () => {
      try {
        const weekday = new Date().getDay();
        // teacher_timetable stores Monday=1 through Sunday=7.
        const dayOfWeek = weekday === 0 ? 7 : weekday;
        if (!isOnline) {
          const cached = await offlineDB.getAllFromCache("teacher_timetable", {
            teacher_id: user.id,
            day_of_week: dayOfWeek,
          });
          if (!cancelled) setTodaySlots(cached as unknown as TodaySlot[]);
          return;
        }
        const slots = await withTimeout(
          supabase
            .from("teacher_timetable")
            .select("id, day_of_week, period_number, start_time, end_time, room, classes(name), subjects(name)")
            .eq("teacher_id", user.id)
            .order("period_number")
            .then((r) => {
              if (r.error) throw r.error;
              return (r.data || []) as TodaySlot[];
            }),
          15000,
          null,
        );
        if (!cancelled && slots != null) {
          setTodaySlots(slots.filter((slot) => slot.day_of_week === dayOfWeek));
          await offlineDB.cacheFromServer(
            "teacher_timetable",
            slots.map((slot) => ({ ...slot, teacher_id: user.id, school_id: school?.id })) as unknown as Record<
              string,
              unknown
            >[],
          );
        }
      } catch {
        const weekday = new Date().getDay();
        const dayOfWeek = weekday === 0 ? 7 : weekday;
        const cached = await offlineDB.getAllFromCache("teacher_timetable", {
          teacher_id: user.id,
          day_of_week: dayOfWeek,
        });
        if (!cancelled) setTodaySlots(cached as unknown as TodaySlot[]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dataLoading, user?.id, school?.id, isOnline]);

  useEffect(() => {
    const timer = window.setInterval(() => setReminderClock(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setLessonReminder(null);
    if (!lessonReminderKey) return;
    try {
      const saved = localStorage.getItem(lessonReminderKey);
      setLessonReminder(saved ? (JSON.parse(saved) as StoredLessonReminder) : null);
    } catch {
      setLessonReminder(null);
    }
  }, [lessonReminderKey]);

  const nextLessonReminder = useMemo(
    () => getNextLessonReminder(todaySlots || [], reminderClock),
    [todaySlots, reminderClock],
  );

  useEffect(() => {
    if (!lessonReminder || lessonReminder.fired || !lessonReminderKey) return;
    const checkReminder = () => {
      if (lessonReminder.dueAt > Date.now()) return;
      if (lessonReminder.startsAt <= Date.now()) {
        localStorage.removeItem(lessonReminderKey);
        setLessonReminder(null);
        askOwly({
          kind: "notify",
          title: "Lesson reminder missed",
          detail: "SkoolMate was not active before the lesson began. Open the timetable to check your next class.",
          severity: "info",
          actionLabel: "Open timetable",
          onAction: () => router.push("/dashboard/timetable"),
        });
        return;
      }
      const currentLesson = todaySlots?.find((slot) => slot.id === lessonReminder.lessonId);
      if (!currentLesson || currentLesson.start_time !== lessonReminder.startTime) {
        localStorage.removeItem(lessonReminderKey);
        setLessonReminder(null);
        askOwly({
          kind: "notify",
          title: "Your timetable changed",
          detail: "The lesson reminder was cleared because that class or start time changed on today's schedule.",
          severity: "info",
          actionLabel: "Open timetable",
          onAction: () => router.push("/dashboard/timetable"),
        });
        return;
      }
      const delivered = askOwly({
        kind: "notify",
        title: "Your next lesson starts now",
        detail: `${lessonReminder.label}${lessonReminder.room ? ` · Room ${lessonReminder.room}` : ""}. Open your timetable for the full schedule.`,
        severity: "info",
        actionLabel: "Open timetable",
        onAction: () => router.push("/dashboard/timetable"),
      });
      if (!delivered) return;
      const firedReminder = { ...lessonReminder, fired: true };
      localStorage.setItem(lessonReminderKey, JSON.stringify(firedReminder));
      setLessonReminder(firedReminder);
    };
    checkReminder();
    const timer = window.setInterval(checkReminder, 15_000);
    return () => window.clearInterval(timer);
  }, [lessonReminder, lessonReminderKey, router, todaySlots]);

  const armNextLessonReminder = () => {
    if (!lessonReminderKey || !nextLessonReminder || !todaySlots) {
      askOwly({
        kind: "notify",
        title: "No upcoming timed lesson",
        detail: "There is no future lesson with a start time on today's schedule.",
        severity: "info",
        actionLabel: "Open timetable",
        onAction: () => router.push("/dashboard/timetable"),
      });
      return;
    }
    const lesson = nextLessonReminder.lesson;
    const saved: StoredLessonReminder = {
      lessonId: lesson.id,
      startTime: lesson.start_time || "",
      label: `${lesson.subjects?.name || "Lesson"} · ${lesson.classes?.name || "Class"} at ${lesson.start_time?.slice(0, 5) || "scheduled time"}`,
      room: lesson.room,
      dueAt: nextLessonReminder.dueAt.getTime(),
      startsAt: nextLessonReminder.startsAt.getTime(),
      fired: false,
    };
    localStorage.setItem(lessonReminderKey, JSON.stringify(saved));
    setLessonReminder(saved);
    askOwly({
      kind: "notify",
      title: "Lesson reminder set",
      detail: `Owly will alert you before ${saved.label}. Keep SkoolMate open for the reminder.`,
      severity: "success",
      actionLabel: "Open timetable",
      onAction: () => router.push("/dashboard/timetable"),
    });
  };

  const currentDate = new Date();
  const greeting = greetingFor(currentDate);

  const myClasses = classes;
  const mySubjects = subjects;
  const needsSetup = classes.length === 0 || subjects.length === 0;
  const todayLabel = todayLabelFor(currentDate);
  const classesWithNoStudents = myClasses.filter(
    (cls) => students.filter((s) => s.class_id === cls.id).length === 0,
  ).length;

  // Hide links the school's plan does not include; they only lead to the upgrade screen.
  const isIncluded = (href: string) => {
    const mod = getRequiredModuleForPath(href);
    return !mod || isModuleInFeatureStage(school?.feature_stage as FeatureStage | undefined, mod);
  };
  const canRecordMarks = isIncluded("/dashboard/grades");
  const weekend = isWeekend(currentDate);
  const studentCount = (classId: string) => students.filter((s) => s.class_id === classId).length;
  // "P.5" twice tells a teacher nothing: show the stream where the name lacks it.
  const classLabel = (cls: { name: string; stream?: string | null }) =>
    cls.stream && !cls.name.endsWith(cls.stream) ? `${cls.name} ${cls.stream}` : cls.name;
  // A class with no pupils has no register to take. Until the roster has been
  // read, every class counts, so nothing is declared done too early.
  const registerClasses = rosterReady ? myClasses.filter((cls) => studentCount(cls.id) > 0) : myClasses;
  const markedCount = markedClassIds ? registerClasses.filter((cls) => markedClassIds.has(cls.id)).length : null;
  const allClassesMarked = registerClasses.length > 0 && markedCount === registerClasses.length;
  // The first class that has pupils and no register today.
  const pendingClass = myClasses.find((cls) => studentCount(cls.id) > 0 && !markedClassIds?.has(cls.id));
  const showAttendanceButton =
    !weekend && !onBreak && registerClasses.length > 0 && !allClassesMarked && isIncluded("/dashboard/attendance");
  const matchingClasses = myClasses.filter((cls) =>
    classLabel(cls).toLowerCase().includes(classSearch.trim().toLowerCase()),
  );
  const emptyClassCount = myClasses.filter((cls) => studentCount(cls.id) === 0).length;
  const listedClasses = matchingClasses
    .filter((cls) => classSearch || showEmptyClasses || !rosterReady || studentCount(cls.id) > 0)
    .sort((a, b) => Number(studentCount(b.id) > 0) - Number(studentCount(a.id) > 0));

  const tasks = useMemo(() => {
    const items = [];
    if (classesWithNoStudents > 0) {
      items.push({
        id: "no-students",
        label: isClassScopedRole(user?.role)
          ? `${classesWithNoStudents} class${classesWithNoStudents > 1 ? "es" : ""} need a student roster — ask your school administrator`
          : `${classesWithNoStudents} class${classesWithNoStudents > 1 ? "es" : ""} with no students assigned`,
        icon: "warning",
        priority: "attention" as const,
        href: "/dashboard/students",
        cta: isClassScopedRole(user?.role) ? "View roster" : "Assign",
      });
    }
    if (needsSetup && !isClassScopedRole(user?.role)) {
      items.push({
        id: "setup",
        label: "Complete class and subject setup",
        icon: "rocket_launch",
        priority: "urgent" as const,
        href: "/dashboard/settings?tab=checklist",
        cta: "Setup",
      });
    }
    for (const sheet of draftSheets) {
      items.push({
        id: `draft-${sheet.classId}-${sheet.subjectName}`,
        label: `${sheet.subjectName} · ${sheet.className}: ${sheet.count} mark${sheet.count === 1 ? "" : "s"} saved as draft, not yet sent to the head teacher`,
        icon: "grade",
        priority: "attention" as const,
        href: `/dashboard/grades?class=${sheet.classId}`,
        cta: "Review and send",
      });
    }
    return items;
  }, [classesWithNoStudents, needsSetup, user?.role, draftSheets]);

  if ((!school?.id || dataLoading) && !loadingTimedOut) {
    return (
      <div className="min-h-screen bg-[var(--bg)] flex flex-col">
        <TopLoadingBar />
        <div className="flex-1 flex items-center justify-center">
          <LoadingState size="section" label="Loading your dashboard…" />
        </div>
        <StuckLoadingOverlay delay={60000} />
      </div>
    );
  }

  // RLS scopes this teacher's classes to the ones they lead or teach a subject
  // in, so an empty list means "no assignments yet" — not "the school has no
  // classes". Show an honest waiting screen instead of a dashboard full of
  // zeros that looks broken.
  if (!dataLoading && isClassScopedRole(user?.role) && myClasses.length === 0) {
    return (
      <div className="content overflow-x-hidden">
        <h1 className="text-xl font-bold text-[var(--t1)] font-['Sora']">
          {greeting}, {user?.full_name?.split(" ")[0] || ""}
        </h1>
        <div className="text-xs text-[var(--t2)]">
          Term {currentTerm} · {academicYear}
        </div>
        <EmptyState
          icon="school"
          title="No classes assigned yet"
          description="Your school administrator hasn't assigned you to a class or subject. Contact them to request your teaching assignments; your classes, students, attendance and marks will appear here once assigned."
        />
        <div className="mt-5">
          <SchoolCalendar schoolId={school?.id} userId={user?.id} />
        </div>
        <StuckLoadingOverlay delay={60000} />
      </div>
    );
  }

  return (
    <div className="content !gap-4 overflow-x-hidden pb-28">
      <h1 className="text-xl font-bold text-[var(--t1)] font-['Sora']">
        {greeting}, {user?.full_name?.split(" ")[0] || ""}
      </h1>

      {isClassScopedRole(user?.role) && needsSetup && myClasses.length > 0 && (
        <div
          role="status"
          className="rounded-xl border border-[var(--amber)]/30 bg-[var(--amber-soft)] px-4 py-3 text-sm text-[var(--amber-ink)]"
        >
          Your teaching subjects are not assigned yet. Ask your school administrator to complete your class and subject
          setup.
        </div>
      )}

      {showAttendanceButton ? (
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href={pendingClass ? `/dashboard/attendance?class=${pendingClass.id}` : "/dashboard/attendance"}
            className="btn-pill btn-primary min-h-12 w-full justify-center sm:w-auto"
          >
            <MaterialIcon icon="how_to_reg" style={{ fontSize: 18 }} />
            Take attendance{pendingClass ? ` · ${classLabel(pendingClass)}` : ""}
          </Link>
          {markedCount !== null && markedCount > 0 && (
            <p className="text-sm text-[var(--t3)]">
              {markedCount} of {registerClasses.length} classes marked today
            </p>
          )}
        </div>
      ) : (
        <p className="text-sm text-[var(--t3)]">
          {onBreak
            ? `School is on break${
                termBreak?.nextTermStart
                  ? ` · next term begins ${new Date(`${termBreak.nextTermStart}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`
                  : ""
              }. No register due.`
            : weekend
              ? "Weekend · no register due today."
              : allClassesMarked
                ? `All registers are done for today${stats?.presentToday > 0 ? ` · ${stats.presentToday} present` : ""}.`
                : registerClasses.length === 0
                  ? "No class has a pupil list yet, so there is no register to take."
                  : ""}
        </p>
      )}

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          {/* Today's Schedule */}
          <div className="rounded-2xl border border-[var(--surface-container-low)] bg-[var(--surface)] p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--amber)]/10">
                  <MaterialIcon icon="calendar_month" className="text-sm text-[var(--amber)]" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[var(--t1)] font-['Sora']">Today's Schedule</h2>
                  <p className="text-xs text-[var(--t3)]">{todayLabel}</p>
                </div>
              </div>
              <Link
                href="/dashboard/timetable"
                className="min-h-11 flex items-center shrink-0 rounded-xl bg-[var(--t1)] px-3 py-2 text-xs font-bold text-[var(--surface)] hover:opacity-90 transition-opacity"
              >
                Open timetable
              </Link>
            </div>
            {todaySlots?.length ? (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={armNextLessonReminder}
                  disabled={!nextLessonReminder || Boolean(lessonReminder && !lessonReminder.fired)}
                  className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[var(--border)] px-3 text-xs font-semibold text-[var(--t2)] hover:bg-[var(--surface-container-low)] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <MaterialIcon
                    icon={lessonReminder && !lessonReminder.fired ? "notifications_active" : "notifications"}
                    className="text-sm"
                  />
                  {lessonReminder && !lessonReminder.fired
                    ? `Reminder set · ${lessonReminder.startTime.slice(0, 5)}`
                    : lessonReminder?.fired
                      ? "Reminder sent · set another"
                      : "Remind me before next lesson"}
                </button>
                {lessonReminder && !lessonReminder.fired && (
                  <button
                    type="button"
                    onClick={() => {
                      if (lessonReminderKey) localStorage.removeItem(lessonReminderKey);
                      setLessonReminder(null);
                      askOwly({ kind: "notify", title: "Lesson reminder cancelled", severity: "info" });
                    }}
                    className="min-h-10 rounded-full px-3 text-xs font-medium text-[var(--t3)] hover:bg-[var(--surface-container-low)]"
                  >
                    Cancel
                  </button>
                )}
                <span className="text-xs text-[var(--t3)]">Keep SkoolMate open to receive the reminder.</span>
              </div>
            ) : null}
            <div className="mt-3 space-y-2">
              {todaySlots === null ? (
                <div className="h-10 w-full animate-pulse rounded-xl bg-[var(--surface-container-low)]" />
              ) : todaySlots.length === 0 ? (
                <p className="py-2 text-xs text-[var(--t3)]">No lessons scheduled for today.</p>
              ) : (
                todaySlots.map((slot) => {
                  const now = new Date();
                  const minutes = now.getHours() * 60 + now.getMinutes();
                  const starts = slot.start_time
                    ? Number(slot.start_time.slice(0, 2)) * 60 + Number(slot.start_time.slice(3, 5))
                    : null;
                  const ends = slot.end_time
                    ? Number(slot.end_time.slice(0, 2)) * 60 + Number(slot.end_time.slice(3, 5))
                    : null;
                  const isNow = starts !== null && ends !== null && minutes >= starts && minutes < ends;
                  return (
                    <div
                      key={slot.id}
                      className={`flex items-center gap-3 rounded-xl border px-3 py-2 text-xs ${
                        isNow
                          ? "border-[var(--t1)] bg-[var(--primary-50)]"
                          : "border-[var(--surface-container-low)] bg-[var(--surface-bright)]"
                      }`}
                    >
                      <span className="w-6 shrink-0 text-center font-bold text-[var(--t2)]">
                        {slot.period_number ?? "–"}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-[var(--t1)]">
                          {slot.classes?.name || "Class"}
                          {slot.subjects?.name ? ` · ${slot.subjects.name}` : ""}
                        </p>
                        <p className="text-xs text-[var(--t3)]">
                          {slot.start_time && slot.end_time ? `${slot.start_time}–${slot.end_time}` : ""}
                          {slot.room ? ` · ${slot.room}` : ""}
                        </p>
                      </div>
                      {isNow && (
                        <span className="shrink-0 rounded-full bg-[var(--t1)] px-2 py-0.5 text-xs font-bold uppercase tracking-[0.1em] text-[var(--surface)]">
                          Now
                        </span>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {tasks.length > 0 ? (
            <section
              aria-labelledby="waiting-title"
              className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4"
            >
              <h2 id="waiting-title" className="text-sm font-bold text-[var(--t1)]">
                Waiting on you ({tasks.length})
              </h2>
              <TaskManager tasks={tasks} emptyMessage="" variant="list" highlightFirst />
            </section>
          ) : (
            <p className="flex items-center gap-2 px-1 text-sm text-[var(--t3)]">
              <MaterialIcon icon="check_circle" style={{ fontSize: 18 }} />
              All caught up. Nothing is waiting on you.
            </p>
          )}
        </div>

        <div className="min-w-0 space-y-5">
          {myClasses.length > 0 && (
            <section
              aria-labelledby="my-classes-title"
              className="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4"
            >
              <h2 id="my-classes-title" className="text-sm font-bold text-[var(--t1)]">
                My classes · {myClasses.length}
              </h2>
              {myClasses.length > 4 && (
                <input
                  type="search"
                  aria-label="Find a class"
                  value={classSearch}
                  onChange={(event) => setClassSearch(event.target.value)}
                  placeholder="Find a class…"
                  className="mt-3 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--t1)]"
                />
              )}
              <ul className="mt-2 divide-y divide-[var(--border)]">
                {listedClasses.map((cls) => {
                  const count = studentCount(cls.id);
                  return (
                    <li key={cls.id} className="flex flex-wrap items-center gap-x-3 py-1">
                      <span className="min-w-0 flex-1 py-2">
                        <span className="block break-words text-sm font-semibold text-[var(--t1)]">
                          {classLabel(cls)}
                        </span>
                        <span className="block text-xs text-[var(--t3)]">
                          {count === 0 ? "No pupil list yet" : `${count} ${count === 1 ? "pupil" : "pupils"}`}
                        </span>
                      </span>
                      {count > 0 && (
                        <>
                          <Link
                            href={`/dashboard/attendance?class=${cls.id}`}
                            className="flex min-h-11 items-center text-xs font-bold text-[var(--primary)] hover:underline"
                          >
                            Attendance
                          </Link>
                          {canRecordMarks && (
                            <Link
                              href={`/dashboard/grades?class=${cls.id}`}
                              className="flex min-h-11 items-center text-xs font-bold text-[var(--primary)] hover:underline"
                            >
                              Marks
                            </Link>
                          )}
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
              {classSearch && matchingClasses.length === 0 && (
                <p role="status" className="py-3 text-sm text-[var(--t3)]">
                  No classes match “{classSearch}”. Try another class name.
                </p>
              )}
              {!classSearch && rosterReady && emptyClassCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowEmptyClasses((shown) => !shown)}
                  className="min-h-11 text-xs font-semibold text-[var(--t3)] hover:text-[var(--t1)]"
                >
                  {showEmptyClasses ? "Hide" : "Show"} {emptyClassCount} empty{" "}
                  {emptyClassCount === 1 ? "class" : "classes"}
                </button>
              )}
            </section>
          )}
          <UpcomingEvents schoolId={school?.id} userId={user?.id} />
        </div>
      </div>

      <CollapsibleSection title="School calendar" storageKey={`teacher-calendar-${school?.id}`} defaultOpen={false}>
        <SchoolCalendar schoolId={school?.id} userId={user?.id} />
      </CollapsibleSection>
      <StuckLoadingOverlay delay={60000} />
    </div>
  );
}

export default function TeacherDashboard() {
  return (
    <ErrorBoundary>
      <TeacherDashboardContent />
    </ErrorBoundary>
  );
}
