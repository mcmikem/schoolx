"use client";
import { PageErrorBoundary } from "@/components/PageErrorBoundary";
import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/lib/auth-context";
import { useAcademic } from "@/lib/academic-context";
import { useClasses, useSubjects } from "@/lib/hooks";
import { supabase } from "@/lib/supabase";
import MaterialIcon from "@/components/MaterialIcon";
import { useToast } from "@/components/Toast";
import { PageHeader } from "@/components/ui/PageHeader";
import LoadingState from "@/components/ui/LoadingState";
import { EmptyState } from "@/components/EmptyState";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/index";
import {
  buildAcademicYear,
  mapSchemeWeekFromRecord,
  parseStoredSubtopics,
  resolveCurriculumStage,
} from "@/lib/academics-utils";
import { logger } from "@/lib/logger";
import { assertSaved } from "@/lib/syllabus-progress";
import { planWeeks, type PlanTopic } from "@/lib/scheme-planner";
import Link from "next/link";

interface SchemeWeek {
  week: number;
  topic: string;
  subtopics: string;
  objectives: string;
  resources: string;
}

const createEmptyWeeks = (): SchemeWeek[] =>
  Array.from({ length: 12 }, (_, i) => ({
    week: i + 1,
    topic: "",
    subtopics: "",
    objectives: "",
    resources: "",
  }));

