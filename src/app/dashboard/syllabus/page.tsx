"use client";
import { PageErrorBoundary } from "@/components/PageErrorBoundary";
import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/lib/auth-context";
import { useClasses, useSubjects } from "@/lib/hooks";
import { useAcademic } from "@/lib/academic-context";
import { supabase } from "@/lib/supabase";
import MaterialIcon from "@/components/MaterialIcon";
import { useToast } from "@/components/Toast";
import type { NSDCTopic } from "@/lib/ndc-syllabus";
import { logger } from "@/lib/logger";
import { Button } from "@/components/ui/index";
import LoadingState from "@/components/ui/LoadingState";
import { EmptyState } from "@/components/EmptyState";
import {
  buildAcademicYear,
  parseStoredSubtopics,
  resolveCurriculumStage,
  subjectNamesMatch,
} from "@/lib/academics-utils";
import { hasFeature, normalizePlanType } from "@/lib/payments/subscription-client";
import Link from "next/link";

interface SyllabusTopic {
  id: string;
  topic: string;
  subtopics: string[] | null;
  objectives: string | null;
  weeks_covered: string | null;
  resources: string | null;
  status: "not_started" | "in_progress" | "completed";
  completed_date: string | null;
  notes: string | null;
  competency_focus?: string;
  cross_cutting_theme?: string[] | null;
}

