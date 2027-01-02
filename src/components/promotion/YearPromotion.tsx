"use client";

import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/components/Toast";
import { Button } from "@/components/ui/index";
import { useAcademic } from "@/lib/academic-context";
import { logAuditEventWithOfflineSupport } from "@/lib/audit";
import { useAuth } from "@/lib/auth-context";
import { useClasses } from "@/lib/hooks";
import { logger } from "@/lib/logger";
import {
  averageOf,
  buildRolloverChanges,
  DEFAULT_RULES,
  newSchoolYear,
  type PromotionRules,
  type PupilRecord,
  planRollover,
  repeatReasons,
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

/** Reads every row, a page at a time: a partial read would judge pupils on half their records. */
async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>) {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw error;
    const batch = (data || []) as T[];
    rows.push(...batch);
    if (batch.length < 1000) return rows;
  }
}

async function loadRecords(year: string): Promise<Map<string, PupilRecord>> {
  const [grades, days] = await Promise.all([
    readAll<{ student_id: string; subject_id: string; score: number | null; max_score: number | null }>((from, to) =>
      supabase
        .from("grades")
        .select("student_id, subject_id, score, max_score")
        .eq("academic_year", year)
        .is("deleted_at", null)
        .order("id")
        .range(from, to),
    ),
    readAll<{ student_id: string; status: string }>((from, to) =>
      supabase
        .from("attendance")
        .select("student_id, status")
        .gte("date", `${year}-01-01`)
        .lte("date", `${year}-12-31`)
        .order("id")
        .range(from, to),
    ),
  ]);

  const totals = new Map<string, Map<string, { score: number; max: number }>>();
  for (const row of grades) {
    if (row.score === null || !row.max_score) continue;
    const subjects = totals.get(row.student_id) ?? new Map();
    const total = subjects.get(row.subject_id) ?? { score: 0, max: 0 };
    subjects.set(row.subject_id, { score: total.score + Number(row.score), max: total.max + Number(row.max_score) });
    totals.set(row.student_id, subjects);
  }

  const records = new Map<string, PupilRecord>();
  const recordFor = (id: string) => {
    const record = records.get(id) ?? { subjects: [], daysMarked: 0, daysPresent: 0 };
    records.set(id, record);
    return record;
  };
  for (const [id, subjects] of totals) {
    recordFor(id).subjects = [...subjects.values()].map((t) => (t.score / t.max) * 100);
  }
  for (const day of days) {
    const record = recordFor(day.student_id);
    record.daysMarked += 1;
    if (day.status === "present" || day.status === "late") record.daysPresent += 1;
  }
  return records;
}

const RULE_FIELDS: Array<[keyof PromotionRules, string]> = [
  ["passMark", "Pass mark %"],
  ["minAttendance", "Lowest attendance %"],
  ["maxFailed", "Most subjects below 40"],
];

/**
 * Moves the whole school up a year. The rules suggest who repeats; the school
 * can overrule any of them, and nothing changes until it confirms.
 */