export default function SchemeOfWorkPage() {
  const { school, user } = useAuth();
  const { academicYear, currentTerm } = useAcademic();
  const toast = useToast();
  const { classes } = useClasses(school?.id);
  const { subjects } = useSubjects(school?.id, false);

  const [selectedClass, setSelectedClass] = useState("");
  const [selectedSubject, setSelectedSubject] = useState("");
  const [term, setTerm] = useState("1");
  const [activeWeek, setActiveWeek] = useState(1);
  const [weeks, setWeeks] = useState<SchemeWeek[]>(createEmptyWeeks());
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);
  const [filling, setFilling] = useState(false);
  useEffect(() => setTerm(String(currentTerm || 1)), [currentTerm]);

  const loadScheme = useCallback(async () => {
    if (!school?.id || !selectedClass || !selectedSubject) return;
    setLoading(true);
    try {
      const targetYear = buildAcademicYear(academicYear);
      const { withTimeout: wt, timeoutFallback: tf } = await import("@/lib/hooks/utils");
      const { data, error } = await wt(
        supabase
          .from("scheme_of_work")
          .select("*")
          .eq("school_id", school.id)
          .eq("class_id", selectedClass)
          .eq("subject_id", selectedSubject)
          .eq("term", parseInt(term))
          .eq("academic_year", targetYear)
          .order("week_number")
          .then((r) => {
            if (r.error) throw r.error;
            return r;
          }),
        10000,
        { data: [], error: null } as any,
      );

      if (error) throw error;

      const baseWeeks = createEmptyWeeks();
      if (data && data.length > 0) {
        const weekMap = new Map(data.map((row: any) => [Number(row.week_number ?? row.week), row]));
        setWeeks(
          baseWeeks.map((week) => {
            const saved = weekMap.get(week.week);
            return saved ? mapSchemeWeekFromRecord(saved) : week;
          }),
        );
      } else {
        setWeeks(baseWeeks);
      }
    } catch (err) {
      logger.error("Failed to load scheme:", err);
      toast.error("Failed to load scheme of work");
      setWeeks(createEmptyWeeks());
    } finally {
      setLoading(false);
      setHasChanges(false);
    }
  }, [school?.id, selectedClass, selectedSubject, term, academicYear, toast]);

  useEffect(() => {
    if (selectedClass && selectedSubject) {
      loadScheme();
    }
  }, [selectedClass, selectedSubject, term, loadScheme]);

  const updateWeek = (index: number, field: keyof SchemeWeek, value: string) => {
    const updated = [...weeks];
    updated[index] = { ...updated[index], [field]: value };
    setWeeks(updated);
    setHasChanges(true);
  };

  // Uses the topics in the school's own syllabus list first, so anything a
  // teacher added or changed there carries through; otherwise the official set.
  const fillFromSyllabus = async () => {
    if (!school?.id || !selectedClass || !selectedSubject) return;
    setFilling(true);
    try {
      const { withTimeout: wt, timeoutFallback: tf } = await import("@/lib/hooks/utils");
      const own = await wt(
        supabase
          .from("syllabus")
          .select("topic, subtopics, objectives, weeks_covered")
          .eq("school_id", school.id)
          .eq("class_id", selectedClass)
          .eq("subject_id", selectedSubject)
          .eq("term", parseInt(term))
          .eq("academic_year", buildAcademicYear(academicYear))
          .order("created_at"),
        10000,
        tf(),
      );
      assertSaved(own);

      let topics: PlanTopic[] = ((own.data as any[]) || []).map((row) => ({
        topic: row.topic,
        subtopics: parseStoredSubtopics(row.subtopics).join(", "),
        objectives: row.objectives,
        periods: Number(/^(\d+) periods$/.exec(row.weeks_covered || "")?.[1]) || null,
      }));
      if (topics.length === 0) {
        const className = classes.find((c) => c.id === selectedClass)?.name || "";
        const subjectName = subjects.find((s) => s.id === selectedSubject)?.name || "";
        const { stage, level } = resolveCurriculumStage(className);
        const { getNcdcTopics } = await import("@/lib/ncdc");
        topics = getNcdcTopics(stage, level, subjectName, parseInt(term));
      }

      const planned = planWeeks(topics, weeks.length);
      if (planned.length === 0) {
        toast.error("No syllabus topics for this class, subject and term yet. Add them under Syllabus.");
        return;
      }

      const filled = weeks.filter((w) => !w.topic.trim()).length;
      if (filled === 0) {
        toast.error("Every week already has a topic. Clear the weeks you want refilled.");
        return;
      }
      setWeeks(
        weeks.map((week, i) =>
          week.topic.trim() || !planned[i]
            ? week
            : {
                ...week,
                topic: planned[i].topic,
                subtopics: planned[i].subtopics,
                objectives: planned[i].objectives,
              },
        ),
      );
      setHasChanges(true);
      toast.success(`Filled ${filled} weeks. Check them, then press Save Scheme.`);
    } catch (err) {
      logger.error("Failed to fill scheme from syllabus:", err);
      toast.error("Could not read the syllabus. Check your connection and try again.");
    } finally {
      setFilling(false);
    }
  };

  const saveScheme = async () => {
    if (!school?.id || !selectedClass || !selectedSubject || !user?.id) {
      toast.error("Please select class and subject");
      return;
    }

    setSaving(true);
    try {
      const targetYear = buildAcademicYear(academicYear);
      const { withTimeout: wt, timeoutFallback: tf } = await import("@/lib/hooks/utils");

      // Read the old rows first and remove them only after the new ones are in,
      // so a failed save never leaves the term empty.
      const previous = await wt(
        supabase
          .from("scheme_of_work")
          .select("id")
          .eq("school_id", school.id)
          .eq("class_id", selectedClass)
          .eq("subject_id", selectedSubject)
          .eq("term", parseInt(term))
          .eq("academic_year", targetYear),
        10000,
        tf(),
      );
      assertSaved(previous);
      const previousIds = ((previous.data as { id: string }[] | null) || []).map((row) => row.id);

      const toInsert = weeks
        .filter((w) => w.topic.trim())
        .map((w) => ({
          school_id: school.id,
          class_id: selectedClass,
          subject_id: selectedSubject,
          term: parseInt(term),
          academic_year: targetYear,
          week_number: w.week,
          topic: w.topic,
          subtopics: w.subtopics,
          objectives: w.objectives,
          resources: w.resources,
          created_by: user.id,
        }));

      if (toInsert.length > 0) {
        assertSaved(await wt(supabase.from("scheme_of_work").insert(toInsert), 15000, tf()));
      }
      if (previousIds.length > 0) {
        const removed = await wt(
          supabase.from("scheme_of_work").delete().in("id", previousIds).select("id"),
          10000,
          tf(),
        );
        assertSaved(removed, { expectRows: true });
      }

      toast.success("Scheme of work saved!");
      setHasChanges(false);
    } catch (err) {
      logger.error("Failed to save scheme:", err);
      toast.error("Failed to save scheme");
    } finally {
      setSaving(false);
    }
  };

  const selectedSubjectName = subjects.find((s) => s.id === selectedSubject)?.name;
  const selectedClassName = classes.find((c) => c.id === selectedClass)?.name;
  const plannedWeekCount = weeks.filter((week) => week.topic.trim()).length;

  return (
    <PageErrorBoundary>
      <div className="p-4 sm:p-6 lg:p-8">
        <PageHeader
          title="Scheme of Work"
          subtitle={`Weekly teaching plan for ${selectedSubjectName || "Select subject"} - ${selectedClassName || "Select class"}`}
          actions={
            <Button onClick={saveScheme} disabled={!hasChanges || saving || !selectedClass || !selectedSubject}>
              <MaterialIcon icon="save" className="text-base" />
              {saving ? "Saving..." : "Save Scheme"}
            </Button>
          }
        />

        <div className="flex flex-wrap gap-3 mb-6">
          <select
            aria-label="Class"
            value={selectedClass}
            onChange={(e) => {
              setSelectedClass(e.target.value);
              setActiveWeek(1);
            }}
            className="px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm font-medium"
          >
            <option value="">Select Class</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Subject"
            value={selectedSubject}
            onChange={(e) => {
              setSelectedSubject(e.target.value);
              setActiveWeek(1);
            }}
            className="px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm font-medium"
          >
            <option value="">Select Subject</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Term"
            value={term}
            onChange={(e) => {
              setTerm(e.target.value);
              setActiveWeek(1);
            }}
            className="px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm font-medium"
          >
            <option value="1">Term 1</option>
            <option value="2">Term 2</option>
            <option value="3">Term 3</option>
          </select>
        </div>

        {selectedClass && selectedSubject && !loading && (
          <div className="mb-4">
            <Button variant="secondary" onClick={fillFromSyllabus} disabled={filling}>
              <MaterialIcon className="text-base">auto_fix_high</MaterialIcon>
              {filling ? "Filling..." : "Fill from syllabus"}
            </Button>
          </div>
        )}

        {loading ? (
          <LoadingState size="section" />
        ) : !selectedClass || !selectedSubject ? (
          <EmptyState icon="list_alt" title="Select a class and subject to create scheme of work" />
        ) : (
          <div className="space-y-4">
            <section
              aria-label="scheme progress"
              className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm"
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-black uppercase tracking-[0.18em] text-[var(--t3)]">Term plan</p>
                  <p className="mt-1 text-sm font-semibold text-[var(--t1)]">
                    {plannedWeekCount} of {weeks.length} weeks planned
                  </p>
                </div>
                <span className="rounded-xl bg-[var(--primary)]/10 px-3 py-2 text-sm font-bold text-[var(--primary)]">
                  Week {activeWeek}
                </span>
              </div>
              <nav aria-label="Select scheme week" className="mt-4 flex gap-2 overflow-x-auto pb-1 md:hidden">
                {weeks.map((week) => (
                  <button
                    key={week.week}
                    type="button"
                    aria-pressed={week.week === activeWeek}
                    onClick={() => setActiveWeek(week.week)}
                    className={`h-10 min-w-10 shrink-0 rounded-lg border px-2 text-sm font-semibold ${
                      week.week === activeWeek
                        ? "border-[var(--primary)] bg-[var(--primary)] text-white"
                        : week.topic.trim()
                          ? "border-[var(--primary)]/30 bg-[var(--primary)]/5 text-[var(--primary)]"
                          : "border-[var(--border)] bg-[var(--surface)] text-[var(--t3)]"
                    }`}
                  >
                    {week.week}
                  </button>
                ))}
              </nav>
            </section>
            {weeks.map((week, idx) => (
              <Card key={week.week} className={`p-4 ${week.week === activeWeek ? "" : "hidden md:block"}`}>
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-10 h-10 rounded-lg bg-[var(--primary)] text-white flex items-center justify-center font-bold">
                    {week.week}
                  </div>
                  <span className="text-sm font-semibold text-[var(--primary)]">Week {week.week}</span>
                  {week.topic.trim() && (
                    <Link
                      href={`/dashboard/lesson-plans?class=${selectedClass}&subject=${selectedSubject}&term=${term}&week=${week.week}&topic=${encodeURIComponent(week.topic)}`}
                      className="ml-auto flex min-h-11 items-center gap-1 text-sm font-semibold text-[var(--primary)] hover:underline"
                    >
                      <MaterialIcon className="text-base">edit_note</MaterialIcon>
                      Plan a lesson
                    </Link>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[var(--t3)] mb-1" htmlFor="topic-s">
                      Topic(s)
                    </label>
                    <input
                      id="topic-s"
                      type="text"
                      value={week.topic}
                      onChange={(e) => updateWeek(idx, "topic", e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                      placeholder="Main topics for this week..."
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--t3)] mb-1" htmlFor="resources">
                      Resources
                    </label>
                    <input
                      id="resources"
                      type="text"
                      value={week.resources}
                      onChange={(e) => updateWeek(idx, "resources", e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                      placeholder="Textbooks, charts, digital..."
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium text-[var(--t3)] mb-1" htmlFor="subtopics">
                      Subtopics
                    </label>
                    <input
                      id="subtopics"
                      type="text"
                      value={week.subtopics}
                      onChange={(e) => updateWeek(idx, "subtopics", e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                      placeholder="Specific subtopics to cover..."
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium text-[var(--t3)] mb-1" htmlFor="learning-objectives">
                      Learning Objectives
                    </label>
                    <input
                      id="learning-objectives"
                      type="text"
                      value={week.objectives}
                      onChange={(e) => updateWeek(idx, "objectives", e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                      placeholder="What students will learn by end of week..."
                    />
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}

        {selectedClass && selectedSubject && (
          <div className="mt-6 bg-blue-50 rounded-xl p-4 border border-blue-100">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--primary)] mb-2">
              <MaterialIcon className="text-base">lightbulb</MaterialIcon>
              Uganda Primary Curriculum Guide
            </div>
            <p className="text-xs text-[var(--t3)]">
              Fill this scheme of work at the beginning of term. It helps you plan what to teach each week and ensures
              you cover the full syllabus. Use the NCDC curriculum to identify topics and objectives for each subject.
            </p>
          </div>
        )}
      </div>
    </PageErrorBoundary>
  );
}
