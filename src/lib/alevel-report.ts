/**
 * S5 and S6 rules for the progressive term report: paper marks (P1, P2) and
 * UACE-style points. The layout itself is the progressive report on the report
 * cards page.
 */

export function isUpperSecondaryClass(className: string | null | undefined): boolean {
  return /^\s*(?:s|senior)\s*\.?\s*[56](?!\d)/i.test(className || "");
}

export function isSubsidiarySubject(name: string): boolean {
  return /general\s*paper|^g\.?p\.?$|subsidiary|^sub[\s.-]|\bict\b/i.test(name.trim());
}

const POINTS: Record<string, number> = { A: 5, B: 4, C: 3, D: 2, E: 1 };

/** A principal subject earns A=5 down to E=1. A subsidiary earns 1 point for D or better. */
export function alevelPoints(subjects: Array<{ name: string; grade: string; isMissing?: boolean }>): number {
  return subjects.reduce((total, subject) => {
    const points = subject.isMissing ? 0 : (POINTS[subject.grade] ?? 0);
    return total + (isSubsidiarySubject(subject.name) ? (points > 1 ? 1 : 0) : points);
  }, 0);
}

export const PAPER_ASSESSMENT_TYPES = ["hpg_p1", "hpg_p2", "mock_p1", "mock_p2", "mock_p3"] as const;

const PAPER_GROUPS = [
  { base: "holiday_package", pattern: /^hpg_p([1-4])$/ },
  { base: "mid_term", pattern: /^mock_p([1-4])$/ },
];

interface MarkRow {
  assessment_type: string;
  score: number;
  max_score?: number | null;
}

/**
 * Folds paper marks into one holiday-package or mock mark (the plain average of
 * the papers), and keeps the "P1-35" lines to print in that column.
 */
export function collapsePaperRows<T extends MarkRow>(
  rows: T[],
): { rows: T[]; papers: Partial<Record<string, string>> } {
  const papers: Partial<Record<string, string>> = {};
  let result = rows;
  for (const { base, pattern } of PAPER_GROUPS) {
    const found = result
      .flatMap((row) => {
        const paper = pattern.exec(row.assessment_type)?.[1];
        const max = Number(row.max_score ?? 100);
        const valid = Number.isFinite(row.score) && row.score >= 0 && max > 0 && row.score <= max;
        return paper && valid ? [{ row, paper: Number(paper), percent: (row.score / max) * 100 }] : [];
      })
      .sort((a, b) => a.paper - b.paper);
    if (!found.length) continue;
    papers[base] = found.map((entry) => `P${entry.paper}-${Math.round(entry.percent)}`).join("\n");
    const replaced = base === "mid_term" ? ["mid_term", "mock", "mock_exam"] : ["holiday_package", "hpg"];
    const average = found.reduce((sum, entry) => sum + entry.percent, 0) / found.length;
    result = [
      ...result.filter((row) => !pattern.test(row.assessment_type) && !replaced.includes(row.assessment_type)),
      { ...found[0].row, assessment_type: base, score: average, max_score: 100 },
    ];
  }
  return { rows: result, papers };
}
