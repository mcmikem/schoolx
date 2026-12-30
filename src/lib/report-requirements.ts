export interface ReportRequirement {
  class_id: string | null;
  name: string;
  is_mandatory: boolean;
  is_monetary: boolean;
  amount: number | null;
  unit: string | null;
  term: number | null;
  academic_year: string | null;
}

/** The term that follows: term 3 rolls into term 1 of the next year. */
export function followingTerm(term: number, academicYear: string): { term: number; year: string } {
  if (term < 3) return { term: term + 1, year: academicYear };
  const year = Number(academicYear);
  return { term: 1, year: Number.isFinite(year) ? String(year + 1) : academicYear };
}

/**
 * What to list on a report card for next term.
 *
 * After term 3 the pupil moves up a class, so only school-wide items are
 * listed then: this class's own list would be the wrong one.
 */
export function nextTermRequirements(
  items: ReportRequirement[],
  classId: string,
  term: number,
  academicYear: string,
): string[] {
  const next = followingTerm(term, academicYear);
  return items
    .filter(
      (item) =>
        (item.class_id === null || (term < 3 && item.class_id === classId)) &&
        (item.term === null || Number(item.term) === next.term) &&
        (item.academic_year === null || String(item.academic_year) === next.year),
    )
    .map((item) => {
      const detail =
        item.is_monetary && item.amount ? `UGX ${Number(item.amount).toLocaleString()}` : (item.unit?.trim() ?? "");
      const label = detail ? `${item.name} (${detail})` : item.name;
      return item.is_mandatory ? label : `${label}, optional`;
    });
}
