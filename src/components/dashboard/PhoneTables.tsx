"use client";

import { useEffect } from "react";

/**
 * Lets every dashboard table read on a phone without being rewritten.
 *
 * Copies each column heading onto its cells, so the stylesheet can stack a row
 * into labelled lines. Week grids and wide matrices are left as they are: their
 * meaning is in the columns. Add data-keep-table to opt a table out.
 */
// A heading's words only: sort arrows are icon names in the DOM ("swap_vert").
function headingText(cell: Element) {
  const copy = cell.cloneNode(true) as Element;
  copy.querySelectorAll(".material-symbols-outlined, .sr-only, [aria-hidden='true']").forEach((node) => node.remove());
  return copy.textContent?.trim() ?? "";
}

export function labelTables(root: ParentNode) {
  root.querySelectorAll<HTMLTableElement>("table:not([data-keep-table]):not(.hidden)").forEach((table) => {
    const headings = Array.from(table.querySelectorAll("thead tr:last-child th"), headingText);
    const weekGrid = headings.filter((h) => /^(mon|tue|wed|thu|fri)/i.test(h)).length >= 3;
    if (headings.length < 3 || headings.length > 9 || weekGrid) return;
    table.setAttribute("data-stack", "");
    table.querySelectorAll("tbody tr").forEach((row) => {
      Array.from((row as HTMLTableRowElement).cells).forEach((cell, index) => {
        const label = cell.colSpan > 1 ? "" : (headings[index] ?? "");
        if (cell.getAttribute("data-label") !== label) cell.setAttribute("data-label", label);
      });
    });
  });
}

export default function PhoneTables() {
  useEffect(() => {
    let frame = 0;
    const run = () => {
      frame = 0;
      labelTables(document.body);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(run);
    };
    run();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}
