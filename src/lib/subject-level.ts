/**
 * A combined school holds primary and secondary subjects side by side, several
 * under the same name. A class is only offered the ones for its own level.
 */
export function subjectsForClass<T extends { level?: string | null }>(subjects: T[], className?: string | null): T[] {
  const name = (className || "").trim();
  const level = /^(s|senior)\s*\.?\s*[1-6](?!\d)/i.test(name)
    ? "secondary"
    : /^(p|primary)\s*\.?\s*[1-7](?!\d)/i.test(name)
      ? "primary"
      : null;
  if (!level) return subjects;
  const fitting = subjects.filter((subject) => !subject.level || subject.level === level);
  // A school that filed everything under one level still needs its subjects.
  return fitting.length ? fitting : subjects;
}
