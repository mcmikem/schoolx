"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { PageErrorBoundary } from "@/components/PageErrorBoundary";
import { useToast } from "@/components/Toast";
import { Button } from "@/components/ui/index";
import { useAcademic } from "@/lib/academic-context";
import { logAuditEventWithOfflineSupport } from "@/lib/audit";
import { useAuth } from "@/lib/auth-context";
import { useClasses } from "@/lib/hooks";
import {
  buildRolloverChanges,
  newSchoolYear,
  planRollover,
  rolledOverRecently,
  type SavedRollover,
} from "@/lib/rollover";
import { loadCarriedBalances, saveCarriedBalances } from "@/lib/rollover-fees";
import { loadSchoolSetting, saveSchoolSetting } from "@/lib/school-settings";
import { supabase } from "@/lib/supabase";

interface Pupil {
  id: string;
  first_name: string;
  last_name: string;
  class_id: string | null;
  status: string;
}

export default function RolloverPage() {
  const router = useRouter();
  const { school, isDemo } = useAuth();
  const { academicYear, currentTerm, setAcademicYear, setCurrentTerm } = useAcademic();
  const toast = useToast();
  const { classes: allSchoolClasses } = useClasses(school?.id);

  const [students, setStudents] = useState<Pupil[]>([]);
  const [saved, setSaved] = useState<SavedRollover | null>(null);
  const [ready, setReady] = useState(false);
  const [newAcademicYear, setNewAcademicYear] = useState(() => newSchoolYear(new Date()));
  const [promoting, setPromoting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [rolloverType, setRolloverType] = useState<"term" | "year">("term");
  const [repeating, setRepeating] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    if (!school?.id) return;
    // Every pupil, a page at a time: a partial list would move only part of the school.
    const all: Pupil[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from("students")
        .select("id, first_name, last_name, class_id, status")
        .eq("school_id", school.id)
        .order("id")
        .range(from, from + 999);
      if (error) {
        toast.error("Could not load pupils. Check your connection and try again.");
        return;
      }
      all.push(...((data || []) as Pupil[]));
      if (!data || data.length < 1000) break;
    }
    setStudents(all);
    setSaved(await loadSchoolSetting<SavedRollover | null>(school.id, "last_rollover_summary", null));
    setReady(true);
  }, [school?.id, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const plan = planRollover(allSchoolClasses, students);
  const changes = buildRolloverChanges(plan, repeating);
  const movingCount = Object.values(changes.moves).reduce((sum, ids) => sum + ids.length, 0);
  const blocked = rolledOverRecently(saved, new Date());
  const unfinished = saved?.status === "incomplete";
  const names = new Map(students.map((s) => [s.id, `${s.first_name} ${s.last_name}`]));

  const toggleRepeating = (id: string) =>
    setRepeating((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const handleTermRollover = async () => {
    if (!school?.id) return;

    try {
      setPromoting(true);

      if (isDemo) {
        await new Promise((r) => setTimeout(r, 1000));
        if (currentTerm < 3) {
          setCurrentTerm((currentTerm + 1) as 1 | 2 | 3);
          toast.success(`Term ${currentTerm + 1} started`);
        } else {
          setAcademicYear(newAcademicYear);
          setCurrentTerm(1);
          toast.success(`New academic year ${newAcademicYear} started`);
        }
        router.push("/dashboard");
        return;
      }

      if (currentTerm < 3) {
        await setCurrentTerm((currentTerm + 1) as 1 | 2 | 3);
        toast.success(`Term ${currentTerm + 1} started`);
      } else {
        await setAcademicYear(newAcademicYear);
        await setCurrentTerm(1);
        toast.success(`New academic year ${newAcademicYear} started`);
      }

      router.push("/dashboard");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to rollover");
    } finally {
      setPromoting(false);
    }
  };

  const handleYearRollover = async () => {
    if (!school?.id || blocked) return;
    setConfirming(false);

    if (isDemo) {
      toast.success("Demo school: nothing was changed");
      return;
    }

    const updatePupils = async (ids: string[], values: Record<string, unknown>) => {
      for (let i = 0; i < ids.length; i += 200) {
        const batch = ids.slice(i, i + 200);
        const { data, error } = await supabase
          .from("students")
          .update(values)
          .eq("school_id", school.id)
          .in("id", batch)
          .select("id");
        if (error) throw error;
        if ((data || []).length !== batch.length) throw new Error("Some pupils could not be updated");
      }
    };

    try {
      setPromoting(true);
      // Saved before anything moves, so a dropped connection can be finished
      // without moving anyone twice.
      const record: SavedRollover = unfinished
        ? saved
        : {
            completed_at: new Date().toISOString(),
            to_year: newAcademicYear,
            status: "incomplete",
            ...changes,
            balances: await loadCarriedBalances(school.id, changes.moves, newAcademicYear),
          };
      await saveSchoolSetting(school.id, "last_rollover_summary", record);
      setSaved(record);

      await saveCarriedBalances(school.id, record.balances ?? {});
      for (const [classId, ids] of Object.entries(record.moves)) await updatePupils(ids, { class_id: classId });
      await updatePupils(record.leavers, { status: "completed" });

      const done: SavedRollover = { ...record, status: "done" };
      await saveSchoolSetting(school.id, "last_rollover_summary", done);
      setSaved(done);
      await setAcademicYear(record.to_year);
      await setCurrentTerm(1);
      await logAuditEventWithOfflineSupport(
        true,
        school.id,
        "system",
        "Rollover Wizard",
        "update",
        "academic_rollover",
        `Executed year rollover to ${record.to_year}`,
        undefined,
        { currentTerm, academicYear },
        {
          nextAcademicYear: record.to_year,
          graduatingStudents: record.leavers.length,
          promotedStudents: Object.values(record.moves).flat().length,
        },
      );

      toast.success(`${record.to_year} is ready. Pupils have moved to their new classes.`);
      router.push("/dashboard");
    } catch (err: unknown) {
      const reason = err instanceof Error ? err.message : "Could not finish";
      toast.error(`${reason}. Press "Finish rollover" to complete it.`);
      await load();
    } finally {
      setPromoting(false);
    }
  };

  return (
    <PageErrorBoundary>
      <div className="p-4 sm:p-6 lg:p-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-[var(--primary-900)]">Academic Rollover</h1>
          <p className="text-[var(--t3)] mt-1">End of term or year transition</p>
        </div>

        {/* Current Status */}
        <div className="bg-[var(--surface)] rounded-2xl border border-[var(--surface-container-high)] p-6 mb-6 max-w-2xl">
          <h2 className="font-semibold text-[var(--primary-900)] mb-4">Current Status</h2>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="text-sm text-[var(--t3)]">Academic Year</div>
              <div className="text-xl font-bold text-[var(--primary-900)]">{academicYear}</div>
            </div>
            <div>
              <div className="text-sm text-[var(--t3)]">Current Term</div>
              <div className="text-xl font-bold text-[var(--primary-900)]">Term {currentTerm}</div>
            </div>
            <div>
              <div className="text-sm text-[var(--t3)]">Active Students</div>
              <div className="text-xl font-bold text-[var(--primary-900)]">
                {students.filter((s) => s.status === "active").length}
              </div>
            </div>
            <div>
              <div className="text-sm text-[var(--t3)]">Classes</div>
              <div className="text-xl font-bold text-[var(--primary-900)]">{allSchoolClasses.length}</div>
            </div>
          </div>
        </div>

        {/* Rollover Options */}
        <div className="bg-[var(--surface)] rounded-2xl border border-[var(--surface-container-high)] p-6 max-w-2xl">
          <h2 className="font-semibold text-[var(--primary-900)] mb-4">Rollover Options</h2>

          <div className="space-y-4">
            {/* Term Rollover */}
            <div
              onClick={() => setRolloverType("term")}
              className={`p-4 rounded-lg border-2 cursor-pointer transition-colors ${
                rolloverType === "term" ? "border-blue-500 bg-blue-50" : "border-[var(--border)]"
              }`}
            >
              <div className="font-medium text-[var(--primary-900)]">
                {currentTerm < 3 ? `Move to Term ${currentTerm + 1}` : "Start New Academic Year"}
              </div>
              <div className="text-sm text-[var(--t3)] mt-1">
                {currentTerm < 3
                  ? `Continue to next term within ${academicYear}`
                  : `Start fresh for ${Number(academicYear) + 1}`}
              </div>
            </div>

            {/* Year Rollover */}
            <div
              onClick={() => setRolloverType("year")}
              className={`p-4 rounded-lg border-2 cursor-pointer transition-colors ${
                rolloverType === "year" ? "border-blue-500 bg-blue-50" : "border-[var(--border)]"
              }`}
            >
              <div className="font-medium text-[var(--primary-900)]">Full Year Rollover</div>
              <div className="text-sm text-[var(--t3)] mt-1">
                Move pupils up a class and mark P.7 and S.6 as leaving
              </div>
            </div>

            {rolloverType === "year" && (
              <div className="mt-4 space-y-4">
                {unfinished ? (
                  <p role="alert" className="text-sm font-semibold text-[var(--t1)]">
                    The last rollover stopped part way. Finish it before doing anything else.
                  </p>
                ) : blocked && saved ? (
                  <p role="alert" className="text-sm font-semibold text-[var(--t1)]">
                    The {saved.to_year} rollover was done on{" "}
                    {new Date(saved.completed_at).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}. To
                    change one pupil, use Promotion.
                  </p>
                ) : (
                  <>
                    <div>
                      <label className="label" htmlFor="new-academic-year">
                        New Academic Year
                      </label>
                      <input
                        id="new-academic-year"
                        type="text"
                        inputMode="numeric"
                        value={newAcademicYear}
                        onChange={(e) => setNewAcademicYear(e.target.value)}
                        className="input"
                      />
                    </div>

                    <div>
                      <div className="font-medium text-[var(--primary-900)]">What will happen</div>
                      <p className="text-xs text-[var(--t3)] mt-1">
                        Open a class to tick anyone who is repeating. Classes, fees and teachers stay as they are.
                      </p>
                      <ul className="mt-2 divide-y divide-[var(--border)] border-y border-[var(--border)]">
                        {plan.map((item) => {
                          const staying = item.pupilIds.filter((id) => repeating.has(id)).length;
                          return (
                            <li key={item.classId}>
                              <details>
                                <summary className="cursor-pointer min-h-[44px] flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                                  <span className="font-semibold text-[var(--t1)]">
                                    {item.from} ({item.pupilIds.length})
                                  </span>
                                  <span className="text-[var(--t2)]">
                                    {item.outcome === "move"
                                      ? `to ${item.to}`
                                      : item.outcome === "leave"
                                        ? "leave the school"
                                        : `stay: ${item.reason}`}
                                    {staying > 0 && `, ${staying} repeating`}
                                  </span>
                                </summary>
                                {item.outcome !== "stay" && (
                                  <div className="pb-2">
                                    {item.pupilIds.map((id) => (
                                      <label key={id} className="flex items-center gap-3 min-h-[44px] text-sm">
                                        <input
                                          type="checkbox"
                                          checked={repeating.has(id)}
                                          onChange={() => toggleRepeating(id)}
                                        />
                                        {names.get(id)}
                                      </label>
                                    ))}
                                  </div>
                                )}
                              </details>
                            </li>
                          );
                        })}
                      </ul>
                      <p className="mt-2 text-sm font-semibold text-[var(--t1)]">
                        {movingCount} move up, {changes.leavers.length} leave, {repeating.size} repeat
                      </p>
                    </div>

                    <p className="text-xs text-[var(--t3)]">
                      What each pupil owes today is carried into their new class unchanged.
                    </p>
                  </>
                )}
              </div>
            )}

            <div className="pt-4 space-y-3">
              {confirming && (
                <p className="text-sm font-semibold text-[var(--t1)]">
                  Move {movingCount} pupils up and mark {changes.leavers.length} as leaving? Check Term 3 report cards
                  are printed first.
                </p>
              )}
              {!(rolloverType === "year" && blocked) && (
                <Button
                  onClick={() => {
                    if (rolloverType === "term") handleTermRollover();
                    else if (confirming || unfinished) handleYearRollover();
                    else setConfirming(true);
                  }}
                  disabled={
                    promoting ||
                    (rolloverType === "year" && (!ready || (!unfinished && movingCount + changes.leavers.length === 0)))
                  }
                  loading={promoting}
                  className="w-full"
                >
                  {rolloverType === "term"
                    ? "Start Next Term"
                    : unfinished
                      ? "Finish rollover"
                      : confirming
                        ? "Yes, move the pupils"
                        : "Start Year Rollover"}
                </Button>
              )}
              {confirming && (
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  className="w-full min-h-[44px] text-sm font-semibold text-[var(--t2)]"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Warning */}
        <div className="bg-[var(--surface)] rounded-2xl border border-[var(--surface-container-high)] p-6 mt-6 max-w-2xl bg-yellow-50">
          <h2 className="font-semibold text-yellow-800 mb-2">Important</h2>
          <ul className="text-sm text-yellow-700 space-y-1">
            <li>Make sure all grades are entered before rollover</li>
            <li>Print report cards before starting new term</li>
            <li>Do the year rollover once, after Term 3 marks are in</li>
          </ul>
        </div>
      </div>
    </PageErrorBoundary>
  );
}
