/** True when `date` (YYYY-MM-DD) falls between one term and the next. */
export function isTermBreak(
  termBreak: { lastTermEnd: string | null; nextTermStart: string | null } | null | undefined,
  date: string,
): boolean {
  if (!termBreak) return false;
  return date > (termBreak.lastTermEnd ?? "") && (!termBreak.nextTermStart || date < termBreak.nextTermStart);
}