export default function YearPromotion({ onDone }: { onDone: () => void }) {
  const { school, user, isDemo } = useAuth();
  const { academicYear, currentTerm, setAcademicYear, setCurrentTerm } = useAcademic();
  const toast = useToast();
  const { classes } = useClasses(school?.id);

  const [students, setStudents] = useState<Pupil[]>([]);
  const [saved, setSaved] = useState<SavedRollover | null>(null);
  const [ready, setReady] = useState(false);
  const [newYear, setNewYear] = useState(() => newSchoolYear(new Date()));
  const [rules, setRules] = useState(DEFAULT_RULES);
  const [records, setRecords] = useState<Map<string, PupilRecord> | null>(null);
  const [recordsFailed, setRecordsFailed] = useState(false);
  const [overrides, setOverrides] = useState<Map<string, boolean>>(new Map());
  const [confirming, setConfirming] = useState(false);
  const [working, setWorking] = useState(false);

  const load = useCallback(async () => {
    if (!school?.id) return;
    try {
      const all = await readAll<Pupil>((from, to) =>
        supabase
          .from("students")
          .select("id, first_name, last_name, class_id, status")
          .eq("school_id", school.id)
          .order("id")
          .range(from, to),
      );
      setStudents(all);
      setSaved(await loadSchoolSetting<SavedRollover | null>(school.id, "last_rollover_summary", null));
      setReady(true);
    } catch {
      toast.error("Could not load pupils. Check your connection and try again.");
    }
  }, [school?.id, toast]);

  useEffect(() => {
    load();
  }, [load]);

  // Marks and attendance of the year that is ending.
  useEffect(() => {
    if (!school?.id || !/^\d{4}$/.test(newYear)) return;
    let stale = false;
    setRecords(null);
    setRecordsFailed(false);
    loadRecords(String(Number(newYear) - 1))
      .then((result) => !stale && setRecords(result))
      .catch(() => !stale && setRecordsFailed(true));
    return () => {
      stale = true;
    };
  }, [school?.id, newYear]);

  const plan = planRollover(classes, students);
  // Leavers are not judged: their results come from national exams.
  const reasons = new Map<string, string[]>();
  for (const item of plan) {
    if (item.outcome !== "move") continue;
    for (const id of item.pupilIds) {
      const why = repeatReasons(records?.get(id), rules);
      if (why.length) reasons.set(id, why);
    }
  }
  const repeating = new Set(plan.flatMap((item) => item.pupilIds).filter((id) => overrides.get(id) ?? reasons.has(id)));
  const changes = buildRolloverChanges(plan, repeating);
  const movingCount = Object.values(changes.moves).reduce((sum, ids) => sum + ids.length, 0);
  const blocked = rolledOverRecently(saved, new Date());
  const unfinished = saved?.status === "incomplete";
  const names = new Map(students.map((s) => [s.id, `${s.first_name} ${s.last_name}`]));

  const updatePupils = async (ids: string[], values: Record<string, unknown>) => {
    for (let i = 0; i < ids.length; i += 200) {
      const batch = ids.slice(i, i + 200);
      const { data, error } = await supabase
        .from("students")
        .update(values)
        .eq("school_id", school?.id)
        .in("id", batch)
        .select("id");
      if (error) throw error;
      if ((data || []).length !== batch.length) throw new Error("Some pupils could not be updated");
    }
  };

  /** The Promotion history table. A failure here must not look like a failed move. */
  const writeHistory = async (record: SavedRollover) => {
    const from = new Map(plan.flatMap((item) => item.pupilIds.map((id) => [id, item.classId] as const)));
    const row = (id: string, to: string | undefined, type: string, notes: string | null) => ({
      school_id: school?.id,
      student_id: id,
      from_class_id: from.get(id) ?? null,
      to_class_id: to ?? null,
      academic_year: record.to_year,
      promotion_type: type,
      notes,
      promoted_by: user?.id ?? null,
      promoted_at: new Date().toISOString(),
    });
    const rows = [
      ...Object.entries(record.moves).flatMap(([to, ids]) => ids.map((id) => row(id, to, "promoted", null))),
      ...[...repeating].map((id) => row(id, from.get(id), "repeating", reasons.get(id)?.join(", ") ?? null)),
    ];
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await supabase.from("student_promotions").insert(rows.slice(i, i + 200));
      if (error) {
        logger.warn("Promotion history not saved:", error.message);
        return;
      }
    }
  };

  const promote = async () => {
    if (!school?.id || blocked) return;
    setConfirming(false);
    if (isDemo) {
      toast.success("Demo school: nothing was changed");
      return;
    }

    try {
      setWorking(true);
      // Saved before anything moves, so a dropped connection can be finished
      // without moving anyone twice.
      const record: SavedRollover = unfinished
        ? saved
        : {
            completed_at: new Date().toISOString(),
            to_year: newYear,
            status: "incomplete",
            ...changes,
            balances: await loadCarriedBalances(school.id, changes.moves, newYear),
          };
      await saveSchoolSetting(school.id, "last_rollover_summary", record);
      setSaved(record);

      await saveCarriedBalances(school.id, record.balances ?? {});
      for (const [classId, ids] of Object.entries(record.moves)) await updatePupils(ids, { class_id: classId });
      await updatePupils(record.leavers, { status: "completed" });

      const done: SavedRollover = { ...record, status: "done" };
      await saveSchoolSetting(school.id, "last_rollover_summary", done);
      setSaved(done);
      await writeHistory(record);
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
      await load();
      onDone();
    } catch (err: unknown) {
      const reason = err instanceof Error ? err.message : "Could not finish";
      toast.error(`${reason}. Press "Finish rollover" to complete it.`);
      await load();
    } finally {
      setWorking(false);
    }
  };

  if (blocked && saved) {
    return (
      <p role="alert" className="text-sm font-semibold text-[var(--t1)]">
        The {saved.to_year} promotion was done on{" "}
        {new Date(saved.completed_at).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}. To change one
        pupil, use Promotion.
      </p>
    );
  }

  if (unfinished) {
    return (
      <div className="space-y-3">
        <p role="alert" className="text-sm font-semibold text-[var(--t1)]">
          The last promotion stopped part way. Finish it before doing anything else.
        </p>
        <Button onClick={promote} loading={working} disabled={working} className="w-full">
          Finish rollover
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <label className="text-sm text-[var(--t2)]">
          New academic year
          <input
            type="text"
            inputMode="numeric"
            value={newYear}
            onChange={(e) => {
              setNewYear(e.target.value);
              setOverrides(new Map());
            }}
            className="input mt-1 block w-28"
          />
        </label>
        {RULE_FIELDS.map(([key, label]) => (
          <label key={key} className="text-sm text-[var(--t2)]">
            {label}
            <input
              type="number"
              min={0}
              max={100}
              value={rules[key]}
              onChange={(e) => setRules((prev) => ({ ...prev, [key]: Number(e.target.value) }))}
              className="input mt-1 block w-28"
            />
          </label>
        ))}
      </div>
      <p className="text-xs text-[var(--t3)]">
        Ticked pupils repeat; open a class to change anyone. Missing marks hold nobody back, and attendance counts only
        after 20 marked days. Classes, fees and teachers stay as they are, and what each pupil owes today goes with
        them.
      </p>
      {recordsFailed && (
        <p role="alert" className="text-sm font-semibold text-[var(--t1)]">
          Marks and attendance did not load, so the rules cannot be applied. Check your connection and reload.
        </p>
      )}

      <ul className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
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
                    {item.pupilIds.map((id) => {
                      const average = averageOf(records?.get(id));
                      return (
                        <label key={id} className="flex flex-wrap items-center gap-3 min-h-[44px] text-sm">
                          <input
                            type="checkbox"
                            checked={repeating.has(id)}
                            onChange={() => setOverrides((prev) => new Map(prev).set(id, !repeating.has(id)))}
                          />
                          {names.get(id)}
                          <span className="ml-auto text-[var(--t3)]">
                            {reasons.get(id)?.join(", ") ??
                              (average === null ? "no marks" : `average ${Math.round(average)}%`)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </details>
            </li>
          );
        })}
      </ul>
      <p className="text-sm font-semibold text-[var(--t1)]">
        {movingCount} move up, {changes.leavers.length} leave, {repeating.size} repeat
      </p>

      {confirming && (
        <p className="text-sm font-semibold text-[var(--t1)]">
          Move {movingCount} pupils up and mark {changes.leavers.length} as leaving? Check Term 3 report cards are
          printed first.
        </p>
      )}
      <Button
        onClick={() => (confirming ? promote() : setConfirming(true))}
        disabled={working || !ready || !records || movingCount + changes.leavers.length === 0}
        loading={working}
        className="w-full"
      >
        {confirming ? "Yes, move the pupils" : records ? "Promote all pupils" : "Reading marks and attendance…"}
      </Button>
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
  );
}
