import { NURSERY_TEMPLATE } from "@/lib/curriculum-templates";
import { detectLevelFromClass, isLowerPrimary } from "@/lib/grading-tracks";

const NURSERY_AREAS = new Set(NURSERY_TEMPLATE.subjects.map((subject) => subject.name.toLowerCase()));

type Subject = { id?: string; name?: string | null; level?: string | null };

/** A school that names things its own way still needs its subjects. */
const orAll = <T>(fitting: T[], all: T[]) => (fitting.length ? fitting : all);

/**
 * The subjects that belong to a class. A school holds nursery, primary and
 * secondary subjects side by side, and a class is only offered its own:
 * learning areas for nursery, no nursery areas for primary, no Literacy from
 * P.4, and secondary subjects for S.1 to S.6.
 */
export function subjectsForClass<T extends Subject>(subjects: T[], className?: string | null): T[] {
  if (!(className || "").trim()) return subjects;
  const stage = detectLevelFromClass(className);
  const isNurseryArea = (subject: T) => NURSERY_AREAS.has((subject.name || "").toLowerCase());
  if (stage === "nursery") return orAll(subjects.filter(isNurseryArea), subjects);

  const sameLevel = orAll(
    subjects.filter((subject) => !subject.level || subject.level === stage),
    subjects,
  );
  if (stage !== "primary") return sameLevel;
  const upper = !isLowerPrimary(className) && /\bp(rimary)?\.?\s?[4-7]\b/i.test(className as string);
  return orAll(
    sameLevel.filter((subject) => !isNurseryArea(subject) && !(upper && /^literacy/i.test(subject.name || ""))),
    sameLevel,
  );
}

/** What a class's rating card lists: what is taught in it, else everything that fits. */
export function taughtSubjects<T extends Subject & { id: string }>(
  subjects: T[],
  className: string,
  assignedIds: string[],
): T[] {
  const offered = subjectsForClass(subjects, className);
  return orAll(
    offered.filter((subject) => assignedIds.includes(subject.id)),
    offered,
  );
}
