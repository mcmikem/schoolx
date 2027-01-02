"use client";
import { useState } from "react";
import MaterialIcon from "@/components/MaterialIcon";
import { PageErrorBoundary } from "@/components/PageErrorBoundary";
import { useToast } from "@/components/Toast";
import { Card, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/index";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAcademic } from "@/lib/academic-context";
import { useAuth } from "@/lib/auth-context";
import { useClasses } from "@/lib/hooks";
import { useOfflineClassStudents, useOfflinePromotionHistory } from "@/lib/offline-hooks";
import { loadCarriedBalances, saveCarriedBalances } from "@/lib/rollover-fees";
import { supabase } from "@/lib/supabase";

interface PromotionRecord {
  id: string;
  student_name: string;
  from_class: string;
  to_class: string;
  promotion_type: "promoted" | "repeating" | "demoted";
  created_at: string;
}

export default function PromotionPage() {
  const { school } = useAuth();
  const { academicYear } = useAcademic();
  const toast = useToast();
  const { classes } = useClasses(school?.id);
  const [selectedClass, setSelectedClass] = useState("");
  // Offline-aware students in selected class
  const {
    data: students = [],
    loading: studentsLoading,
    error: studentsError,
    refetch: refetchStudents,
  } = useOfflineClassStudents(school?.id, selectedClass);
  const [selectedStudents, setSelectedStudents] = useState<Set<string>>(new Set());
  const [targetClass, setTargetClass] = useState("");
  const [promotionType, setPromotionType] = useState<"promoted" | "repeating" | "demoted">("promoted");
  const [promoting, setPromoting] = useState(false);
  // Offline-aware promotion history
  const {
    data: history = [],
    loading: historyLoading,
    error: historyError,
    refetch: refetchHistory,
  } = useOfflinePromotionHistory(school?.id);
  const [loadingStudents, setLoadingStudents] = useState(false);

  // Offline hooks handle fetching students and history

  const toggleStudent = (id: string) => {
    setSelectedStudents((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selectedStudents.size === students.length) setSelectedStudents(new Set());
    else setSelectedStudents(new Set(students.map((s) => s.id)));
  };

  const handlePromotion = async () => {
    if (!targetClass || selectedStudents.size === 0 || !school?.id) return;
    setPromoting(true);

    const fromClassName = classes.find((c) => c.id === selectedClass)?.name || selectedClass;
    const toClassName = classes.find((c) => c.id === targetClass)?.name || targetClass;

    // Worked out before the move, while the old class is still on record.
    try {
      const ids = Array.from(selectedStudents);
      await saveCarriedBalances(school.id, await loadCarriedBalances(school.id, { [targetClass]: ids }, academicYear));
    } catch {
      toast.error("Could not carry the fee balances, so nobody was moved. Please try again.");
      setPromoting(false);
      return;
    }

    // Update class_id for all selected students
    const { error: updateError } = await supabase
      .from("students")
      .update({ class_id: targetClass })
      .in("id", Array.from(selectedStudents))
      .eq("school_id", school.id);

    if (updateError) {
      toast.error("Failed to promote students: " + updateError.message);
      setPromoting(false);
      return;
    }

    // Log promotion history
    const historyRows = students
      .filter((s) => selectedStudents.has(s.id))
      .map((s) => ({
        school_id: school.id,
        student_id: s.id,
        student_name: `${s.first_name} ${s.last_name}`,
        from_class: fromClassName,
        to_class: toClassName,
        promotion_type: promotionType,
      }));

    const { withTimeout: wtPromo, timeoutFallback } = await import("@/lib/hooks/utils");
    const promoResult = await wtPromo(supabase.from("promotion_history").insert(historyRows), 15000, timeoutFallback());
    const promoError = promoResult?.error;
    if (promoError) toast.error("Pupils moved, but the history entry was not saved");

    toast.success(`${selectedStudents.size} student(s) ${promotionType} successfully`);
    setSelectedStudents(new Set());
    setTargetClass("");
    refetchHistory();
    refetchStudents();
    setPromoting(false);
  };

  const PROMO_COLORS: Record<string, string> = {
    promoted: "bg-emerald-50 text-emerald-700",
    repeating: "bg-amber-50 text-amber-700",
    demoted: "bg-red-50 text-red-700",
  };

  return (
    <PageErrorBoundary>
      <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-8 animate-in fade-in duration-500">
        <PageHeader
          title="Student Promotion"
          subtitle="Move students to the next class or mark as repeating"
          variant="premium"
        />

        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <Card>
              <CardBody className="space-y-4 bg-[var(--surface)]">
                <h2 className="font-semibold text-[var(--on-surface)]">Select Class to Promote From</h2>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label
                      className="mb-2 block text-xs font-bold uppercase tracking-widest text-[var(--on-surface-variant)]"
                      htmlFor="from-class"
                    >
                      From Class
                    </label>
                    <select
                      id="from-class"
                      value={selectedClass}
                      onChange={(e) => {
                        setSelectedClass(e.target.value);
                        setSelectedStudents(new Set());
                      }}
                      className="select w-full"
                    >
                      <option value="">Select class...</option>
                      {classes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      className="mb-2 block text-xs font-bold uppercase tracking-widest text-[var(--on-surface-variant)]"
                      htmlFor="to-class"
                    >
                      To Class
                    </label>
                    <select
                      id="to-class"
                      value={targetClass}
                      onChange={(e) => setTargetClass(e.target.value)}
                      className="select w-full"
                    >
                      <option value="">Select target class...</option>
                      {classes
                        .filter((c) => c.id !== selectedClass)
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="mb-2 block text-xs font-bold uppercase tracking-widest text-[var(--on-surface-variant)]">
                    Promotion Type
                  </label>
                  <div className="flex gap-3">
                    {(["promoted", "repeating", "demoted"] as const).map((t) => (
                      <button
                        key={t}
                        onClick={() => setPromotionType(t)}
                        className={`rounded-full border px-4 py-2 text-xs font-semibold uppercase tracking-[0.1em] transition-all capitalize ${promotionType === t ? "border-transparent bg-[var(--primary)] text-[var(--on-primary)] shadow-[0_10px_20px_rgba(0,92,230,0.2)]" : "border-[var(--border)] bg-[var(--surface)] text-[var(--on-surface-variant)] hover:bg-[var(--surface-container-low)]"}`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              </CardBody>
            </Card>

            {selectedClass && (
              <Card>
                <CardBody className="bg-[var(--surface)]">
                  <div className="flex justify-between items-center mb-4">
                    <h2 className="font-semibold text-[var(--on-surface)]">
                      Students {loadingStudents ? "…" : `(${students.length})`}
                    </h2>
                    {students.length > 0 && (
                      <button
                        onClick={toggleAll}
                        className="text-xs font-semibold text-[var(--primary)] hover:underline"
                      >
                        {selectedStudents.size === students.length ? "Deselect All" : "Select All"}
                      </button>
                    )}
                  </div>
                  {loadingStudents ? (
                    <div className="text-center py-6 text-[var(--on-surface-variant)]">Loading students…</div>
                  ) : students.length === 0 ? (
                    <div className="text-center py-6 text-[var(--on-surface-variant)]">No students in this class</div>
                  ) : (
                    <div className="space-y-2 max-h-80 overflow-y-auto">
                      {students.map((s) => (
                        <label
                          key={s.id}
                          className={`cursor-pointer rounded-[18px] border p-3 transition-colors flex items-center gap-3 ${selectedStudents.has(s.id) ? "border-[var(--primary)]/30 bg-[var(--primary)]/10" : "border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-container-low)]"}`}
                        >
                          <input
                            type="checkbox"
                            checked={selectedStudents.has(s.id)}
                            onChange={() => toggleStudent(s.id)}
                            className="rounded"
                          />
                          <div>
                            <p className="text-sm font-semibold text-[var(--on-surface)]">
                              {s.first_name} {s.last_name}
                            </p>
                            <p className="text-xs text-[var(--on-surface-variant)]">{s.student_number}</p>
                          </div>
                        </label>
                      ))}
                    </div>
                  )}
                </CardBody>
              </Card>
            )}

            {selectedStudents.size > 0 && targetClass && (
              <Button onClick={handlePromotion} loading={promoting} className="w-full">
                <MaterialIcon icon="upgrade" />
                {promotionType === "promoted"
                  ? "Promote"
                  : promotionType === "repeating"
                    ? "Mark as Repeating"
                    : "Demote"}{" "}
                {selectedStudents.size} Student(s)
              </Button>
            )}
          </div>

          <div>
            <Card>
              <CardBody className="bg-[var(--surface)]">
                <h2 className="mb-4 font-semibold text-[var(--on-surface)]">Promotion History</h2>
                {history.length === 0 ? (
                  <p className="text-sm text-[var(--on-surface-variant)] text-center py-6">No promotions yet</p>
                ) : (
                  <div className="space-y-3 max-h-[500px] overflow-y-auto">
                    {history.map((h) => (
                      <div
                        key={h.id}
                        className="rounded-[18px] border border-[var(--border)] bg-[var(--surface-container-low)] p-3"
                      >
                        <p className="text-sm font-semibold text-[var(--on-surface)]">{h.student_name}</p>
                        <p className="text-xs text-[var(--on-surface-variant)]">
                          {h.from_class} → {h.to_class}
                        </p>
                        <div className="flex items-center justify-between mt-1">
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-black uppercase tracking-wider ${PROMO_COLORS[h.promotion_type]}`}
                          >
                            {h.promotion_type}
                          </span>
                          <span className="text-xs text-[var(--on-surface-variant)]">
                            {new Date(h.created_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardBody>
            </Card>
          </div>
        </div>
      </div>
    </PageErrorBoundary>
  );
}
