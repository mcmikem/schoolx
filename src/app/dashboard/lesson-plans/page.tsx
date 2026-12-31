"use client";
import { PageErrorBoundary } from "@/components/PageErrorBoundary";
import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/lib/auth-context";
import { useClasses, useSubjects } from "@/lib/hooks";
import { useAcademic } from "@/lib/academic-context";
import { supabase } from "@/lib/supabase";
import MaterialIcon from "@/components/MaterialIcon";
import { useToast } from "@/components/Toast";
import { PageHeader } from "@/components/ui/PageHeader";
import LoadingState from "@/components/ui/LoadingState";
import { EmptyState } from "@/components/EmptyState";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/index";
import { ErrorState } from "@/components/EmptyState";
import { buildAcademicYear, buildLessonProcedure, splitLessonProcedure } from "@/lib/academics-utils";
import { getErrorMessage } from "@/lib/validation";
import { logger } from "@/lib/logger";
import { assertSaved } from "@/lib/syllabus-progress";
import { ConfirmDialog } from "@/components/ConfirmDialog";

interface LessonPlan {
  id: string;
  title: string;
  class_id: string;
  subject_id: string;
  term?: number;
  week: number;
  lesson: number;
  duration: number;
  topic: string;
  subtopic: string;
  objectives: string;
  description: string;
  resources: string;
  homework: string;
  notes: string;
  lesson_date?: string;
  status: "draft" | "completed" | "cancelled";
  created_at: string;
  subjects?: { name: string };
  classes?: { name: string };
  users?: { full_name: string };
}

function getStatusBadgeClass(status: LessonPlan["status"] | string) {
  switch (status) {
    case "completed":
      return "bg-green-100 text-green-700";
    case "cancelled":
      return "bg-red-100 text-red-700";
    default:
      return "bg-amber-100 text-amber-700";
  }
}

function formatStatusLabel(status: LessonPlan["status"] | string) {
  return status.replace(/_/g, " ");
}

