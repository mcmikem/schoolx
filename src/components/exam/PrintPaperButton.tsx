"use client";

import { useState } from "react";
import type { ExamPaper } from "@/lib/exam/exam-model";
import { type PrintOptions, renderPrintablePaper } from "@/lib/exam/render-form";
import { printDocument } from "@/lib/print-window";

/** Opens the pupil copy of a parsed paper in the browser's print / save-as-PDF dialog. */
export default function PrintPaperButton({
  paper,
  style,
  ...options
}: PrintOptions & { paper: ExamPaper | null; style?: React.CSSProperties }) {
  const [blocked, setBlocked] = useState(false);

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
        <p role="alert" style={{ flexBasis: "100%", margin: 0, fontSize: 13, color: "var(--amber)" }}>
          The print window was blocked. Allow pop-ups for this site, then try again.
        </p>
      )}
    </>
  );
}
