"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState } from "@/components/EmptyState";
import MaterialIcon from "@/components/MaterialIcon";
import { PageErrorBoundary } from "@/components/PageErrorBoundary";
import { useToast } from "@/components/Toast";
import { Card, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/index";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { useAuth } from "@/lib/auth-context";
import { CrudWriteError, createRecord, deleteRecord, updateRecord } from "@/lib/crud-service";
import { DEMO_CLASSES, DEMO_STUDENTS } from "@/lib/demo-data";
import { useStudentTotal } from "@/lib/hooks/students";
import { isTimeoutResult, timeoutFallback, withTimeout } from "@/lib/hooks/utils";
import { isClassScopedRole } from "@/lib/roles";
import { supabase } from "@/lib/supabase";
import { getErrorMessage } from "@/lib/validation";

interface ClassRow {
  id: string;
  name: string;
  level: string;
  stream: string | null;
  max_students: number;
  academic_year: string;
  class_teacher_id: string | null;
  teacher?: { full_name: string } | null;
  student_count?: number;
}

const CURRENT_YEAR = new Date().getFullYear().toString();

const BLANK_FORM = {
  name: "",
  level: "",
  stream: "",
  max_students: "60",
  academic_year: CURRENT_YEAR,
  class_teacher_id: "",
};

export default function ClassesPage() {
  const { school, isDemo, user } = useAuth();
  // Class-scoped roles (teachers) can list their classes but never create or
  // reassign them — RLS and the admin-gated policies refuse those writes.
  const canManage = !isClassScopedRole(user?.role);
  const toast = useToast();
  const toastRef = useRef(toast);
  useEffect(() => {
    toastRef.current = toast;
  }, [toast]);

  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [teachers, setTeachers] = useState<{ id: string; full_name: string }[]>([]);
  // Headline count: one uncapped head count over the whole roster. Summing
  // `student_count` only reaches students who are active *and* assigned to a
  // class shown by the current filter, so it read lower than every other screen.
  const schoolStudentTotal = useStudentTotal(school?.id);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [yearFilter, setYearFilter] = useState(CURRENT_YEAR);

  const [showModal, setShowModal] = useState(false);
  const [editingClass, setEditingClass] = useState<ClassRow | null>(null);
  const [form, setForm] = useState(BLANK_FORM);
  const [saving, setSaving] = useState(false);

  const parsedMaxStudents = parseInt(form.max_students, 10);
  const classValidationError = !form.name.trim()
    ? "Add a class name to continue."
    : !form.level.trim()
      ? "Add a level (for example P.5 or S.2)."
      : !Number.isFinite(parsedMaxStudents) || parsedMaxStudents < 1 || parsedMaxStudents > 500
        ? "Max students must be between 1 and 500."
        : "";

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<ClassRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [showBulk, setShowBulk] = useState(false);
  const [bulkTeacherId, setBulkTeacherId] = useState("");
  const [bulkSelected, setBulkSelected] = useState<string[]>([]);
  const [bulkSaving, setBulkSaving] = useState(false);

  const fetchClasses = useCallback(async () => {
    if (!school?.id) {
      setLoading(false);
      return;
    }
    if (isDemo) {
      // Same classes and pupils every other demo screen counts.
      setClasses(
        DEMO_CLASSES.map((c) => ({
          ...c,
          academic_year: CURRENT_YEAR,
          student_count: DEMO_STUDENTS.filter((student) => student.class_id === c.id).length,
        })),
      );
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await withTimeout(
        supabase
          .from("classes")
          .select("*, teacher:class_teacher_id(full_name)")
          .eq("school_id", school.id)
          .order("name")
          .then((r) => {
            if (r.error) throw r.error;
            return r.data;
          }),
        8000,
        [] as ClassRow[],
      );

      // Get student counts per class
      const classIds = (data || []).map((c: ClassRow) => c.id);
      let countMap: Record<string, number> = {};
      if (classIds.length > 0) {
        const students = await withTimeout(
          supabase
            .from("students")
            .select("class_id")
            .in("class_id", classIds)
            .eq("status", "active")
            .then((r) => r.data || []),
          5000,
          [] as { class_id: string }[],
        );
        (students || []).forEach((s: { class_id: string }) => {
          countMap[s.class_id] = (countMap[s.class_id] || 0) + 1;
        });
      }

      setClasses((data || []).map((c: ClassRow) => ({ ...c, student_count: countMap[c.id] || 0 })));
    } catch (err) {
      toastRef.current.error(getErrorMessage(err, "Failed to load classes"));
    } finally {
      setLoading(false);
    }
  }, [school?.id, isDemo]);

  const fetchTeachers = useCallback(async () => {
    if (!school?.id || isDemo) return;
    const data = await withTimeout(
      supabase
        .from("users")
        .select("id, full_name")
        .eq("school_id", school.id)
        .in("role", ["teacher", "dos", "headmaster"])
        .eq("is_active", true)
        .order("full_name")
        .then((r) => r.data || []),
      5000,
      [] as { id: string; full_name: string }[],
    );
    setTeachers(data);
  }, [school?.id, isDemo]);

  useEffect(() => {
    fetchClasses();
    fetchTeachers();
  }, [fetchClasses, fetchTeachers]);

  const unassignedClasses = classes.filter((c) => !c.class_teacher_id);

  const openBulkAssign = () => {
    setBulkTeacherId("");
    setBulkSelected(unassignedClasses.map((c) => c.id));
    setShowBulk(true);
  };

  const toggleBulkClass = (id: string) => {
    setBulkSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleBulkAssign = async () => {
    if (!bulkTeacherId || bulkSelected.length === 0) return;
    setBulkSaving(true);
    try {
      const result = await withTimeout(
        supabase.from("classes").update({ class_teacher_id: bulkTeacherId }).in("id", bulkSelected).select("id"),
        15000,
        timeoutFallback<{ id: string }[]>(),
      );
      if (isTimeoutResult(result)) {
        throw new Error("The assignment timed out. Nothing may have been saved — please try again.");
      }
      if (result.error) throw result.error;
      if (!result.data?.length) throw new Error("No classes were updated. Check your admin access and try again.");
      toastRef.current.success(`${result.data.length} ${result.data.length === 1 ? "class" : "classes"} assigned`);
      setShowBulk(false);
      await fetchClasses();
    } catch (err) {
      toastRef.current.error(getErrorMessage(err));
    } finally {
      setBulkSaving(false);
    }
  };

  const openAdd = () => {
    setEditingClass(null);
    setForm(BLANK_FORM);
    setShowModal(true);
  };

  const openEdit = (cls: ClassRow) => {
    setEditingClass(cls);
    setForm({
      name: cls.name,
      level: cls.level,
      stream: cls.stream || "",
      max_students: String(cls.max_students),
      academic_year: cls.academic_year,
      class_teacher_id: cls.class_teacher_id || "",
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!school?.id) return;
    if (classValidationError) {
      toast.error(classValidationError);
      return;
    }

    const maxStudents = parsedMaxStudents;

    setSaving(true);
    try {
      if (isDemo) {
        if (editingClass) {
          setClasses((prev) =>
            prev.map((c) =>
              c.id === editingClass.id
                ? {
                    ...c,
                    name: form.name.trim(),
                    level: form.level.trim(),
                    stream: form.stream.trim() || null,
                    max_students: maxStudents,
                    academic_year: form.academic_year,
                  }
                : c,
            ),
          );
        } else {
          setClasses((prev) => [
            {
              id: `demo-${Date.now()}`,
              name: form.name.trim(),
              level: form.level.trim(),
              stream: form.stream.trim() || null,
              max_students: maxStudents,
              academic_year: form.academic_year,
              class_teacher_id: null,
              student_count: 0,
            },
            ...prev,
          ]);
        }
        toast.success(editingClass ? "Class updated" : "Class created");
        setShowModal(false);
        return;
      }

      const payload = {
        school_id: school.id,
        name: form.name.trim(),
        level: form.level.trim(),
        stream: form.stream.trim() || null,
        max_students: maxStudents,
        academic_year: form.academic_year,
        class_teacher_id: form.class_teacher_id || null,
      };

      if (editingClass) {
        await updateRecord(() => supabase.from("classes").update(payload).eq("id", editingClass.id), {
          timeoutMs: 8000,
          timeoutMessage: "Update timed out — please try again",
        });
        toast.success("Class updated");
      } else {
        await createRecord(() => supabase.from("classes").insert(payload), {
          timeoutMs: 8000,
          timeoutMessage: "Insert timed out — please try again",
        });
        toast.success("Class created");
      }
      await fetchClasses();
      setShowModal(false);
    } catch (err) {
      if (err instanceof CrudWriteError && err.code === "23505") {
        toast.error("A class with this name already exists for this year");
        return;
      }
      toast.error(getErrorMessage(err, "Failed to save class"));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteConfirm = (cls: ClassRow) => {
    setPendingDelete(cls);
    setConfirmOpen(true);
  };

  const handleDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      if (isDemo) {
        setClasses((prev) => prev.filter((c) => c.id !== pendingDelete.id));
        toast.success("Class deleted");
        setConfirmOpen(false);
        return;
      }
      await deleteRecord(() => supabase.from("classes").delete().eq("id", pendingDelete.id), {
        timeoutMs: 8000,
        timeoutMessage: "Delete timed out — please try again",
      });
      setClasses((prev) => prev.filter((c) => c.id !== pendingDelete.id));
      toast.success("Class deleted");
      setConfirmOpen(false);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to delete class. Make sure no students are enrolled first."));
    } finally {
      setDeleting(false);
      setPendingDelete(null);
    }
  };

  const years = Array.from(new Set(classes.map((c) => c.academic_year)))
    .sort()
    .reverse();
  if (!years.includes(CURRENT_YEAR)) years.unshift(CURRENT_YEAR);

  const filtered = classes.filter(
    (c) =>
      c.academic_year === yearFilter &&
      (search === "" ||
        c.name.toLowerCase().includes(search.toLowerCase()) ||
        c.level.toLowerCase().includes(search.toLowerCase())),
  );

  const totalStudents = filtered.reduce((sum, c) => sum + (c.student_count || 0), 0);
  const fullClasses = filtered.filter((c) => (c.student_count || 0) >= c.max_students).length;

  return (
    <PageErrorBoundary>
      <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-6">
        <PageHeader
          title="Classes"
          subtitle={canManage ? "Manage class groups, streams and class teachers" : "Your classes and student counts"}
          actions={
            canManage ? (
              <Button onClick={openAdd}>
                <MaterialIcon icon="add" />
                Add Class
              </Button>
            ) : undefined
          }
        />

        {/* Summary Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: "Total Classes", value: filtered.length, icon: "class" },
            { label: "Total Students", value: (isDemo ? null : schoolStudentTotal) ?? totalStudents, icon: "group" },
            { label: "Full Classes", value: fullClasses, icon: "warning", warn: fullClasses > 0 },
            { label: "Academic Year", value: yearFilter, icon: "calendar_today" },
          ].map((s) => (
            <Card key={s.label} className="!bg-[var(--surface-container-low)]">
              <CardBody className="flex items-center gap-3">
                <MaterialIcon
                  icon={s.icon}
                  className={`text-2xl ${s.warn ? "text-amber-500" : "text-[var(--primary)]"}`}
                />
                <div>
                  <p className="text-xs text-[var(--on-surface-variant)]">{s.label}</p>
                  <p className={`text-xl font-bold ${s.warn ? "text-amber-600" : "text-[var(--on-surface)]"}`}>
                    {s.value}
                  </p>
                </div>
              </CardBody>
            </Card>
          ))}
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <MaterialIcon
              icon="search"
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--on-surface-variant)] text-sm"
            />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search classes…"
              className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm outline-none focus:ring-2 focus:ring-[var(--primary)]"
            />
          </div>
          <select
            aria-label="Filter by year"
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm outline-none focus:ring-2 focus:ring-[var(--primary)]"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        {!isDemo && canManage && !loading && unassignedClasses.length > 0 && (
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-[var(--amber)]/30 bg-[var(--amber-soft)] p-4">
            <div className="flex items-start gap-3">
              <MaterialIcon className="text-[var(--amber)] mt-0.5">warning</MaterialIcon>
              <div>
                <p className="text-sm font-bold text-[var(--t1)]">
                  {unassignedClasses.length} {unassignedClasses.length === 1 ? "class has" : "classes have"} no class
                  teacher
                </p>
                <p className="text-xs text-[var(--t3)] mt-0.5">
                  Teachers can&apos;t open attendance, marks or students for a class until someone is assigned to it.
                </p>
              </div>
            </div>
            <Button variant="primary" onClick={openBulkAssign} className="shrink-0">
              Bulk assign
            </Button>
          </div>
        )}

        {/* Classes Table */}
        <Card>
          <CardBody className="p-0 overflow-x-auto">
            {loading ? (
              <div className="p-4">
                <TableSkeleton rows={5} />
              </div>
            ) : filtered.length === 0 ? (
              <EmptyState
                icon="class"
                title={canManage ? "No classes found" : "No classes assigned yet"}
                description={
                  search
                    ? "No classes match your search"
                    : canManage
                      ? "Create your first class to get started"
                      : "Your administrator hasn't assigned you to a class or subject yet."
                }
                action={canManage ? { label: "Add Class", onClick: openAdd } : undefined}
                owlyQuestion="How do I create classes?"
              />
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)] text-left">
                    {["Class Name", "Level", "Stream", "Class Teacher", "Students", "Capacity", ""].map((h) => (
                      <th
                        key={h}
                        className="px-4 py-3 text-xs font-semibold text-[var(--on-surface-variant)] uppercase tracking-wider whitespace-nowrap"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {filtered.map((cls) => {
                    const pct =
                      cls.max_students > 0 ? Math.round(((cls.student_count || 0) / cls.max_students) * 100) : 0;
                    const isFull = pct >= 100;
                    return (
                      <tr key={cls.id} className="hover:bg-[var(--surface-container-low)] transition-colors">
                        <td className="px-4 py-3 font-semibold text-[var(--on-surface)]">{cls.name}</td>
                        <td className="px-4 py-3 text-[var(--on-surface-variant)]">{cls.level}</td>
                        <td className="px-4 py-3 text-[var(--on-surface-variant)]">{cls.stream || "—"}</td>
                        <td className="px-4 py-3 text-[var(--on-surface-variant)]">
                          {(cls.teacher as { full_name: string } | null)?.full_name || (
                            <span className="italic text-[var(--outline)]">Unassigned</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-medium text-[var(--on-surface)]">{cls.student_count ?? 0}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="w-20 h-1.5 bg-[var(--surface-container-highest)] rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${isFull ? "bg-red-500" : pct > 80 ? "bg-amber-400" : "bg-[var(--primary)]"}`}
                                style={{ width: `${Math.min(pct, 100)}%` }}
                              />
                            </div>
                            <span
                              className={`text-xs font-medium ${isFull ? "text-red-600" : "text-[var(--on-surface-variant)]"}`}
                            >
                              {cls.student_count}/{cls.max_students}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {canManage && (
                            <div className="flex items-center gap-1 justify-end">
                              <button
                                onClick={() => openEdit(cls)}
                                className="p-1.5 rounded-lg hover:bg-[var(--surface-container)] transition-colors text-[var(--on-surface-variant)] hover:text-[var(--primary)]"
                                title="Edit class"
                              >
                                <MaterialIcon icon="edit" style={{ fontSize: 16 }} />
                              </button>
                              <button
                                onClick={() => handleDeleteConfirm(cls)}
                                className="p-1.5 rounded-lg hover:bg-red-50 transition-colors text-[var(--on-surface-variant)] hover:text-red-700"
                                title="Delete class"
                              >
                                <MaterialIcon icon="delete" style={{ fontSize: 16 }} />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </CardBody>
        </Card>

        {/* Add / Edit Modal */}
        {showModal && (
          <div
            className="fixed inset-0 bg-black/40 flex items-start sm:items-center justify-center z-50 p-3 sm:p-4 overflow-y-auto"
            onClick={() => setShowModal(false)}
          >
            <div
              className="bg-[var(--surface)] rounded-2xl w-full max-w-md max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-2rem)] overflow-y-auto my-auto shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-6 border-b border-[var(--border)] flex items-center justify-between">
                <h2 className="text-lg font-semibold text-[var(--on-surface)]">
                  {editingClass ? "Edit Class" : "Add Class"}
                </h2>
                <button
                  onClick={() => setShowModal(false)}
                  className="p-2 rounded-lg hover:bg-[var(--surface-container)] transition-colors"
                >
                  <MaterialIcon icon="close" className="text-[var(--on-surface-variant)]" />
                </button>
              </div>
              <form onSubmit={handleSave} className="p-6 space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="col-span-2">
                    <label
                      className="block text-xs font-semibold text-[var(--on-surface-variant)] uppercase tracking-wide mb-1.5"
                      htmlFor="class-name"
                    >
                      Class Name *
                    </label>
                    <input
                      id="class-name"
                      value={form.name}
                      onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                      placeholder="e.g. P.5A, S.2 Science"
                      maxLength={50}
                      required
                      className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-container-low)] text-sm outline-none focus:ring-2 focus:ring-[var(--primary)]"
                    />
                  </div>
                  <div>
                    <label
                      className="block text-xs font-semibold text-[var(--on-surface-variant)] uppercase tracking-wide mb-1.5"
                      htmlFor="level"
                    >
                      Level *
                    </label>
                    <input
                      id="level"
                      value={form.level}
                      onChange={(e) => setForm((f) => ({ ...f, level: e.target.value }))}
                      placeholder="e.g. P.5, S.2"
                      maxLength={20}
                      required
                      className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-container-low)] text-sm outline-none focus:ring-2 focus:ring-[var(--primary)]"
                    />
                  </div>
                  <div>
                    <label
                      className="block text-xs font-semibold text-[var(--on-surface-variant)] uppercase tracking-wide mb-1.5"
                      htmlFor="stream"
                    >
                      Stream
                    </label>
                    <input
                      id="stream"
                      value={form.stream}
                      onChange={(e) => setForm((f) => ({ ...f, stream: e.target.value }))}
                      placeholder="e.g. A, Science, Arts"
                      maxLength={30}
                      className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-container-low)] text-sm outline-none focus:ring-2 focus:ring-[var(--primary)]"
                    />
                  </div>
                  <div>
                    <label
                      className="block text-xs font-semibold text-[var(--on-surface-variant)] uppercase tracking-wide mb-1.5"
                      htmlFor="max-students"
                    >
                      Max Students
                    </label>
                    <input
                      id="max-students"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={500}
                      value={form.max_students}
                      onChange={(e) => setForm((f) => ({ ...f, max_students: e.target.value }))}
                      className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-container-low)] text-sm outline-none focus:ring-2 focus:ring-[var(--primary)]"
                    />
                  </div>
                  <div>
                    <label
                      className="block text-xs font-semibold text-[var(--on-surface-variant)] uppercase tracking-wide mb-1.5"
                      htmlFor="academic-year"
                    >
                      Academic Year
                    </label>
                    <input
                      id="academic-year"
                      value={form.academic_year}
                      onChange={(e) => setForm((f) => ({ ...f, academic_year: e.target.value }))}
                      placeholder={CURRENT_YEAR}
                      maxLength={9}
                      className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-container-low)] text-sm outline-none focus:ring-2 focus:ring-[var(--primary)]"
                    />
                  </div>
                  {teachers.length > 0 && (
                    <div className="col-span-2">
                      <label
                        className="block text-xs font-semibold text-[var(--on-surface-variant)] uppercase tracking-wide mb-1.5"
                        htmlFor="class-teacher"
                      >
                        Class Teacher
                      </label>
                      <select
                        id="class-teacher"
                        value={form.class_teacher_id}
                        onChange={(e) => setForm((f) => ({ ...f, class_teacher_id: e.target.value }))}
                        className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-container-low)] text-sm outline-none focus:ring-2 focus:ring-[var(--primary)]"
                      >
                        <option value="">— Unassigned —</option>
                        {teachers.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.full_name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
                <div className="flex gap-3 pt-2">
                  <Button type="button" variant="secondary" onClick={() => setShowModal(false)} className="flex-1">
                    Cancel
                  </Button>
                  <Button type="submit" disabled={saving || Boolean(classValidationError)} className="flex-1">
                    {saving ? "Saving…" : editingClass ? "Save Changes" : "Create Class"}
                  </Button>
                </div>
                {classValidationError && <p className="text-sm text-[var(--t3)]">{classValidationError}</p>}
              </form>
            </div>
          </div>
        )}

        <Modal isOpen={showBulk} onClose={() => setShowBulk(false)} title="Assign a class teacher in bulk">
          <div className="space-y-4">
            <div>
              <label
                className="block text-xs font-semibold text-[var(--on-surface-variant)] uppercase tracking-wide mb-1.5"
                htmlFor="teacher"
              >
                Teacher
              </label>
              <select
                id="teacher"
                value={bulkTeacherId}
                onChange={(e) => setBulkTeacherId(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-container-low)] text-sm outline-none focus:ring-2 focus:ring-[var(--primary)]"
              >
                <option value="">Select a teacher…</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-[var(--on-surface-variant)] uppercase tracking-wide">
                  Classes without a teacher
                </label>
                <button
                  type="button"
                  className="text-xs font-bold text-[var(--primary)]"
                  onClick={() =>
                    setBulkSelected(
                      bulkSelected.length === unassignedClasses.length ? [] : unassignedClasses.map((c) => c.id),
                    )
                  }
                >
                  {bulkSelected.length === unassignedClasses.length ? "Clear all" : "Select all"}
                </button>
              </div>
              <div className="max-h-64 overflow-y-auto rounded-xl border border-[var(--border)] divide-y divide-[var(--border)]">
                {unassignedClasses.map((cls) => (
                  <label
                    key={cls.id}
                    className="flex items-center gap-3 px-4 py-2.5 cursor-pointer hover:bg-[var(--surface-container-low)]"
                  >
                    <input
                      type="checkbox"
                      checked={bulkSelected.includes(cls.id)}
                      onChange={() => toggleBulkClass(cls.id)}
                      className="accent-[var(--primary)]"
                    />
                    <span className="text-sm font-semibold text-[var(--t1)]">{cls.name}</span>
                    <span className="text-xs text-[var(--t3)]">{cls.level}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-3 pt-1">
              <Button variant="secondary" onClick={() => setShowBulk(false)} disabled={bulkSaving}>
                Cancel
              </Button>
              <Button
                onClick={() => void handleBulkAssign()}
                disabled={!bulkTeacherId || bulkSelected.length === 0 || bulkSaving}
              >
                {bulkSaving
                  ? "Assigning…"
                  : `Assign ${bulkSelected.length} ${bulkSelected.length === 1 ? "class" : "classes"}`}
              </Button>
            </div>
          </div>
        </Modal>

        <ConfirmDialog
          isOpen={confirmOpen}
          title="Delete Class"
          message={
            pendingDelete
              ? `Delete "${pendingDelete.name}"? This cannot be undone. Make sure no students are enrolled in this class first.`
              : ""
          }
          confirmLabel={deleting ? "Deleting…" : "Delete"}
          onConfirm={() => {
            handleDelete();
          }}
          onClose={() => {
            setConfirmOpen(false);
            setPendingDelete(null);
          }}
        />
      </div>
    </PageErrorBoundary>
  );
}
