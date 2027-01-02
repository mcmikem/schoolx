import { detectLevelFromClass, isALevel, isLowerPrimary, pleAggregate, uceAggregate } from "@/lib/grading-tracks";
import {
  bucketUgandaSubject,
  isPleCoreSubject,
  type TermGradeBasis,
  type UgandaGradeRow,
  type UgandaSubjectResult,
} from "@/lib/uganda-report";

export function formatReportScore(score: number | null): string {
  return score === null ? "—" : String(score);
}

export function reportScoreForPrint(isMissing: boolean, value: unknown): number | null {
  if (isMissing || value === null || value === undefined || (typeof value === "string" && !value.trim())) return null;
  const score = Number(value);
  return Number.isFinite(score) ? score : null;
}

export function classicReportSubject(
  rows: UgandaGradeRow[],
  basis?: TermGradeBasis | null,
  options?: { progressive?: boolean },
) {
  const uganda = bucketUgandaSubject(rows, basis, options);
  return { score: uganda.avg ?? 0, grade: uganda.grade, isMissing: uganda.avg === null, uganda };
}

export function summarizeClassicReport(
  subjects: { name?: string | null; code?: string | null; isMissing?: boolean; uganda?: UgandaSubjectResult }[],
  className = "P.7",
) {
  const recorded = subjects.filter((subject) => !subject.isMissing && subject.uganda?.avg != null);
  const level = detectLevelFromClass(className);
  // PLE aggregate counts only the four core subjects (English, Maths, Science,
  // Social Studies) — never the best four arbitrary scores. Filtering here keeps
  // the summary in line with the saved best4 field and the printed report.
  const coreRecorded = recorded.filter((subject) => isPleCoreSubject({ name: subject.name, code: subject.code }));
  const recordedForAggregate = level === "primary" ? (coreRecorded.length > 0 ? coreRecorded : recorded) : recorded;
  const totalMarks = Math.round(recorded.reduce((total, subject) => total + subject.uganda!.avg!, 0) * 10) / 10;
  const complete = subjects.length > 0 && recorded.length === subjects.length;
  const points = recordedForAggregate
    .map((subject) => subject.uganda!.agg)
    .filter((value): value is number => value != null);
  const aggregate = !complete
    ? { aggregate: null, division: "Incomplete" }
    : level === "nursery" || isLowerPrimary(className) || isALevel(className)
      ? { aggregate: null, division: "Not applicable" }
      : level === "secondary"
        ? uceAggregate(points)
        : pleAggregate(points);
  return {
    totalMarks,
    maxMarks: recorded.length * 100,
    average: recorded.length ? Math.round((totalMarks / recorded.length) * 10) / 10 : 0,
    recordedSubjects: recorded.length,
    isComplete: complete,
    isRankable: complete && level !== "nursery",
    aggregate: aggregate.aggregate,
    division: aggregate.division,
  };
}

export function rankCompleteReports<
  Report extends { totalMarks: number; isComplete?: boolean; isRankable?: boolean; position: number },
>(reports: Report[]): Report[] {
  const eligible = (report: Report) => report.isComplete && report.isRankable !== false;
  const sorted = [...reports].sort(
    (left, right) =>
      Number(Boolean(eligible(right))) - Number(Boolean(eligible(left))) || right.totalMarks - left.totalMarks,
  );
  let rank = 0;
  let previousTotal: number | null = null;
  let previousPosition = 0;
  return sorted.map((report) => {
    if (!eligible(report)) return { ...report, position: 0 };
    rank++;
    const position = report.totalMarks === previousTotal ? previousPosition : rank;
    previousTotal = report.totalMarks;
    previousPosition = position;
    return { ...report, position };
  });
}
