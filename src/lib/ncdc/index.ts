import { subjectNamesMatch } from "@/lib/academics-utils";
import { PRIMARY } from "./primary";
import { SECONDARY } from "./secondary";
import type { NcdcTopic, SubjectTerms } from "./types";

export type { NcdcTopic };

type Stage = "primary" | "secondary" | "unknown";

function subjectsFor(stage: Stage, level: number): Record<string, SubjectTerms> {
  if (stage === "primary") return PRIMARY[level] || {};
  if (stage === "secondary") return SECONDARY[level] || {};
  return {};
}

/** Subjects whose official syllabus is loaded for this class. */
export function ncdcSubjects(stage: Stage, level: number): string[] {
  return Object.keys(subjectsFor(stage, level));
}

export function getNcdcTopics(stage: Stage, level: number, subjectName: string, term: number): NcdcTopic[] {
  const entry = Object.entries(subjectsFor(stage, level)).find(([name]) => subjectNamesMatch(name, subjectName));
  if (!entry) return [];
  const [subject, terms] = entry;
  return (terms[term - 1] || []).map((item) => {
    const [topic, periods] = item.split("|");
    return { subject, term, topic, periods: periods ? Number(periods) : null };
  });
}
