"use client";
import { useState } from "react";
import MaterialIcon from "@/components/MaterialIcon";

export interface ClassMarkingStatus {
  classId: string;
  className: string;
  /** Pupils recorded in the register for this class today. */
  marked: number;
  /** Pupils in the class, so "12 of 40" can be said. */
  total: number;
  absent: number;
}

interface TodaysMarkingPanelProps {
  classes: ClassMarkingStatus[];
  dateLabel: string;
  onOpen: (classId: string) => void;
}

/**
 * Who has marked today.
 *
 * A headmaster's first question in the morning is not "what did I teach" --
 * it is "who has not marked yet". Every class registers at its own start
 * time, and a class that has not registered at all is invisible from the
 * headmaster's desk: the register only shows what exists.
 *
 * So this lists every class, marked or not. A class with no rows today is
 * "not marked yet", which is the thing worth knowing.
 */
export default function TodaysMarkingPanel({ classes, dateLabel, onOpen }: TodaysMarkingPanelProps) {
  // The count and the warning are the answer; the list of every class pushed
  // the register itself screens down the page, so it opens on request.
  const [open, setOpen] = useState(false);
  if (classes.length === 0) return null;

  const marked = classes.filter((c) => c.marked > 0).length;
  const missing = classes.filter((c) => c.marked === 0);

  return (
    <section aria-label="Today's marking" className="border-t border-[var(--border)] pt-2 sm:pt-4">
      <div className="mb-3 hidden items-baseline justify-between gap-3 sm:flex">
        <h2 className="text-base font-bold text-[var(--t1)]">Today&apos;s marking</h2>
        <span className="text-xs text-[var(--t3)]">
          {dateLabel} · {marked} of {classes.length} classes marked
        </span>
      </div>

      {missing.length > 0 && (
        <p className="flex items-center gap-2 text-xs font-semibold sm:mb-3 text-[var(--amber-ink,#92400e)]">
          <MaterialIcon icon="schedule" style={{ fontSize: 16 }} />
          {missing.length === 1
            ? `${missing[0].className} has not marked yet`
            : `${missing.length} classes have not marked yet`}
        </p>
      )}

      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="min-h-11 text-sm font-semibold text-[var(--primary)] underline underline-offset-4"
      >
        {open ? "Hide classes" : "See every class"}
      </button>

      <ul className={open ? "grid gap-x-6 sm:grid-cols-2" : "hidden"}>
        {classes.map((row) => {
          const done = row.marked > 0;
          return (
            <li key={row.classId} className="border-b border-[var(--border)]">
              <button
                type="button"
                onClick={() => onOpen(row.classId)}
                className="flex min-h-11 w-full items-center justify-between gap-3 py-2.5 text-left hover:bg-[var(--surface-container-low)]"
              >
                <span className="text-sm font-bold text-[var(--t1)]">{row.className}</span>
                <span
                  className={`text-xs ${done ? "text-[var(--t3)]" : "font-semibold text-[var(--amber-ink,#92400e)]"}`}
                >
                  {done ? `${row.marked} of ${row.total} recorded` : "Not marked yet"}
                  {row.absent > 0 ? ` · ${row.absent} absent` : ""}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