export default function LessonPlansPage() {
  const { school, user } = useAuth();
  const toast = useToast();
  const { academicYear, currentTerm } = useAcademic();
  const { classes } = useClasses(school?.id);
  const { subjects } = useSubjects(school?.id, false);

  const [plans, setPlans] = useState<LessonPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<LessonPlan | null>(null);
  const planOverview = [
    { label: "Plans", value: plans.length },
    { label: "Draft", value: plans.filter((plan) => plan.status === "draft").length },
    { label: "Completed", value: plans.filter((plan) => plan.status === "completed").length },
  ];

  const [form, setForm] = useState({
    class_id: "",
    subject_id: "",
    term: "",
    week: "1",
    lesson: "1",
    duration: "40",
    title: "",
    topic: "",
    subtopic: "",
    objectives: "",
    introduction: "",
    presentation: "",
    consolidation: "",
    evaluation: "",
    resources: "",
    homework: "",
    notes: "",
    lesson_date: "",
  });

  const fetchPlans = useCallback(async () => {
    if (!school?.id) return;
    setLoading(true);
    setLoadError(null);
    try {
      const { withTimeout: wt2, timeoutFallback: tf2 } = await import("@/lib/hooks/utils");
      const { data, error } = await wt2(
        supabase
          .from("lesson_plans")
          .select("*, subjects(name), classes(name)")
          .eq("school_id", school.id)
          .order("created_at", { ascending: false })
          .limit(200)
          .then((r) => {
            if (r.error) throw r.error;
            return r;
          }),
        10000,
        { data: [], error: null } as any,
      );

      const mapped = (data || []).map((row: any) => ({
        id: row.id,
        title: row.lesson_title || row.title || "Untitled lesson",
        class_id: row.class_id,
        subject_id: row.subject_id,
        term: row.term || undefined,
        week: row.week_number || 1,
        lesson: row.lesson_number || 1,
        duration: row.duration || 40,
        topic: row.topic || "",
        subtopic: row.subtopics || "",
        objectives: row.objectives || "",
        description: row.procedure || "",
        resources: row.materials_needed || "",
        homework: row.homework || "",
        notes: row.assessment || "",
        lesson_date: row.lesson_date || "",
        status: row.status || "draft",
        created_at: row.created_at,
        subjects: row.subjects,
        classes: row.classes,
      }));

      setPlans(mapped);
    } catch (err) {
      // Used to swallow this, leaving `plans` as []. A 2G timeout then rendered
      // "No lesson plans yet" with a "Create First Lesson Plan" button, so the
      // teacher's whole scheme of work looked deleted and the app invited them
      // to re-enter it -- producing duplicates and a corrupted term plan.
      logger.error("Failed to fetch lesson plans:", err);
      setPlans([]);
      setLoadError("Could not load your lesson plans. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }, [school?.id]);

  useEffect(() => {
    fetchPlans();
  }, [fetchPlans]);

  // Arriving from the scheme or syllabus screens opens a part-filled plan.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const topic = params.get("topic");
    if (!topic) return;
    setForm((current) => ({
      ...current,
      class_id: params.get("class") || "",
      subject_id: params.get("subject") || "",
      term: params.get("term") || "",
      week: params.get("week") || "1",
      topic,
      title: topic,
    }));
    setShowForm(true);
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  // The weeks already planned for the chosen class and subject this term.
  const [schemeWeeks, setSchemeWeeks] = useState<any[]>([]);
  useEffect(() => {
    if (!showForm || !school?.id || !form.class_id || !form.subject_id) {
      setSchemeWeeks([]);
      return;
    }
    let current = true;
    void Promise.resolve(
      supabase
        .from("scheme_of_work")
        .select("week_number, topic, subtopics, objectives, resources")
        .eq("school_id", school.id)
        .eq("class_id", form.class_id)
        .eq("subject_id", form.subject_id)
        .eq("term", Number(form.term || currentTerm || 1))
        .eq("academic_year", buildAcademicYear(academicYear))
        .order("week_number"),
    ).then(({ data, error }) => {
      if (error) logger.warn("Could not load the scheme of work:", error);
      if (current) setSchemeWeeks(data || []);
    });
    return () => {
      current = false;
    };
  }, [showForm, school?.id, form.class_id, form.subject_id, form.term, currentTerm, academicYear]);

  const applySchemeWeek = (weekNumber: string) => {
    const row = schemeWeeks.find((w) => String(w.week_number) === weekNumber);
    if (!row) return;
    setForm((current) => ({
      ...current,
      week: weekNumber,
      topic: row.topic || "",
      title: current.title || row.topic || "",
      subtopic: row.subtopics || "",
      objectives: row.objectives || "",
      resources: row.resources || current.resources,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!school?.id || !user?.id) return;
    if (!form.title.trim() || !form.topic.trim()) {
      toast.error("Lesson title and topic are required");
      return;
    }
    if (!form.class_id || !form.subject_id) {
      toast.error("Class and subject are required");
      return;
    }
    if ((parseInt(form.duration) || 0) <= 0) {
      toast.error("Duration must be greater than zero");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        school_id: school.id,
        class_id: form.class_id,
        subject_id: form.subject_id,
        lesson_title: form.title.trim(),
        week_number: parseInt(form.week) || 1,
        lesson_number: parseInt(form.lesson) || 1,
        topic: form.topic.trim(),
        subtopics: form.subtopic.trim(),
        objectives: form.objectives.trim(),
        procedure: buildLessonProcedure({
          introduction: form.introduction,
          presentation: form.presentation,
          consolidation: form.consolidation,
          evaluation: form.evaluation,
        }),
        materials_needed: form.resources.trim(),
        homework: form.homework.trim(),
        assessment: form.notes.trim(),
        duration: parseInt(form.duration),
        teacher_id: user.id,
        lesson_date: form.lesson_date || null,
        status: selectedPlan?.status || "draft",
        academic_year: buildAcademicYear(academicYear),
        term: Number(form.term || currentTerm || 1),
      };

      const { withTimeout, timeoutFallback } = await import("@/lib/hooks/utils");
      const query = selectedPlan
        ? supabase.from("lesson_plans").update(payload).eq("id", selectedPlan.id).select("id")
        : supabase.from("lesson_plans").insert(payload).select("id");

      const planResult = await withTimeout(query, 15000, timeoutFallback());
      assertSaved(planResult, { expectRows: Boolean(selectedPlan) });

      toast.success(selectedPlan ? "Lesson plan updated!" : "Lesson plan saved!");
      setShowForm(false);
      setSelectedPlan(null);
      resetForm();
      fetchPlans();
    } catch (err) {
      logger.error("Failed to save lesson plan:", err);
      toast.error(getErrorMessage(err, "Failed to save lesson plan"));
    } finally {
      setSaving(false);
    }
  };

  const resetForm = () => {
    setForm({
      class_id: "",
      subject_id: "",
      term: "",
      week: "1",
      lesson: "1",
      duration: "40",
      title: "",
      topic: "",
      subtopic: "",
      objectives: "",
      introduction: "",
      presentation: "",
      consolidation: "",
      evaluation: "",
      resources: "",
      homework: "",
      notes: "",
      lesson_date: "",
    });
  };

  const openEdit = (plan: LessonPlan) => {
    const sections = splitLessonProcedure(plan.description);
    setSelectedPlan(plan);
    setForm({
      class_id: plan.class_id,
      subject_id: plan.subject_id,
      term: plan.term ? String(plan.term) : "",
      week: String(plan.week),
      lesson: String(plan.lesson),
      duration: String(plan.duration),
      title: plan.title,
      topic: plan.topic || "",
      subtopic: plan.subtopic || "",
      objectives: plan.objectives || "",
      introduction: sections.introduction,
      presentation: sections.presentation,
      consolidation: sections.consolidation,
      evaluation: sections.evaluation,
      resources: plan.resources || "",
      homework: plan.homework || "",
      notes: plan.notes || "",
      lesson_date: plan.lesson_date || "",
    });
    setShowForm(true);
  };

  const [confirmDeletePlan, setConfirmDeletePlan] = useState(false);

  const handleDeletePlan = async () => {
    if (!selectedPlan) return;
    setConfirmDeletePlan(true);
  };

  const executeDeletePlan = async () => {
    if (!selectedPlan) return;
    setConfirmDeletePlan(false);
    try {
      const { withTimeout, timeoutFallback } = await import("@/lib/hooks/utils");
      const delPlanResult = await withTimeout(
        supabase.from("lesson_plans").delete().eq("id", selectedPlan.id).select("id"),
        15000,
        timeoutFallback(),
      );
      assertSaved(delPlanResult, { expectRows: true });
      toast.success("Lesson plan deleted");
      setShowForm(false);
      setSelectedPlan(null);
      resetForm();
      fetchPlans();
    } catch (err) {
      logger.error("Failed to delete lesson plan:", err);
      toast.error("Failed to delete lesson plan");
    }
  };

  return (
    <PageErrorBoundary>
      <div className="p-4 sm:p-6 lg:p-8">
        <PageHeader
          title="Lesson Plans"
          subtitle="Detailed lesson plans for effective teaching"
          actions={
            <Button
              onClick={() => {
                resetForm();
                setSelectedPlan(null);
                setShowForm(true);
              }}
            >
              <MaterialIcon icon="add" className="text-base" />
              New Lesson Plan
            </Button>
          }
        />

        <section
          aria-label="lesson plan overview"
          className="mb-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm md:hidden"
        >
          <p className="text-xs font-black uppercase tracking-[0.18em] text-[var(--t3)]">Current term overview</p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {planOverview.map((item) => (
              <div key={item.label} className="rounded-xl bg-[var(--surface-container-low)] p-3">
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--t3)]">{item.label}</p>
                <p className="mt-1 text-lg font-bold text-[var(--t1)]">{item.value}</p>
              </div>
            ))}
          </div>
        </section>

        {loading ? (
          <LoadingState size="section" />
        ) : loadError ? (
          <ErrorState onRetry={fetchPlans} message={loadError} />
        ) : plans.length === 0 ? (
          <EmptyState
            icon="assignment"
            title="No lesson plans yet"
            action={{ label: "Create First Lesson Plan", onClick: () => setShowForm(true) }}
          />
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3 md:gap-4">
            {plans.map((plan) => (
              <Card key={plan.id} className="p-4 hover:shadow-md cursor-pointer" onClick={() => openEdit(plan)}>
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <h3 className="font-semibold text-[var(--t1)]">{plan.title}</h3>
                    <p className="text-sm text-[var(--t3)]">
                      {plan.subjects?.name} - {plan.classes?.name}
                    </p>
                  </div>
                  <span className={`px-2 py-1 rounded-lg text-xs font-medium ${getStatusBadgeClass(plan.status)}`}>
                    {formatStatusLabel(plan.status)}
                  </span>
                </div>
                <div className="flex items-center gap-4 text-xs text-[var(--t3)] mb-2">
                  <span>
                    Week {plan.week}, Lesson {plan.lesson}
                  </span>
                  <span>{plan.duration} min</span>
                </div>
                {plan.topic && <p className="text-sm text-[var(--t3)] line-clamp-2">{plan.topic}</p>}
              </Card>
            ))}
          </div>
        )}

        {showForm && (
          <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-3 sm:items-center sm:p-4">
            <div className="my-0 max-h-[calc(100dvh-1.5rem)] w-full max-w-3xl overflow-y-auto rounded-2xl bg-[var(--surface)] sm:my-8 sm:max-h-[calc(100vh-4rem)]">
              <div className="p-6 border-b border-[var(--border)] sticky top-0 bg-[var(--surface)] z-10">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-bold text-[var(--t1)]">
                    {selectedPlan ? "Edit Lesson Plan" : "New Lesson Plan"}
                  </h2>
                  <button
                    onClick={() => {
                      setShowForm(false);
                      setSelectedPlan(null);
                    }}
                    className="p-2 hover:bg-[var(--surface-container)] rounded-lg"
                  >
                    <MaterialIcon>close</MaterialIcon>
                  </button>
                </div>
              </div>

              <form onSubmit={handleSubmit} className="space-y-6 p-4 sm:p-6">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4">
                  <div>
                    <label className="block text-xs font-medium text-[var(--t3)] mb-1" htmlFor="class">
                      Class *
                    </label>
                    <select
                      id="class"
                      value={form.class_id}
                      onChange={(e) => setForm({ ...form, class_id: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                      required
                    >
                      <option value="">Select</option>
                      {classes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--t3)] mb-1" htmlFor="subject">
                      Subject *
                    </label>
                    <select
                      id="subject"
                      value={form.subject_id}
                      onChange={(e) => setForm({ ...form, subject_id: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                      required
                    >
                      <option value="">Select</option>
                      {subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--t3)] mb-1" htmlFor="plan-term">
                      Term
                    </label>
                    <select
                      id="plan-term"
                      value={form.term || String(currentTerm || 1)}
                      onChange={(e) => setForm({ ...form, term: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                    >
                      <option value="1">Term 1</option>
                      <option value="2">Term 2</option>
                      <option value="3">Term 3</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--t3)] mb-1" htmlFor="week">
                      Week
                    </label>
                    <select
                      id="week"
                      value={form.week}
                      onChange={(e) => setForm({ ...form, week: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                    >
                      {[...Array(12)].map((_, i) => (
                        <option key={i} value={i + 1}>
                          Week {i + 1}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--t3)] mb-1" htmlFor="lesson">
                      Lesson #
                    </label>
                    <select
                      id="lesson"
                      value={form.lesson}
                      onChange={(e) => setForm({ ...form, lesson: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                    >
                      {[...Array(8)].map((_, i) => (
                        <option key={i} value={i + 1}>
                          {i + 1}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {schemeWeeks.length > 0 && (
                  <div>
                    <label className="block text-xs font-medium text-[var(--t3)] mb-1" htmlFor="from-scheme">
                      Take from scheme of work
                    </label>
                    <select
                      id="from-scheme"
                      value=""
                      onChange={(e) => applySchemeWeek(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                    >
                      <option value="">Choose a week to fill topic and objectives</option>
                      {schemeWeeks.map((w) => (
                        <option key={w.week_number} value={w.week_number}>
                          Week {w.week_number}: {w.topic}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="lesson-plan-title" className="block text-xs font-medium text-[var(--t3)] mb-1">
                      Lesson Title *
                    </label>
                    <input
                      id="lesson-plan-title"
                      type="text"
                      value={form.title}
                      onChange={(e) => setForm({ ...form, title: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                      placeholder="e.g., Introduction to Fractions"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--t3)] mb-1" htmlFor="duration-min">
                      Duration (min)
                    </label>
                    <select
                      id="duration-min"
                      value={form.duration}
                      onChange={(e) => setForm({ ...form, duration: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                    >
                      <option value="30">30 min</option>
                      <option value="40">40 min</option>
                      <option value="45">45 min</option>
                      <option value="60">60 min</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--t3)] mb-1" htmlFor="lesson-date">
                    Lesson Date
                  </label>
                  <input
                    id="lesson-date"
                    type="date"
                    value={form.lesson_date}
                    onChange={(e) => setForm({ ...form, lesson_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="lesson-plan-topic" className="block text-xs font-medium text-[var(--t3)] mb-1">
                      Topic *
                    </label>
                    <input
                      id="lesson-plan-topic"
                      type="text"
                      value={form.topic}
                      onChange={(e) => setForm({ ...form, topic: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                      placeholder="Main topic"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--t3)] mb-1" htmlFor="subtopic">
                      Subtopic
                    </label>
                    <input
                      id="subtopic"
                      type="text"
                      value={form.subtopic}
                      onChange={(e) => setForm({ ...form, subtopic: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                      placeholder="Specific subtopic"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--t3)] mb-1" htmlFor="learning-objectives">
                    Learning Objectives
                  </label>
                  <textarea
                    id="learning-objectives"
                    value={form.objectives}
                    onChange={(e) => setForm({ ...form, objectives: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                    placeholder="By end of lesson, students will be able to..."
                    rows={2}
                  />
                </div>

                <div className="space-y-4">
                  <h3 className="text-sm font-bold text-[var(--t1)]">Lesson Structure</h3>

                  <div>
                    <label className="block text-xs font-medium text-[var(--t3)] mb-1" htmlFor="introduction-5-min">
                      Introduction (5 min)
                    </label>
                    <textarea
                      id="introduction-5-min"
                      value={form.introduction}
                      onChange={(e) => setForm({ ...form, introduction: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                      placeholder="How you'll start the lesson, hook, prior knowledge..."
                      rows={2}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--t3)] mb-1" htmlFor="presentation-15-min">
                      Presentation (15 min)
                    </label>
                    <textarea
                      id="presentation-15-min"
                      value={form.presentation}
                      onChange={(e) => setForm({ ...form, presentation: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                      placeholder="New content delivery, demonstration, examples..."
                      rows={2}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--t3)] mb-1" htmlFor="consolidation-15-min">
                      Consolidation (15 min)
                    </label>
                    <textarea
                      id="consolidation-15-min"
                      value={form.consolidation}
                      onChange={(e) => setForm({ ...form, consolidation: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                      placeholder="Group work, practice activities, guided practice..."
                      rows={2}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--t3)] mb-1" htmlFor="evaluation-5-min">
                      Evaluation (5 min)
                    </label>
                    <textarea
                      id="evaluation-5-min"
                      value={form.evaluation}
                      onChange={(e) => setForm({ ...form, evaluation: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                      placeholder="Exit ticket, quick quiz, Q&A..."
                      rows={2}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-[var(--t3)] mb-1" htmlFor="resources">
                      Resources
                    </label>
                    <textarea
                      id="resources"
                      value={form.resources}
                      onChange={(e) => setForm({ ...form, resources: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                      placeholder="Charts, flashcards, digital..."
                      rows={2}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--t3)] mb-1" htmlFor="homework">
                      Homework
                    </label>
                    <textarea
                      id="homework"
                      value={form.homework}
                      onChange={(e) => setForm({ ...form, homework: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                      placeholder="Assignment for next lesson..."
                      rows={2}
                    />
                  </div>
                </div>

                <div className="flex flex-col-reverse gap-3 pt-4 sm:flex-row">
                  {selectedPlan && (
                    <Button
                      type="button"
                      variant="secondary"
                      className="flex-1 !border-red-200 !text-red-700"
                      onClick={handleDeletePlan}
                    >
                      Delete
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="secondary"
                    className="flex-1"
                    onClick={() => {
                      setShowForm(false);
                      setSelectedPlan(null);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" className="flex-1" disabled={saving}>
                    {saving ? "Saving..." : selectedPlan ? "Update Lesson Plan" : "Save Lesson Plan"}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
      <ConfirmDialog
        isOpen={confirmDeletePlan}
        onClose={() => setConfirmDeletePlan(false)}
        onConfirm={executeDeletePlan}
        title="Delete Lesson Plan"
        message="Are you sure you want to delete this lesson plan?"
        confirmLabel="Delete"
        variant="danger"
      />
    </PageErrorBoundary>
  );
}
