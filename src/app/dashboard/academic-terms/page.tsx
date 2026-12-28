"use client";

import { PageErrorBoundary } from "@/components/PageErrorBoundary";
import { useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/lib/supabase";
import { useOfflineAcademicTerms } from "@/lib/offline-hooks";
import { useToast } from "@/components/Toast";
import MaterialIcon from "@/components/MaterialIcon";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button, Badge, Select } from "@/components/ui/index";
import { Modal } from "@/components/ui/Modal";
import { getErrorMessage } from "@/lib/validation";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { buildUgandaAcademicTerms } from "@/lib/uganda-school-calendar";

interface AcademicTerm {
  id: string;
  name: string;
  code: string;
  start_date: string;
  end_date: string;
  term_number: number;
  academic_year: string;
  is_active: boolean;
  is_current: boolean;
}

export default function AcademicTermsPage() {
  const { school, user } = useAuth();
  const toast = useToast();
  const { data: terms = [], loading, error: termsError, refetch: refetchTerms } = useOfflineAcademicTerms(school?.id);
  const [showModal, setShowModal] = useState(false);
  const [editingTerm, setEditingTerm] = useState<AcademicTerm | null>(null);
  const canManageTerms = ["super_admin", "school_admin", "admin", "headmaster"].includes(user?.role || "");

  const [formData, setFormData] = useState({
    name: "",
    code: "",
    start_date: "",
    end_date: "",
    term_number: 1,
    academic_year: new Date().getFullYear().toString(),
    is_active: true,
  });
  const termValidationError =
    !formData.name.trim() || !formData.code.trim()
      ? "Add both term name and code to continue."
      : !formData.start_date || !formData.end_date
        ? "Select both start and end dates."
        : formData.end_date < formData.start_date
          ? "End date cannot be earlier than the start date."
          : "";
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const [generateConfirmOpen, setGenerateConfirmOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [existingTermsCount, setExistingTermsCount] = useState(0);

  const handleSubmit = async () => {
    if (!school?.id || !canManageTerms) return;
    if (termValidationError) {
      toast.error(termValidationError);
      return;
    }

    const payload = {
      school_id: school.id,
      ...formData,
      name: formData.name.trim(),
      code: formData.code.trim(),
      term_number: parseInt(formData.term_number.toString()),
    };

    if (editingTerm) {
      const { error } = await supabase.from("academic_terms").update(payload).eq("id", editingTerm.id);

      if (error) {
        toast.error(getErrorMessage(error, "Failed to update term"));
      } else {
        toast.success("Term updated");
        setShowModal(false);
        refetchTerms();
      }
    } else {
      const { withTimeout, timeoutFallback } = await import("@/lib/hooks/utils");
      const termResult = await withTimeout(supabase.from("academic_terms").insert(payload), 15000, timeoutFallback());
      const error = termResult?.error;

      if (error) {
        toast.error(getErrorMessage(error, "Failed to create term"));
      } else {
        toast.success("Term created");
        setShowModal(false);
        refetchTerms();
      }
    }
  };

  const setCurrentTerm = async (termId: string) => {
    if (!canManageTerms) return;
    const { error } = await supabase.rpc("set_current_term", {
      p_term_id: termId,
    });
    if (error) {
      toast.error(getErrorMessage(error, "Failed to set current term"));
    } else {
      toast.success("Current term updated");
      refetchTerms();
    }
  };

  const deleteTerm = async (termId: string) => {
    if (!canManageTerms) return;
    setPendingAction(() => async () => {
      const { withTimeout, timeoutFallback } = await import("@/lib/hooks/utils");
      const termDelResult = await withTimeout(
        supabase.from("academic_terms").delete().eq("id", termId),
        15000,
        timeoutFallback(),
      );
      const error = termDelResult?.error;
      if (error) {
        toast.error(getErrorMessage(error, "Failed to delete term"));
      } else {
        toast.success("Term deleted");
        refetchTerms();
      }
    });
    setConfirmOpen(true);
  };

  const handleGenerateUgandaCalendar = async () => {
    if (!school?.id || !canManageTerms) return;

    const { data: existing, error: fetchError } = await supabase
      .from("academic_terms")
      .select("id")
      .eq("school_id", school.id)
      .eq("academic_year", selectedYear);

    if (fetchError) {
      toast.error(getErrorMessage(fetchError, "Failed to check existing terms"));
      return;
    }

    setExistingTermsCount(existing?.length || 0);
    setGenerateConfirmOpen(true);
  };

  const confirmGenerateUgandaCalendar = async () => {
    if (!school?.id || !canManageTerms) return;
    setGenerateConfirmOpen(false);
    setGenerating(true);

    const terms = buildUgandaAcademicTerms(school.id, selectedYear).map((t) => ({
      ...t,
      name: `${t.name} ${selectedYear}`,
      is_current: false,
    }));

    const { withTimeout, timeoutFallback } = await import("@/lib/hooks/utils");
    const result = await withTimeout(supabase.from("academic_terms").insert(terms), 15000, timeoutFallback());
    const error = result?.error;
    setGenerating(false);
    if (error) {
      toast.error(getErrorMessage(error, "Failed to generate terms"));
    } else {
      toast.success(`${terms.length} Uganda term${terms.length !== 1 ? "s" : ""} created for ${selectedYear}`);
      refetchTerms();
    }
  };

  const currentYear = new Date().getFullYear();
  const yearOptions = [
    { value: currentYear.toString(), label: `${currentYear} (Current)` },
    { value: (currentYear + 1).toString(), label: `${currentYear + 1} (Next Year)` },
    { value: (currentYear + 2).toString(), label: `${currentYear + 2}` },
  ];
  const [selectedYear, setSelectedYear] = useState(currentYear.toString());

  const openModal = (term?: AcademicTerm) => {
    if (term) {
      setEditingTerm(term);
      setFormData({
        name: term.name,
        code: term.code,
        start_date: term.start_date,
        end_date: term.end_date,
        term_number: term.term_number,
        academic_year: term.academic_year,
        is_active: term.is_active,
      });
    } else {
      setEditingTerm(null);
      setFormData({
        name: "",
        code: "",
        start_date: "",
        end_date: "",
        term_number: 1,
        academic_year: new Date().getFullYear().toString(),
        is_active: true,
      });
    }
    setShowModal(true);
  };

  const groupedTerms = terms.reduce(
    (acc, term) => {
      if (!acc[term.academic_year]) acc[term.academic_year] = [];
      acc[term.academic_year].push(term);
      return acc;
    },
    {} as Record<string, AcademicTerm[]>,
  );

  const generateMessage =
    existingTermsCount > 0
      ? `Academic year ${selectedYear} already has ${existingTermsCount} term(s). Generating will create duplicates. Are you sure you want to continue?`
      : `This will create standard Uganda term dates (Term 1, 2, 3) for ${selectedYear}. The terms will be set as inactive — you can mark the current term manually after generation.`;

  return (
    <PageErrorBoundary>
      <>
        <PageHeader
          title="Academic Terms"
          subtitle="Manage school terms and semesters"
          actions={
            canManageTerms ? (
              <div className="flex items-center gap-2">
                <Select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(e.target.value)}
                  options={yearOptions}
                  className="w-36"
                />
                <Button
                  onClick={handleGenerateUgandaCalendar}
                  icon={<MaterialIcon icon="auto_fix_high" />}
                  variant="secondary"
                  loading={generating}
                >
                  Generate Uganda Term Calendar
                </Button>
                <Button onClick={() => openModal()} icon={<MaterialIcon icon="add" />}>
                  Add Term
                </Button>
              </div>
            ) : undefined
          }
        />

        {!canManageTerms && (
          <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            Uganda term dates are preloaded. Only the headteacher can tweak the school calendar from this page.
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center p-8">
            <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : terms.length === 0 ? (
          <div className="text-center py-12">
            <MaterialIcon icon="calendar_today" className="text-5xl text-[var(--t4)] mx-auto mb-4" />
            <h3 className="text-lg font-medium text-[var(--t2)]">No terms configured</h3>
            <p className="text-[var(--t3)] mt-1 mb-4">Add your first academic term to get started</p>
            {canManageTerms && (
              <div className="flex items-center justify-center gap-3">
                <Select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(e.target.value)}
                  options={yearOptions}
                  className="w-40"
                />
                <Button
                  onClick={handleGenerateUgandaCalendar}
                  icon={<MaterialIcon icon="auto_fix_high" />}
                  loading={generating}
                >
                  Generate Uganda Term Calendar
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            {(Object.entries(groupedTerms) as [string, AcademicTerm[]][]).map(([year, yearTerms]) => (
              <div key={year} className="bg-[var(--surface)] rounded-2xl border border-[var(--border)] overflow-hidden">
                <div className="px-6 py-4 bg-[var(--surface-container-low)] border-b border-[var(--border)]">
                  <h3 className="font-semibold text-[var(--t1)]">Academic Year {year}</h3>
                </div>
                <div className="divide-y divide-[var(--border)]">
                  {yearTerms.map((term) => (
                    <div
                      key={term.id}
                      className="p-4 flex items-center justify-between hover:bg-[var(--surface-container-low)]"
                    >
                      <div className="flex items-center gap-4">
                        <div
                          className={`w-12 h-12 rounded-xl flex items-center justify-center font-bold ${
                            term.is_current
                              ? "bg-green-100 text-green-700"
                              : "bg-[var(--surface-container-low)] text-[var(--t3)]"
                          }`}
                        >
                          T{term.term_number}
                        </div>
                        <div>
                          <div className="font-medium text-[var(--t1)]">{term.name}</div>
                          <div className="text-sm text-[var(--t3)]">
                            {new Date(`${term.start_date}T00:00:00`).toLocaleDateString("en-UG", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            })}{" "}
                            -{" "}
                            {new Date(`${term.end_date}T00:00:00`).toLocaleDateString("en-UG", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            })}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {term.is_current && <Badge variant="success">Current</Badge>}
                        {!term.is_active && <Badge variant="default">Inactive</Badge>}
                        <button
                          onClick={() => !term.is_current && setCurrentTerm(term.id)}
                          className={`p-2 rounded-lg ${term.is_current || !canManageTerms ? "text-[var(--t4)] cursor-not-allowed" : "text-blue-700 hover:bg-blue-50"}`}
                          disabled={term.is_current || !canManageTerms}
                          title="Set as current term"
                        >
                          <MaterialIcon icon="star" />
                        </button>
                        <button
                          onClick={() => openModal(term)}
                          className={`p-2 rounded-lg ${canManageTerms ? "text-[var(--t3)] hover:bg-[var(--surface-container-low)]" : "text-[var(--t4)] cursor-not-allowed"}`}
                          disabled={!canManageTerms}
                        >
                          <MaterialIcon icon="edit" />
                        </button>
                        <button
                          onClick={() => deleteTerm(term.id)}
                          className={`p-2 rounded-lg ${canManageTerms ? "text-red-700 hover:bg-red-50" : "text-[var(--t4)] cursor-not-allowed"}`}
                          disabled={!canManageTerms}
                        >
                          <MaterialIcon icon="delete" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        <Modal
          isOpen={showModal}
          onClose={() => setShowModal(false)}
          title={editingTerm ? "Edit Term" : "Add Term"}
          size="lg"
        >
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-[var(--t2)] mb-1" htmlFor="name">
                  Name
                </label>
                <input
                  id="name"
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-4 py-2 border border-[var(--border)] rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  placeholder="e.g., Term 1"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-[var(--t2)] mb-1" htmlFor="code">
                  Code
                </label>
                <input
                  id="code"
                  type="text"
                  value={formData.code}
                  onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                  className="w-full px-4 py-2 border border-[var(--border)] rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  placeholder="e.g., T1"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-[var(--t2)] mb-1" htmlFor="start-date">
                  Start Date
                </label>
                <input
                  id="start-date"
                  type="date"
                  value={formData.start_date}
                  onChange={(e) => setFormData({ ...formData, start_date: e.target.value })}
                  className="w-full px-4 py-2 border border-[var(--border)] rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-[var(--t2)] mb-1" htmlFor="end-date">
                  End Date
                </label>
                <input
                  id="end-date"
                  type="date"
                  value={formData.end_date}
                  onChange={(e) => setFormData({ ...formData, end_date: e.target.value })}
                  className="w-full px-4 py-2 border border-[var(--border)] rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-[var(--t2)] mb-1" htmlFor="term-number">
                  Term Number
                </label>
                <select
                  id="term-number"
                  value={formData.term_number}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      term_number: parseInt(e.target.value),
                    })
                  }
                  className="w-full px-4 py-2 border border-[var(--border)] rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                >
                  {[1, 2, 3, 4].map((n) => (
                    <option key={n} value={n}>
                      Term {n}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-[var(--t2)] mb-1" htmlFor="academic-year">
                  Academic Year
                </label>
                <input
                  id="academic-year"
                  type="text"
                  value={formData.academic_year}
                  onChange={(e) => setFormData({ ...formData, academic_year: e.target.value })}
                  className="w-full px-4 py-2 border border-[var(--border)] rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  placeholder="2024"
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="is_active"
                checked={formData.is_active}
                onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                className="w-4 h-4 text-blue-600 rounded"
              />
              <label htmlFor="is_active" className="text-sm text-[var(--t2)]">
                Active
              </label>
            </div>
            <div className="flex justify-end gap-3 pt-4">
              <Button variant="secondary" onClick={() => setShowModal(false)}>
                Cancel
              </Button>
              <Button onClick={handleSubmit} disabled={Boolean(termValidationError)}>
                {editingTerm ? "Update" : "Create"}
              </Button>
            </div>
            {termValidationError && <p className="text-sm text-[var(--t3)]">{termValidationError}</p>}
          </div>
        </Modal>

        <ConfirmDialog
          isOpen={confirmOpen}
          onClose={() => setConfirmOpen(false)}
          onConfirm={() => {
            setConfirmOpen(false);
            pendingAction?.();
          }}
          title="Delete Term"
          message="Delete this term?"
          variant="danger"
        />

        <ConfirmDialog
          isOpen={generateConfirmOpen}
          onClose={() => setGenerateConfirmOpen(false)}
          onConfirm={confirmGenerateUgandaCalendar}
          title="Generate Uganda Term Calendar"
          message={generateMessage}
          variant={existingTermsCount > 0 ? "warning" : "info"}
          confirmLabel="Generate"
          loading={generating}
        />
      </>
    </PageErrorBoundary>
  );
}
