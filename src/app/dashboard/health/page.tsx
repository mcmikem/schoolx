"use client";

import { PageErrorBoundary } from "@/components/PageErrorBoundary";
import { useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/lib/supabase";
import { useOfflineHealthRecords } from "@/lib/offline-hooks";
import { useToast } from "@/components/Toast";
import MaterialIcon from "@/components/MaterialIcon";
import { cardClassName } from "@/lib/utils";
import { PageHeader } from "@/components/ui/PageHeader";
import { getErrorMessage } from "@/lib/validation";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { withStudentSearch } from "@/lib/students/name-search";

type HealthRecord = {
  id: string;
  student_id: string;
  student_name: string;
  condition: string;
  severity: "mild" | "moderate" | "severe";
  treatment: string;
  admitted_at: string;
  discharged_at?: string;
  status: "admitted" | "discharged" | "referred";
};

const SEVERITY_STYLES: Record<string, { bg: string; text: string; dot: string }> = {
  mild: { bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-400" },
  moderate: { bg: "bg-amber-50", text: "text-amber-700", dot: "bg-amber-400" },
  severe: { bg: "bg-red-50", text: "text-red-700", dot: "bg-red-400" },
};

const STATUS_BADGE: Record<string, string> = {
  admitted: "bg-blue-100 text-blue-700",
  discharged: "bg-[var(--surface-container)] text-[var(--t2)]",
  referred: "bg-red-100 text-red-700",
};

export default function HealthPage() {
  const { school, user } = useAuth();
  // Teachers log a visit, they don't run the sick bay. Admit stays open to them
  // because a child unwell in class has to be recorded on the spot, but
  // discharge, referral, amendment and deletion are clinical record actions and
  // were previously available to any teacher.
  const HEALTH_CLINICAL_ROLES = ["super_admin", "school_admin", "admin", "headmaster", "bursar", "secretary"];
  const canManageRecords = !!user && HEALTH_CLINICAL_ROLES.includes(user.role);
  const toast = useToast();
  // Offline-aware health records
  const {
    data: records = [],
    loading,
    error: recordsError,
    refetch: refetchRecords,
  } = useOfflineHealthRecords(school?.id);
  const [saving, setSaving] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [studentSearch, setStudentSearch] = useState("");
  const [students, setStudents] = useState<any[]>([]);
  const [discharging, setDischarging] = useState<string | null>(null);
  const [deletingHealthId, setDeletingHealthId] = useState<string | null>(null);
  const [form, setForm] = useState({
    student_id: "",
    student_name: "",
    condition: "",
    severity: "mild" as "mild" | "moderate" | "severe",
    treatment: "",
    status: "admitted" as "admitted" | "discharged" | "referred",
  });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const [editingRecord, setEditingRecord] = useState<HealthRecord | null>(null);
  const [editForm, setEditForm] = useState({
    condition: "",
    severity: "mild" as "mild" | "moderate" | "severe",
    treatment: "",
    status: "admitted" as "admitted" | "discharged" | "referred",
  });
  const [editSaving, setEditSaving] = useState(false);
  const admitValidationError = !form.condition.trim()
    ? "Add the medical condition to continue."
    : !form.student_id && !form.student_name.trim() && !studentSearch.trim()
      ? "Select or enter a student name before admitting."
      : "";
  const editValidationError = !editForm.condition.trim() ? "Condition is required to save changes." : "";

  // Offline hook handles data loading; no need for fetchRecords or useEffect

  const searchStudents = async (q: string) => {
    setStudentSearch(q);
    if (q.length < 2 || !school?.id) return;
    const { data } = await withStudentSearch(
      supabase.from("students").select("id, first_name, last_name").eq("school_id", school.id),
      q,
    ).limit(8);
    setStudents(data || []);
  };

  const admitStudent = async () => {
    if (!school?.id) {
      return;
    }
    if (admitValidationError) {
      toast.error(admitValidationError);
      return;
    }

    setSaving(true);
    try {
      if (form.student_id) {
        const { data: studentRecord, error: studentError } = await supabase
          .from("students")
          .select("id")
          .eq("id", form.student_id)
          .eq("school_id", school.id)
          .maybeSingle();
        if (studentError) throw studentError;
        if (!studentRecord) throw new Error("Selected student was not found in this school");
      }

      const { withTimeout, timeoutFallback } = await import("@/lib/hooks/utils");
      const healthResult = await withTimeout(
        supabase.from("health_records").insert({
          school_id: school.id,
          student_id: form.student_id || null,
          student_name: form.student_name.trim() || studentSearch.trim(),
          condition: form.condition.trim(),
          severity: form.severity,
          treatment: form.treatment.trim(),
          status: "admitted",
          admitted_at: new Date().toISOString(),
        }),
        15000,
        timeoutFallback(),
      );
      const error = healthResult?.error;
      if (error) throw error;

      toast.success("Student admitted to sick bay");
      setShowAdd(false);
      setForm({ student_id: "", student_name: "", condition: "", severity: "mild", treatment: "", status: "admitted" });
      setStudentSearch("");
      refetchRecords();
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, "Failed to admit student"));
    } finally {
      setSaving(false);
    }
  };

  const dischargeStudent = async (id: string, referred = false) => {
    setDischarging(id);
    const { withTimeout, timeoutFallback } = await import("@/lib/hooks/utils");
    const dischargeResult = await withTimeout(
      supabase
        .from("health_records")
        .update({
          status: referred ? "referred" : "discharged",
          discharged_at: new Date().toISOString(),
        })
        .eq("id", id),
      15000,
      timeoutFallback(),
    );
    const error = dischargeResult?.error;
    if (error) {
      toast.error(getErrorMessage(error, "Failed to update record"));
    } else {
      toast.success(referred ? "Student referred to hospital" : "Student discharged");
      refetchRecords();
    }
    setDischarging(null);
  };

  const deleteRecord = async (id: string) => {
    setPendingAction(() => async () => {
      setDeletingHealthId(id);
      try {
        const { error } = await supabase.from("health_records").delete().eq("id", id);
        if (error) throw error;
        refetchRecords();
        toast.success("Record deleted");
      } catch (error: unknown) {
        toast.error(getErrorMessage(error, "Failed to delete record"));
      } finally {
        setDeletingHealthId(null);
      }
    });
    setConfirmOpen(true);
  };

  const openEdit = (r: HealthRecord) => {
    setEditingRecord(r);
    setEditForm({ condition: r.condition, severity: r.severity, treatment: r.treatment, status: r.status });
  };

  const handleEditSave = async () => {
    if (!editingRecord) return;
    if (editValidationError) {
      toast.error(editValidationError);
      return;
    }
    setEditSaving(true);
    try {
      const { error } = await supabase
        .from("health_records")
        .update({
          condition: editForm.condition.trim(),
          severity: editForm.severity,
          treatment: editForm.treatment.trim(),
          status: editForm.status,
        })
        .eq("id", editingRecord.id);
      if (error) throw error;
      toast.success("Record updated");
      refetchRecords();
      setEditingRecord(null);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to update record"));
    } finally {
      setEditSaving(false);
    }
  };

  const admitted = records.filter((r) => r.status === "admitted");
  const discharged = records.filter((r) => r.status === "discharged");
  const referred = records.filter((r) => r.status === "referred");
  const dischargedToday = discharged.filter(
    (r) => r.discharged_at && new Date(r.discharged_at).toDateString() === new Date().toDateString(),
  ).length;

  return (
    <PageErrorBoundary>
      <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6 animate-in fade-in duration-500">
        <PageHeader
          title="Health & Sick Bay"
          subtitle="Student welfare and medical management"
          actions={
            <button
              onClick={() => setShowAdd(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-red-500 text-white rounded-2xl font-bold shadow-lg shadow-red-500/20 hover:scale-105 transition-all"
            >
              <MaterialIcon icon="add" />
              Admit Student
            </button>
          }
        />

        {/* Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[
            { label: "Currently Admitted", value: admitted.length, color: "bg-blue-600", icon: "bed" },
            { label: "Discharged Today", value: dischargedToday, color: "bg-emerald-500", icon: "check_circle" },
            { label: "Referred to Hospital", value: referred.length, color: "bg-red-500", icon: "local_hospital" },
          ].map((s) => (
            <div
              key={s.label}
              className="p-5 bg-[var(--surface)] rounded-3xl border border-[var(--border)] flex items-center gap-4"
            >
              <div className={`w-12 h-12 rounded-2xl ${s.color} text-white flex items-center justify-center shrink-0`}>
                <MaterialIcon icon={s.icon} />
              </div>
              <div>
                <p className="text-2xl font-black text-[var(--t1)]">{s.value}</p>
                <p className="text-xs font-black uppercase tracking-widest text-[var(--t3)]">{s.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Records Table */}

        <div className={cardClassName + " overflow-hidden"}>
          <div className="p-5 border-b border-[var(--border)] bg-[var(--surface-container-low)]">
            <p className="text-xs font-black uppercase tracking-widest text-[var(--t3)]">Sick Bay Records</p>
          </div>
          {loading ? (
            <div className="p-8 text-center text-[var(--t3)] font-medium">Loading records…</div>
          ) : records.length === 0 ? (
            <div className="p-12 text-center">
              <MaterialIcon icon="medical_services" className="text-5xl text-[var(--t4)] mb-3" />
              <p className="font-bold text-[var(--t3)]">No health records yet</p>
              <p className="text-sm text-[var(--t4)] mt-1">Admitted students will appear here</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-[var(--border)]">
                    <th className="px-6 py-3 text-xs font-black uppercase tracking-widest text-[var(--t3)]">Student</th>
                    <th className="px-6 py-3 text-xs font-black uppercase tracking-widest text-[var(--t3)]">
                      Condition
                    </th>
                    <th className="px-6 py-3 text-xs font-black uppercase tracking-widest text-[var(--t3)]">
                      Severity
                    </th>
                    <th className="px-6 py-3 text-xs font-black uppercase tracking-widest text-[var(--t3)]">
                      Treatment
                    </th>
                    <th className="px-6 py-3 text-xs font-black uppercase tracking-widest text-[var(--t3)]">Status</th>
                    <th className="px-6 py-3 text-xs font-black uppercase tracking-widest text-[var(--t3)]">
                      Admitted
                    </th>
                    <th className="px-6 py-3 text-xs font-black uppercase tracking-widest text-[var(--t3)]">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {records.map((r) => (
                    <tr key={r.id} className="hover:bg-[var(--surface-container-low)] transition-colors">
                      <td className="px-6 py-4 font-bold text-[var(--t1)] text-sm">{r.student_name}</td>
                      <td className="px-6 py-4 text-sm text-[var(--t2)]">{r.condition}</td>
                      <td className="px-6 py-4">
                        <div
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-black uppercase tracking-wider ${SEVERITY_STYLES[r.severity].bg} ${SEVERITY_STYLES[r.severity].text}`}
                        >
                          <div className={`w-1.5 h-1.5 rounded-full ${SEVERITY_STYLES[r.severity].dot}`} />
                          {r.severity}
                        </div>
                      </td>
                      <td className="px-6 py-4 text-xs text-[var(--t3)] max-w-[200px] truncate">{r.treatment}</td>
                      <td className="px-6 py-4">
                        <span
                          className={`px-2.5 py-1 rounded-full text-xs font-black uppercase tracking-wider ${STATUS_BADGE[r.status]}`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-xs text-[var(--t3)] font-mono">
                        {new Date(r.admitted_at).toLocaleDateString("en-GB", {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex gap-2">
                          {canManageRecords && r.status === "admitted" && (
                            <>
                              <button
                                onClick={() => dischargeStudent(r.id, false)}
                                disabled={discharging === r.id}
                                className="px-3 py-1.5 text-xs font-black uppercase tracking-wider bg-emerald-50 text-emerald-700 rounded-xl hover:bg-emerald-100 transition-colors disabled:opacity-50"
                              >
                                Discharge
                              </button>
                              <button
                                onClick={() => dischargeStudent(r.id, true)}
                                disabled={discharging === r.id}
                                className="px-3 py-1.5 text-xs font-black uppercase tracking-wider bg-red-50 text-red-700 rounded-xl hover:bg-red-100 transition-colors disabled:opacity-50"
                              >
                                Refer
                              </button>
                            </>
                          )}
                          {canManageRecords && (
                            <>
                              <button
                                onClick={() => openEdit(r)}
                                title="Edit record"
                                className="p-1.5 hover:bg-blue-50 rounded-xl text-[var(--t4)] hover:text-blue-700 transition-colors"
                              >
                                <MaterialIcon icon="edit" style={{ fontSize: 16 }} />
                              </button>
                              <button
                                onClick={() => deleteRecord(r.id)}
                                disabled={deletingHealthId === r.id}
                                title="Delete record"
                                className="p-1.5 hover:bg-red-50 rounded-xl text-[var(--t4)] hover:text-red-700 disabled:opacity-50 transition-colors"
                              >
                                <MaterialIcon
                                  icon={deletingHealthId === r.id ? "hourglass_empty" : "delete"}
                                  style={{ fontSize: 16 }}
                                />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Edit Record Modal */}
        {editingRecord && (
          <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center overflow-y-auto p-3 sm:p-4">
            <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" aria-hidden="true" />
            <div className="relative bg-[var(--surface)] rounded-[40px] w-full max-w-md max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-2rem)] overflow-y-auto my-auto shadow-2xl p-8">
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-2xl font-black text-[var(--t1)]">Edit Record</h2>
                <button
                  onClick={() => setEditingRecord(null)}
                  className="p-2 hover:bg-[var(--surface-container)] rounded-xl"
                >
                  <MaterialIcon icon="close" className="text-[var(--t3)]" />
                </button>
              </div>
              <div className="space-y-5">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label
                      className="text-xs font-black uppercase tracking-widest text-[var(--t3)] block mb-2"
                      htmlFor="condition"
                    >
                      Condition
                    </label>
                    <input
                      id="condition"
                      value={editForm.condition}
                      onChange={(e) => setEditForm({ ...editForm, condition: e.target.value })}
                      className="w-full px-4 py-3 bg-[var(--surface-container-low)] border border-[var(--border)] rounded-2xl text-sm font-bold outline-none"
                    />
                  </div>
                  <div>
                    <label
                      className="text-xs font-black uppercase tracking-widest text-[var(--t3)] block mb-2"
                      htmlFor="severity"
                    >
                      Severity
                    </label>
                    <select
                      id="severity"
                      value={editForm.severity}
                      onChange={(e) => setEditForm({ ...editForm, severity: e.target.value as any })}
                      className="w-full px-4 py-3 bg-[var(--surface-container-low)] border border-[var(--border)] rounded-2xl text-sm font-bold outline-none"
                    >
                      <option value="mild">Mild</option>
                      <option value="moderate">Moderate</option>
                      <option value="severe">Severe</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label
                    className="text-xs font-black uppercase tracking-widest text-[var(--t3)] block mb-2"
                    htmlFor="status"
                  >
                    Status
                  </label>
                  <select
                    id="status"
                    value={editForm.status}
                    onChange={(e) => setEditForm({ ...editForm, status: e.target.value as any })}
                    className="w-full px-4 py-3 bg-[var(--surface-container-low)] border border-[var(--border)] rounded-2xl text-sm font-bold outline-none"
                  >
                    <option value="admitted">Admitted</option>
                    <option value="discharged">Discharged</option>
                    <option value="referred">Referred</option>
                  </select>
                </div>
                <div>
                  <label
                    className="text-xs font-black uppercase tracking-widest text-[var(--t3)] block mb-2"
                    htmlFor="treatment"
                  >
                    Treatment
                  </label>
                  <textarea
                    id="treatment"
                    value={editForm.treatment}
                    onChange={(e) => setEditForm({ ...editForm, treatment: e.target.value })}
                    rows={2}
                    className="w-full px-4 py-3 bg-[var(--surface-container-low)] border border-[var(--border)] rounded-2xl text-sm font-bold outline-none resize-none"
                  />
                </div>
                <div className="flex gap-3">
                  <button
                    onClick={() => setEditingRecord(null)}
                    className="flex-1 py-3 border border-[var(--border)] rounded-2xl font-black text-[var(--t2)] hover:bg-[var(--surface-container-low)]"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleEditSave}
                    disabled={editSaving || Boolean(editValidationError)}
                    className="flex-1 py-3 bg-blue-500 text-white rounded-2xl font-black disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {editSaving ? (
                      <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <>
                        <MaterialIcon icon="save" /> Save Changes
                      </>
                    )}
                  </button>
                </div>
                {editValidationError && <p className="text-sm text-[var(--t3)]">{editValidationError}</p>}
              </div>
            </div>
          </div>
        )}

        {/* Admit Modal */}
        {showAdd && (
          <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center overflow-y-auto p-3 sm:p-4">
            <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" aria-hidden="true" />
            <div className="relative bg-[var(--surface)] rounded-[40px] w-full max-w-lg max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-2rem)] overflow-y-auto my-auto shadow-2xl overflow-hidden">
              <div className="p-8">
                <div className="flex justify-between items-center mb-8">
                  <div>
                    <h2 className="text-2xl font-black text-[var(--t1)]">Admit Student</h2>
                    <p className="text-sm text-[var(--t3)] font-medium">Log a new sick bay admission</p>
                  </div>
                  <button
                    onClick={() => setShowAdd(false)}
                    className="p-2 hover:bg-[var(--surface-container)] rounded-xl"
                  >
                    <MaterialIcon icon="close" className="text-[var(--t3)]" />
                  </button>
                </div>

                <div className="space-y-5">
                  <div className="relative">
                    <label
                      className="text-xs font-black uppercase tracking-widest text-[var(--t3)] block mb-2"
                      htmlFor="student"
                    >
                      Student
                    </label>
                    <input
                      id="student"
                      value={studentSearch}
                      onChange={(e) => searchStudents(e.target.value)}
                      placeholder="Search student name..."
                      className="w-full px-4 py-3 bg-[var(--surface-container-low)] border border-[var(--border)] rounded-2xl text-sm font-bold outline-none"
                    />
                    {students.length > 0 && (
                      <div className="absolute top-full mt-1 left-0 right-0 bg-[var(--surface)] rounded-2xl border border-[var(--border)] shadow-xl z-10 overflow-hidden">
                        {students.map((s) => (
                          <button
                            key={s.id}
                            onClick={() => {
                              setForm({ ...form, student_id: s.id, student_name: `${s.first_name} ${s.last_name}` });
                              setStudentSearch(`${s.first_name} ${s.last_name}`);
                              setStudents([]);
                            }}
                            className="w-full text-left px-4 py-3 hover:bg-[var(--surface-container-low)] text-sm font-bold text-[var(--t1)]"
                          >
                            {s.first_name} {s.last_name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label
                        className="text-xs font-black uppercase tracking-widest text-[var(--t3)] block mb-2"
                        htmlFor="condition-2"
                      >
                        Condition
                      </label>
                      <input
                        id="condition-2"
                        value={form.condition}
                        onChange={(e) => setForm({ ...form, condition: e.target.value })}
                        placeholder="e.g. Malaria"
                        className="w-full px-4 py-3 bg-[var(--surface-container-low)] border border-[var(--border)] rounded-2xl text-sm font-bold outline-none"
                      />
                    </div>
                    <div>
                      <label
                        className="text-xs font-black uppercase tracking-widest text-[var(--t3)] block mb-2"
                        htmlFor="severity-2"
                      >
                        Severity
                      </label>
                      <select
                        id="severity-2"
                        value={form.severity}
                        onChange={(e) => setForm({ ...form, severity: e.target.value as any })}
                        className="w-full px-4 py-3 bg-[var(--surface-container-low)] border border-[var(--border)] rounded-2xl text-sm font-bold outline-none"
                      >
                        <option value="mild">Mild</option>
                        <option value="moderate">Moderate</option>
                        <option value="severe">Severe</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      className="text-xs font-black uppercase tracking-widest text-[var(--t3)] block mb-2"
                      htmlFor="treatment-given"
                    >
                      Treatment Given
                    </label>
                    <textarea
                      id="treatment-given"
                      value={form.treatment}
                      onChange={(e) => setForm({ ...form, treatment: e.target.value })}
                      rows={2}
                      placeholder="e.g. Paracetamol, rest..."
                      className="w-full px-4 py-3 bg-[var(--surface-container-low)] border border-[var(--border)] rounded-2xl text-sm font-bold outline-none resize-none"
                    />
                  </div>

                  <button
                    onClick={admitStudent}
                    disabled={saving || Boolean(admitValidationError)}
                    className="w-full py-4 bg-red-500 text-white rounded-[28px] font-black uppercase tracking-widest hover:scale-[1.02] transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {saving ? (
                      <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <>
                        <MaterialIcon icon="emergency" />
                        Admit to Sick Bay
                      </>
                    )}
                  </button>
                  {admitValidationError && <p className="text-sm text-[var(--t3)]">{admitValidationError}</p>}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false);
          pendingAction?.();
        }}
        title="Delete Health Record"
        message="Delete this health record? This cannot be undone."
        variant="danger"
      />
    </PageErrorBoundary>
  );
}