export default function SyllabusPage() {
  const { school, user } = useAuth();
  const toast = useToast();
  const { classes } = useClasses(school?.id);
  const { subjects } = useSubjects(school?.id, false);
  const { academicYear, currentTerm } = useAcademic();

  const [selectedClass, setSelectedClass] = useState("");
  const [selectedSubject, setSelectedSubject] = useState("");
  const [selectedTerm, setSelectedTerm] = useState(String(currentTerm));
  useEffect(() => setSelectedTerm(String(currentTerm)), [currentTerm]);
  const [searchQuery, setSearchQuery] = useState("");
  const [topics, setTopics] = useState<SyllabusTopic[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);

  const [newTopic, setNewTopic] = useState({
    topic: "",
    subtopics: "",
    objectives: "",
    weeks_covered: "",
    resources: "",
  });
  const [populating, setPopulating] = useState(false);

  const getNDCCTopics = async (): Promise<NSDCTopic[]> => {
    const className = classes.find((c) => c.id === selectedClass)?.name || "";
    const subjectName = subjects.find((s) => s.id === selectedSubject)?.name || "";
    const { stage, level } = resolveCurriculumStage(className);

    const {
      P1_ALL_SUBJECTS,
      P2_ALL_SUBJECTS,
      P3_ALL_SUBJECTS,
      P4_ALL_SUBJECTS,
      P5_ALL_SUBJECTS,
      P6_ALL_SUBJECTS,
      P7_ALL_SUBJECTS,
      S1_ALL_SUBJECTS,
      S2_ALL_SUBJECTS,
      S3_ALL_SUBJECTS,
      S4_ALL_SUBJECTS,
      S5_ALL_SUBJECTS,
      S6_ALL_SUBJECTS,
    } = await import("@/lib/ndc-syllabus");

    const primaryMap: Record<number, NSDCTopic[]> = {
      1: P1_ALL_SUBJECTS,
      2: P2_ALL_SUBJECTS,
      3: P3_ALL_SUBJECTS,
      4: P4_ALL_SUBJECTS,
      5: P5_ALL_SUBJECTS,
      6: P6_ALL_SUBJECTS,
      7: P7_ALL_SUBJECTS,
    };

    const secondaryMap: Record<number, NSDCTopic[]> = {
      1: S1_ALL_SUBJECTS,
      2: S2_ALL_SUBJECTS,
      3: S3_ALL_SUBJECTS,
      4: S4_ALL_SUBJECTS,
      5: S5_ALL_SUBJECTS,
      6: S6_ALL_SUBJECTS,
    };

    const source =
      stage === "primary" ? primaryMap[level] || [] : stage === "secondary" ? secondaryMap[level] || [] : [];

    return source.filter((topic) => subjectNamesMatch(topic.subject, subjectName));
  };

  const handleAutoPopulate = async () => {
    if (!school?.id || !selectedClass || !selectedSubject || !user?.id) return;
    setPopulating(true);
    try {
      const targetYear = buildAcademicYear(academicYear);
      const termNumber = Number(selectedTerm);
      const ncdcTopics = (await getNDCCTopics()).filter((topic) => topic.term === termNumber);

      if (ncdcTopics.length === 0) {
        toast.error("No NCDC topics found for this class, subject, and term");
        return;
      }

      const { withTimeout: wt2, timeoutFallback: tf2 } = await import("@/lib/hooks/utils");
      const { data: existingRows, error: existingError } = await wt2(
        supabase
          .from("syllabus")
          .select("topic")
          .eq("school_id", school.id)
          .eq("class_id", selectedClass)
          .eq("subject_id", selectedSubject)
          .eq("term", termNumber)
          .eq("academic_year", targetYear)
          .then((r) => {
            if (r.error) throw r.error;
            return r;
          }),
        8000,
        { data: [], error: null } as any,
      );

      const existingTopics = new Set(
        ((existingRows as any[]) || []).map((row: { topic: string }) => row.topic.trim().toLowerCase()),
      );
      const toInsert = ncdcTopics
        .filter((topic) => !existingTopics.has(topic.topic.trim().toLowerCase()))
        .map((topic) => ({
          school_id: school.id,
          class_id: selectedClass,
          subject_id: selectedSubject,
          topic: topic.topic,
          subtopics: JSON.stringify(topic.subtopics || []),
          objectives: topic.objectives.join("; "),
          weeks_covered: `Week ${topic.weeks}`,
          term: termNumber,
          academic_year: targetYear,
          created_by: user.id,
          cross_cutting_theme: topic.cross_cutting_theme || null,
        }));

      if (toInsert.length === 0) {
        toast.success("NCDC topics are already loaded for this term");
        fetchSyllabus();
        return;
      }

      const { withTimeout, timeoutFallback } = await import("@/lib/hooks/utils");
      const sylResult = await withTimeout(supabase.from("syllabus").insert(toInsert), 15000, timeoutFallback());
      const error = sylResult?.error;
      if (error) throw error;
      toast.success(`Added ${toInsert.length} NCDC topics`);
      fetchSyllabus();
    } catch (err) {
      logger.error("Failed to populate syllabus:", err);
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === "object" && err !== null && "message" in err
            ? String((err as { message: unknown }).message)
            : "Unknown error";
      toast.error(`Failed to populate syllabus: ${msg}`);
    } finally {
      setPopulating(false);
    }
  };

  const fetchSyllabus = useCallback(async () => {
    if (!school?.id || !selectedClass || !selectedSubject) return;
    setLoading(true);
    try {
      const targetYear = buildAcademicYear(academicYear);
      const termNumber = Number(selectedTerm);
      const { withTimeout: wt, timeoutFallback: tf } = await import("@/lib/hooks/utils");
      const { data: syllabus, error } = await wt(
        supabase
          .from("syllabus")
          .select("*, topic_coverage(status, completed_date, notes)")
          .eq("school_id", school.id)
          .eq("class_id", selectedClass)
          .eq("subject_id", selectedSubject)
          .eq("term", termNumber)
          .eq("academic_year", targetYear)
          .order("created_at")
          .then((r) => {
            if (r.error) throw r.error;
            return r;
          }),
        10000,
        { data: [], error: null } as any,
      );

      const processed = ((syllabus as any[]) || []).map((row: any) => ({
        ...row,
        subtopics: parseStoredSubtopics(row.subtopics),
        status: row.topic_coverage?.[0]?.status || "not_started",
        completed_date: row.topic_coverage?.[0]?.completed_date || null,
        notes: row.topic_coverage?.[0]?.notes || null,
      }));

      setTopics(processed);
    } catch (err) {
      logger.error("Failed to fetch syllabus:", err);
      toast.error(`Failed to load syllabus: ${err instanceof Error ? err.message : "Unknown error"}`);
    } finally {
      setLoading(false);
    }
  }, [school?.id, selectedClass, selectedSubject, selectedTerm, academicYear, toast]);

  useEffect(() => {
    if (selectedClass && selectedSubject) {
      fetchSyllabus();
    }
  }, [selectedClass, selectedSubject, selectedTerm, fetchSyllabus]);

  const handleAddTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!school?.id || !selectedClass || !selectedSubject || !user?.id) return;

    setSaving(true);
    try {
      const { withTimeout: wt, timeoutFallback: tf } = await import("@/lib/hooks/utils");
      const { data: syllabus, error } = await wt(
        supabase
          .from("syllabus")
          .insert({
            school_id: school.id,
            class_id: selectedClass,
            subject_id: selectedSubject,
            topic: newTopic.topic,
            subtopics: newTopic.subtopics
              ? JSON.stringify(newTopic.subtopics.split("\n").filter((t) => t.trim()))
              : null,
            objectives: newTopic.objectives || null,
            weeks_covered: newTopic.weeks_covered || null,
            resources: newTopic.resources || null,
            term: Number(selectedTerm),
            academic_year: buildAcademicYear(academicYear),
            created_by: user.id,
          })
          .select()
          .single()
          .then((r) => {
            if (r.error) throw r.error;
            return r;
          }),
        10000,
        tf(),
      );

      // Create initial topic coverage
      await wt(
        supabase.from("topic_coverage").insert({
          syllabus_id: syllabus.id,
          class_id: selectedClass,
          teacher_id: user.id,
          status: "not_started",
        }),
        8000,
        tf(),
      );

      toast.success("Topic added to syllabus");
      setShowAddModal(false);
      setNewTopic({
        topic: "",
        subtopics: "",
        objectives: "",
        weeks_covered: "",
        resources: "",
      });
      fetchSyllabus();
    } catch (err) {
      logger.error("Failed to add topic:", err);
      toast.error(`Failed to add topic: ${err instanceof Error ? err.message : "Unknown error"}`);
    } finally {
      setSaving(false);
    }
  };

  const updateStatus = async (topicId: string, status: "not_started" | "in_progress" | "completed") => {
    setSaving(true);
    try {
      const { withTimeout: wt, timeoutFallback: tf } = await import("@/lib/hooks/utils");
      const updateData: any = {
        status,
        completed_date: status === "completed" ? new Date().toISOString().split("T")[0] : null,
      };

      const { data: existingCoverage, error: coverageError } = await wt(
        supabase
          .from("topic_coverage")
          .select("id")
          .eq("syllabus_id", topicId)
          .limit(1)
          .maybeSingle()
          .then((r) => {
            if (r.error) throw r.error;
            return r;
          }),
        8000,
        { data: null, error: null } as any,
      );

      if (coverageError) throw coverageError;

      if (existingCoverage?.id) {
        await wt(
          supabase
            .from("topic_coverage")
            .update({
              ...updateData,
              teacher_id: user?.id || null,
            })
            .eq("id", existingCoverage.id),
          8000,
          tf(),
        );
      } else {
        await wt(
          supabase.from("topic_coverage").insert({
            syllabus_id: topicId,
            class_id: selectedClass,
            teacher_id: user?.id || null,
            ...updateData,
          }),
          8000,
          tf(),
        );
      }

      fetchSyllabus();
      toast.success("Topic progress updated");
    } catch (err) {
      logger.error("Failed to update status:", err);
      toast.error(`Failed to update status: ${err instanceof Error ? err.message : "Unknown error"}`);
    } finally {
      setSaving(false);
    }
  };

  const getProgressStats = () => {
    const total = topics.length;
    const completed = topics.filter((t) => t.status === "completed").length;
    const inProgress = topics.filter((t) => t.status === "in_progress").length;
    const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, inProgress, percentage };
  };

  const stats = getProgressStats();

  const canAccessSyllabus = school?.subscription_plan
    ? hasFeature(normalizePlanType(school.subscription_plan), "syllabus")
    : true;

  if (!canAccessSyllabus) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] p-8">
        <div className="w-16 h-16 bg-amber-50 rounded-2xl flex items-center justify-center mb-6">
          <span className="material-symbols-outlined text-3xl text-amber-500">lock</span>
        </div>
        <h2 className="text-xl font-bold text-[var(--t1)] mb-2">Upgrade to Access Syllabus</h2>
        <p className="text-[var(--t3)] text-center max-w-md mb-6">
          NCDC Syllabus Tracking is available on the Growth plan and above. Upgrade to track NCDC curriculum coverage
          across your classes.
        </p>
        <Link href="/dashboard/settings?tab=subscription" className="btn-primary">
          View Plans
        </Link>
      </div>
    );
  }

  return (
    <PageErrorBoundary>
      <div className="p-4 sm:p-6 lg:p-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-[var(--primary-900)]">Syllabus & Topics</h1>
            <p className="text-[var(--t3)] mt-1">Track curriculum coverage per subject</p>
          </div>
          <Button onClick={() => setShowAddModal(true)} disabled={!selectedClass || !selectedSubject}>
            <MaterialIcon icon="add" style={{ fontSize: "16px" }} />
            Add Topic
          </Button>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap gap-3 mb-6">
          <select
            aria-label="Class"
            value={selectedClass}
            onChange={(e) => {
              setSelectedClass(e.target.value);
              setTopics([]);
            }}
            className="px-4 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm font-medium"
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
              setTopics([]);
            }}
            className="px-4 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm font-medium"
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
            value={selectedTerm}
            onChange={(e) => {
              setSelectedTerm(e.target.value);
              setTopics([]);
            }}
            className="px-4 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm font-medium"
          >
            <option value="1">Term 1</option>
            <option value="2">Term 2</option>
            <option value="3">Term 3</option>
          </select>
          {selectedClass && selectedSubject && (
            <button
              onClick={handleAutoPopulate}
              disabled={populating}
              className="px-4 py-2 bg-[var(--green)] text-white rounded-xl text-sm font-medium hover:bg-[var(--green)] disabled:opacity-50 flex items-center gap-1"
            >
              <MaterialIcon icon="auto_awesome" style={{ fontSize: "16px" }} />
              {populating ? "Populating..." : "NCDC Topics"}
            </button>
          )}
        </div>

        {/* Progress Stats */}
        {selectedClass && selectedSubject && topics.length > 0 && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            <div className="bg-[var(--surface-bright)] rounded-xl p-4 border border-[#e5e9f0]">
              <div className="text-2xl font-bold text-[var(--t1)]">{stats.total}</div>
              <div className="text-xs text-[var(--t3)]">Total Topics</div>
            </div>
            <div className="bg-[#f0fdf4] rounded-xl p-4 border border-[#dcfce7]">
              <div className="text-2xl font-bold text-[#166534]">{stats.completed}</div>
              <div className="text-xs text-[var(--t3)]">Completed</div>
            </div>
            <div className="bg-[#fffbeb] rounded-xl p-4 border border-[#fef3c7]">
              <div className="text-2xl font-bold text-[#92400e]">{stats.inProgress}</div>
              <div className="text-xs text-[var(--t3)]">In Progress</div>
            </div>
            <div className="bg-[#f0f9ff] rounded-xl p-4 border border-[#cffafe]">
              <div className="text-2xl font-bold text-[#0e7490]">{stats.percentage}%</div>
              <div className="text-xs text-[var(--t3)]">Coverage</div>
            </div>
          </div>
        )}

        {/* Topics List */}
        {loading ? (
          <LoadingState size="section" />
        ) : !selectedClass || !selectedSubject ? (
          <EmptyState icon="menu_book" title="Select a class and subject to view syllabus" />
        ) : topics.length === 0 ? (
          <EmptyState
            icon="menu_book"
            title="No topics added yet"
            action={{ label: "Add First Topic", onClick: () => setShowAddModal(true) }}
          />
        ) : (
          <>
            {/* Search */}
            <div className="mb-4">
              <input
                type="text"
                placeholder="Search topics, subtopics, objectives..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full px-4 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] focus:ring-2 focus:ring-[var(--t1)]/20 focus:border-[var(--t1)]"
              />
            </div>
            <div className="space-y-3">
              {topics
                .filter(
                  (t) =>
                    !searchQuery ||
                    t.topic?.toLowerCase().includes(searchQuery.toLowerCase()) ||
                    t.subtopics?.some((s) => s.toLowerCase().includes(searchQuery.toLowerCase())) ||
                    t.objectives?.toLowerCase().includes(searchQuery.toLowerCase()),
                )
                .map((topic) => (
                  <div key={topic.id} className="bg-[var(--surface)] rounded-xl border border-[var(--border)] p-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-2">
                          <span
                            className={`px-2 py-1 rounded-lg text-xs font-medium ${
                              topic.status === "completed"
                                ? "bg-green-100 text-green-700"
                                : topic.status === "in_progress"
                                  ? "bg-amber-100 text-amber-700"
                                  : "bg-[var(--surface-container-low)] text-[var(--t3)]"
                            }`}
                          >
                            {topic.status === "completed"
                              ? "✓ Completed"
                              : topic.status === "in_progress"
                                ? "◐ In Progress"
                                : "○ Not Started"}
                          </span>
                          {topic.weeks_covered && (
                            <span className="text-xs text-[var(--t3)]">{topic.weeks_covered}</span>
                          )}
                        </div>
                        <h3 className="font-semibold text-[var(--t1)]">{topic.topic}</h3>
                        {topic.objectives && (
                          <p className="text-sm text-[var(--t3)] mt-1">Objectives: {topic.objectives}</p>
                        )}
                        {topic.subtopics && topic.subtopics.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {topic.subtopics.map((sub: string, i: number) => (
                              <span
                                key={i}
                                className="px-2 py-0.5 bg-[var(--surface-container-low)] rounded text-xs text-[var(--t3)]"
                              >
                                {sub}
                              </span>
                            ))}
                          </div>
                        )}
                        {topic.competency_focus && (
                          <div className="mt-2 flex items-center gap-2 text-xs">
                            <span className="font-medium text-[var(--t2)]">Competency:</span>
                            <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
                              {topic.competency_focus}
                            </span>
                          </div>
                        )}
                        {topic.cross_cutting_theme &&
                          Array.isArray(topic.cross_cutting_theme) &&
                          topic.cross_cutting_theme.length > 0 && (
                            <div className="mt-1 flex items-center gap-2 text-xs">
                              <span className="font-medium text-[var(--t2)]">Cross-cutting:</span>
                              {topic.cross_cutting_theme.map((theme: string) => (
                                <span key={theme} className="px-2 py-0.5 rounded-full bg-green-50 text-green-700">
                                  {theme}
                                </span>
                              ))}
                            </div>
                          )}
                      </div>
                      <select
                        aria-label="Topic status"
                        value={topic.status}
                        onChange={(e) =>
                          updateStatus(topic.id, e.target.value as "not_started" | "in_progress" | "completed")
                        }
                        className="text-sm border rounded-lg px-2 py-1"
                      >
                        <option value="not_started">Not Started</option>
                        <option value="in_progress">In Progress</option>
                        <option value="completed">Completed</option>
                      </select>
                    </div>
                    {selectedSubject && selectedClass && (
                      <div className="mt-2">
                        <Link
                          href={`/dashboard/lesson-plans?topic=${encodeURIComponent(topic.topic)}&subject=${encodeURIComponent(selectedSubject)}&class=${encodeURIComponent(selectedClass)}`}
                          className="text-xs text-[var(--primary)] hover:underline flex items-center gap-1"
                        >
                          <span className="material-symbols-outlined text-[14px]">add_circle</span>
                          Create Lesson Plan
                        </Link>
                      </div>
                    )}
                  </div>
                ))}
            </div>
          </>
        )}

        {/* Add Topic Modal */}
        {showAddModal && (
          <div className="fixed inset-0 bg-black/50 flex items-start sm:items-center justify-center z-50 p-3 sm:p-4 overflow-y-auto">
            <div className="bg-[var(--surface)] rounded-2xl w-full max-w-lg max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-2rem)] overflow-y-auto my-auto">
              <div className="p-6 border-b border-[var(--border)]">
                <h2 className="text-xl font-bold text-[var(--t1)]">Add Syllabus Topic</h2>
              </div>
              <form onSubmit={handleAddTopic} className="p-6 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-[var(--t1)] mb-1" htmlFor="topic-name">
                    Topic Name *
                  </label>
                  <input
                    id="topic-name"
                    type="text"
                    value={newTopic.topic}
                    onChange={(e) => setNewTopic({ ...newTopic, topic: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)]"
                    placeholder="e.g., Introduction to Fractions"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[var(--t1)] mb-1" htmlFor="weeks">
                      Weeks
                    </label>
                    <input
                      id="weeks"
                      type="text"
                      value={newTopic.weeks_covered}
                      onChange={(e) =>
                        setNewTopic({
                          ...newTopic,
                          weeks_covered: e.target.value,
                        })
                      }
                      className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)]"
                      placeholder="e.g., Week 1-2"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[var(--t1)] mb-1" htmlFor="resources">
                      Resources
                    </label>
                    <input
                      id="resources"
                      type="text"
                      value={newTopic.resources}
                      onChange={(e) => setNewTopic({ ...newTopic, resources: e.target.value })}
                      className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)]"
                      placeholder="e.g., Charts, Workbook"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-[var(--t1)] mb-1" htmlFor="learning-objectives">
                    Learning Objectives
                  </label>
                  <textarea
                    id="learning-objectives"
                    value={newTopic.objectives}
                    onChange={(e) => setNewTopic({ ...newTopic, objectives: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)]"
                    placeholder="What students will learn..."
                    rows={2}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[var(--t1)] mb-1" htmlFor="subtopics-one-per-line">
                    Subtopics (one per line)
                  </label>
                  <textarea
                    id="subtopics-one-per-line"
                    value={newTopic.subtopics}
                    onChange={(e) => setNewTopic({ ...newTopic, subtopics: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)]"
                    placeholder="Parts of a fraction&#10;Equivalent fractions&#10;Adding fractions"
                    rows={4}
                  />
                </div>
                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAddModal(false)}
                    className="flex-1 py-3 border border-[var(--border)] rounded-xl font-semibold text-[var(--t3)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="flex-1 py-3 bg-[var(--t1)] text-[var(--surface)] rounded-xl font-semibold"
                  >
                    {saving ? "Saving..." : "Add Topic"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </PageErrorBoundary>
  );
}
