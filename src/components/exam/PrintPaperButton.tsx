"use client";

import Link from "next/link";
import { useState } from "react";
import type { ExamPaper } from "@/lib/exam/exam-model";
import { type PrintOptions, renderPrintablePaper } from "@/lib/exam/render-form";
import { useModuleAccess } from "@/lib/hooks/useModuleAccess";
import { printDocument } from "@/lib/print-window";

/** Opens the pupil copy of a parsed paper in the browser's print / save-as-PDF dialog. */
export default function PrintPaperButton({
  paper,
  style,
  ...options
}: PrintOptions & { paper: ExamPaper | null; style?: React.CSSProperties }) {
  const [blocked, setBlocked] = useState(false);
  const { isModuleAllowed } = useModuleAccess();
  const missing = paper?.questions.filter((q) => q.diagrams.some((d) => !d.imageDataUri)).length ?? 0;
  const note: React.CSSProperties = { flexBasis: "100%", margin: 0, fontSize: 13, color: "var(--amber)" };

  // A screen-level lock only: the paper is already in the browser.
  if (!isModuleAllowed("documents")) {
    return (
      <Link href="/dashboard/settings?tab=subscription&module=documents" style={style}>
        Get the Documents pack to print
      </Link>
    );
  }

  const print = () => {
    if (!paper) return;
    const { body, styles } = renderPrintablePaper(paper, options);
    const name = [options.title || paper.title || "Exam paper", options.className].filter(Boolean).join(" - ");
    setBlocked(!printDocument(name, body, { styles }));
  };

  return (
    <>
      <button type="button" disabled={!paper?.questions.length} onClick={print} style={style}>
        Print / Save as PDF
      </button>
      {blocked && (
        <p role="alert" style={note}>
          The print window was blocked. Allow pop-ups for this site, then try again.
        </p>
      )}
      {missing > 0 && (
        <p style={note}>
          {missing} question{missing === 1 ? " is" : "s are"} missing a picture. The printed copy says so.
        </p>
      )}
    </>
  );
}
