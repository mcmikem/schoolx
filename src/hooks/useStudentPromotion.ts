import { useCallback, useState } from "react";
import { DEMO_CLASSES } from "@/lib/demo-data";
import type { StudentWithClass } from "@/lib/hooks/students";
import { timeoutFallback, withTimeout } from "@/lib/hooks/utils";
import { parseClassName } from "@/lib/rollover";
import { loadCarriedBalances, saveCarriedBalances } from "@/lib/rollover-fees";
import { supabase } from "@/lib/supabase";
import type { CreateStudentInput } from "@/types";

export type StudentAction = "promote" | "repeat" | "demote" | "skip";
export interface StudentActionMap {
  [studentId: string]: {
    action: StudentAction;
    targetClassId?: string;
    reason?: string;
  };
}

interface ClassData {
  id: string;
  name: string;
  level: string;
}

interface PromotionStudent {
  id: string;
  first_name: string;
  last_name: string;
  gender: string;
  status: string;
  class_id: string;
  repeating?: boolean;
  classes?: { id: string; name: string; level: string };
}

export function useStudentPromotion(
  schoolId: string | undefined,
  students: StudentWithClass[],
  isDemo: boolean,
  updateStudent: (id: string, data: Partial<CreateStudentInput>) => Promise<unknown>,
  toast: { success: (msg: string) => void; error: (msg: string) => void },
  academicYear: string,
  user?: { id?: string; full_name?: string } | null,
) {
  const [promotionClasses, setPromotionClasses] = useState<ClassData[]>([]);
  const [fromClass, setFromClass] = useState("");
  const [toClass, setToClass] = useState("");
  const [promotionStudents, setPromotionStudents] = useState<PromotionStudent[]>([]);
  const [selectedStudents, setSelectedStudents] = useState<Set<string>>(new Set());
  const [studentActions, setStudentActions] = useState<StudentActionMap>({});
  const [promotionLoading, setPromotionLoading] = useState(false);
  const [promoting, setPromoting] = useState(false);
  const [promotionHistory, setPromotionHistory] = useState<any[]>([]);
  const [showDemoteModal, setShowDemoteModal] = useState<string | null>(null);
  const [demoteReason, setDemoteReason] = useState("");
  const [demoteClass, setDemoteClass] = useState("");

  const fetchPromotionClasses = useCallback(async () => {
    if (!schoolId) return;
    if (isDemo) {
      setPromotionClasses(DEMO_CLASSES);
      return;
    }
    const { data } = await supabase
      .from("classes")
      .select("*")
      .eq("school_id", schoolId)
      .order("level", { ascending: true });
    setPromotionClasses(data || []);
  }, [schoolId, isDemo]);

  const fetchPromotionStudents = useCallback(async () => {
    if (!schoolId || !fromClass) {
      setPromotionStudents([]);
      setSelectedStudents(new Set());
      setStudentActions({});
      return;
    }
    setPromotionLoading(true);
    if (isDemo) {
      const classStudents = students.filter((s) => s.class_id === fromClass);
      setPromotionStudents(classStudents);
      setSelectedStudents(new Set(classStudents.map((s) => s.id)));
      const defaultActions: StudentActionMap = {};
      classStudents.forEach((s) => {
        defaultActions[s.id] = { action: "promote" };
      });
      setStudentActions(defaultActions);
      setPromotionLoading(false);
      return;
    }
    const { data } = await supabase
      .from("students")
      .select("*, classes(*)")
      .eq("school_id", schoolId)
      .eq("class_id", fromClass)
      .eq("status", "active")
      .order("first_name");
    setPromotionStudents(data || []);
    setSelectedStudents(new Set(data?.map((s) => s.id) || []));
    const defaultActions: StudentActionMap = {};
    data?.forEach((s) => {
      defaultActions[s.id] = { action: "promote" };
    });
    setStudentActions(defaultActions);
    setPromotionLoading(false);
  }, [schoolId, fromClass, isDemo, students]);

  const fetchPromotionHistory = useCallback(async () => {
    if (!schoolId) return;
    if (isDemo) {
      setPromotionHistory([
        {
          id: "demo-h1",
          from_classes: { name: "P.4" },
          to_classes: { name: "P.5" },
          academic_year: academicYear,
          promotion_type: "promoted",
          promoted_at: new Date().toISOString(),
          users: { full_name: user?.full_name || "Admin" },
          student_count: 32,
        },
      ]);
      return;
    }
    const { data } = await supabase
      .from("student_promotions")
      // The joins are named from_class_id / to_class_id / promoted_by, so
      // "from_classes" and "to_classes" are not relationships this table has and
      // PostgREST answered PGRST200. The aliases keep the keys the panel reads.
      // students has first_name and last_name, not full_name.
      .select(
        "*, students!student_id(first_name, last_name), from_classes:classes!from_class_id(name), to_classes:classes!to_class_id(name), users:users!promoted_by(full_name)",
      )
      .eq("school_id", schoolId)
      .order("promoted_at", { ascending: false })
      .limit(20);
    setPromotionHistory(data || []);
  }, [schoolId, isDemo, academicYear, user?.full_name]);

  const toggleStudent = (id: string) => {
    const newSelected = new Set(selectedStudents);
    if (newSelected.has(id)) {
      newSelected.delete(id);
      setStudentActions((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    } else {
      newSelected.add(id);
      setStudentActions((prev) => ({ ...prev, [id]: { action: "promote" } }));
    }
    setSelectedStudents(newSelected);
  };

  const toggleAll = () => {
    if (selectedStudents.size === promotionStudents.length) {
      setSelectedStudents(new Set());
      setStudentActions({});
    } else {
      const newSet = new Set(promotionStudents.map((s) => s.id));
      const newActions: StudentActionMap = {};
      promotionStudents.forEach((s) => {
        newActions[s.id] = { action: "promote" };
      });
      setSelectedStudents(newSet);
      setStudentActions(newActions);
    }
  };

  const setAction = (studentId: string, action: StudentAction) => {
    if (action === "demote") {
      setShowDemoteModal(studentId);
      return;
    }
    setStudentActions((prev) => ({
      ...prev,
      [studentId]: {
        ...prev[studentId],
        action,
        targetClassId: undefined,
        reason: undefined,
      },
    }));
  };

  const confirmDemote = () => {
    if (!showDemoteModal || !demoteClass) {
      toast.error("Please select a class to demote to");
      return;
    }
    setStudentActions((prev) => ({
      ...prev,
      [showDemoteModal]: {
        action: "demote",
        targetClassId: demoteClass,
        reason: demoteReason,
      },
    }));
    setShowDemoteModal(null);
    setDemoteReason("");
    setDemoteClass("");
  };

  const processPromotions = async () => {
    const selectedArray = Array.from(selectedStudents);
    if (selectedArray.length === 0) {
      toast.error("No students selected");
      return;
    }
    const promoteStudents = selectedArray.filter((id) => studentActions[id]?.action === "promote");
    if (promoteStudents.length > 0 && !toClass) {
      toast.error("Please select a target class for promoted students");
      return;
    }
    setPromoting(true);
    try {
      // The history row points at the app's user record, not the sign-in id.
      const user_id = user?.id ?? null;

      // Fee balances are worked out before anyone moves, while the old class is on record.
      if (!isDemo && schoolId) {
        const moves: Record<string, string[]> = {};
        for (const id of selectedArray) {
          const chosen = studentActions[id];
          const target =
            chosen?.action === "promote" ? toClass : chosen?.action === "demote" ? chosen.targetClassId : undefined;
          if (target) moves[target] = [...(moves[target] ?? []), id];
        }
        await saveCarriedBalances(schoolId, await loadCarriedBalances(schoolId, moves, academicYear));
      }

      let promoted = 0,
        repeating = 0,
        demoted = 0;

      for (const studentId of selectedArray) {
        const actionData = studentActions[studentId];
        if (!actionData) continue;
        const action = actionData.action;

        if (isDemo) {
          if (action === "promote") {
            await updateStudent(studentId, { class_id: toClass });
            promoted++;
          } else if (action === "repeat") {
            await updateStudent(studentId, { repeating: true });
            repeating++;
          } else if (action === "demote") {
            const targetClass = actionData.targetClassId || fromClass;
            await updateStudent(studentId, { class_id: targetClass });
            demoted++;
          }
          continue;
        }

        if (action === "promote") {
          const { error: updateError } = await withTimeout(
            supabase.from("students").update({ class_id: toClass, repeating: false }).eq("id", studentId),
            15000,
            timeoutFallback(),
          );

          if (updateError) {
            throw new Error(`Failed to promote student: ${updateError.message}`);
          }

          const { error: insertError } = await withTimeout(
            supabase.from("student_promotions").insert({
              school_id: schoolId,
              student_id: studentId,
              from_class_id: fromClass,
              to_class_id: toClass,
              academic_year: academicYear,
              promotion_type: "promoted",
              promoted_by: user_id,
              promoted_at: new Date().toISOString(),
            }),
            15000,
            timeoutFallback(),
          );

          if (insertError) {
            throw new Error(`Failed to save promotion record: ${insertError.message}`);
          }
          promoted++;
        } else if (action === "repeat") {
          const { error: updateError } = await withTimeout(
            supabase.from("students").update({ repeating: true }).eq("id", studentId),
            15000,
            timeoutFallback(),
          );

          if (updateError) {
            throw new Error(`Failed to mark student as repeating: ${updateError.message}`);
          }

          const { error: insertError } = await withTimeout(
            supabase.from("student_promotions").insert({
              school_id: schoolId,
              student_id: studentId,
              from_class_id: fromClass,
              to_class_id: fromClass,
              academic_year: academicYear,
              promotion_type: "repeating",
              notes: "Repeating class",
              promoted_by: user_id,
              promoted_at: new Date().toISOString(),
            }),
            15000,
            timeoutFallback(),
          );

          if (insertError) {
            throw new Error(`Failed to save repeating record: ${insertError.message}`);
          }
          repeating++;
        } else if (action === "demote") {
          const targetClass = actionData.targetClassId || fromClass;
          const { error: updateError } = await withTimeout(
            supabase.from("students").update({ class_id: targetClass, repeating: false }).eq("id", studentId),
            15000,
            timeoutFallback(),
          );

          if (updateError) {
            throw new Error(`Failed to demote student: ${updateError.message}`);
          }

          const { error: insertError } = await withTimeout(
            supabase.from("student_promotions").insert({
              school_id: schoolId,
              student_id: studentId,
              from_class_id: fromClass,
              to_class_id: targetClass,
              academic_year: academicYear,
              promotion_type: "demoted",
              notes: actionData.reason || "Demoted",
              promoted_by: user_id,
              promoted_at: new Date().toISOString(),
            }),
            15000,
            timeoutFallback(),
          );

          if (insertError) {
            throw new Error(`Failed to save demotion record: ${insertError.message}`);
          }
          demoted++;
        }
      }
      const summaryParts: string[] = [];
      if (promoted > 0) summaryParts.push(`${promoted} promoted`);
      if (repeating > 0) summaryParts.push(`${repeating} repeating`);
      if (demoted > 0) summaryParts.push(`${demoted} demoted`);
      toast.success(summaryParts.join(", ") + " successfully");
      fetchPromotionStudents();
      fetchPromotionHistory();
      setSelectedStudents(new Set());
      setStudentActions({});
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Processing failed");
    } finally {
      setPromoting(false);
    }
  };

  // Classes one step away on the ladder, nursery included.
  const classesBeside = (step: 1 | -1) => {
    const current = promotionClasses.find((c) => c.id === fromClass);
    const place = current ? parseClassName(current.name) : null;
    if (!place) return [];
    return promotionClasses.filter((c) => {
      const other = parseClassName(c.name);
      return other?.section === place.section && other.rank === place.rank + step;
    });
  };

  const getNextClassOptions = () => classesBeside(1);
  const getPrevClassOptions = () => classesBeside(-1);

  const actionCounts = {
    promote: Object.values(studentActions).filter((a) => a.action === "promote").length,
    repeat: Object.values(studentActions).filter((a) => a.action === "repeat").length,
    demote: Object.values(studentActions).filter((a) => a.action === "demote").length,
  };

  return {
    promotionClasses,
    fromClass,
    setFromClass,
    toClass,
    setToClass,
    promotionStudents,
    selectedStudents,
    studentActions,
    promotionLoading,
    promoting,
    promotionHistory,
    showDemoteModal,
    setShowDemoteModal,
    demoteReason,
    setDemoteReason,
    demoteClass,
    setDemoteClass,
    fetchPromotionClasses,
    fetchPromotionStudents,
    fetchPromotionHistory,
    toggleStudent,
    toggleAll,
    setAction,
    confirmDemote,
    processPromotions,
    getNextClassOptions,
    getPrevClassOptions,
    actionCounts,
  };
}
