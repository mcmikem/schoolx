/**
 * Suggested class-teacher and head-teacher remarks.
 *
 * Teachers currently have to invent a paragraph per child per term, and the
 * result is usually either blank or the same sentence copied onto every
 * report in the class. The facts a remark should reflect are already on the
 * page: how often the child attended, how they averaged, how that compares
 * with the class, and which subjects carried them.
 *
 * This derives that sentence. It is a *suggestion*: the teacher reads it,
 * edits it, and it becomes their words. Nothing here is written to the report
 * automatically -- a comment the teacher did not write and did not agree to
 * is worse than a blank one.
 */

export interface RemarkSubject {
  name: string;
  avg: number | null;
  grade?: string;
}

export interface RemarkFacts {
  pupilName: string;
  className?: string | null;
  position?: number | null;
  classSize?: number | null;
  attendancePresent?: number | null;
  attendanceTotal?: number | null;
  average?: number | null;
  division?: string | null;
  subjects?: RemarkSubject[];
  /** Average on the previous term, when the school has it recorded. */
  previousAverage?: number | null;
}

export interface CompetencyRemarkFacts {
  pupilName: string;
  learningAreas: Array<{ name: string; level?: string | null; observation?: string | null }>;
}

const firstName = (full: string): string => full.trim().split(/\s+/)[0] || full;

/** "Namata" is the Ugandan plural sense of "good at". */
function performancePhrase(average: number): string {
  if (average >= 80) return "an excellent performance";
  if (average >= 70) return "a very good performance";
  if (average >= 60) return "a good performance";
  if (average >= 50) return "a fair performance";
  return "work that needs more effort";
}

function attendancePhrase(present: number, total: number): string {
  const rate = (present / total) * 100;
  if (rate >= 95) return "excellent attendance";
  if (rate >= 85) return "very good attendance";
  if (rate >= 75) return "good attendance";
  if (rate >= 60) return "attendance that needs improving";
  return "irregular attendance that we must address together";
}

/** Grades the school would be happy to see; used to name a strength. */
const STRONG = new Set(["D1", "D2", "C3", "C4"]);

export function suggestClassTeacherRemark(facts: RemarkFacts): string {
  const parts: string[] = [];
  const who = firstName(facts.pupilName);

  const { attendancePresent, attendanceTotal, average, subjects } = facts;

  if (typeof attendancePresent === "number" && typeof attendanceTotal === "number" && attendanceTotal > 0) {
    parts.push(
      `${who} has recorded ${attendancePresent} out of ${attendanceTotal} days this term, showing ${attendancePhrase(
        attendancePresent,
        attendanceTotal,
      )}.`,
    );
  }

  if (typeof average === "number") {
    let sentence = `The overall average is ${Math.round(average)}%, which is ${performancePhrase(average)}.`;
    if (
      typeof facts.previousAverage === "number" &&
      Number.isFinite(facts.previousAverage) &&
      facts.previousAverage > 0
    ) {
      const delta = Math.round(average - facts.previousAverage);
      if (delta >= 3) sentence += ` That is an improvement of ${delta} marks on last term.`;
      else if (delta <= -3) sentence += ` That is ${Math.abs(delta)} marks below last term and needs attention.`;
    }
    parts.push(sentence);
  }

  if (typeof facts.position === "number" && typeof facts.classSize === "number" && facts.classSize > 0) {
    parts.push(`In class, ${who} is position ${facts.position} out of ${facts.classSize}.`);
  }

  const strong = (subjects ?? []).filter((s) => typeof s.avg === "number" && STRONG.has((s.grade ?? "").toUpperCase()));
  const weak = (subjects ?? []).filter((s) => typeof s.avg === "number" && s.avg < 50);

  if (strong.length > 0) {
    parts.push(`Doing well in ${listSubjects(strong.map((s) => s.name))}.`);
  }
  if (weak.length > 0) {
    parts.push(`Needs extra support in ${listSubjects(weak.map((s) => s.name))}.`);
  }

  if (parts.length === 0) {
    return `${who} has no recorded marks or attendance for this term yet. Add assessments to generate a useful remark.`;
  }

  return parts.join(" ");
}

/** Head teacher: shorter, whole-school tone, looks at effort and conduct. */
export function suggestHeadTeacherRemark(facts: RemarkFacts): string {
  const who = firstName(facts.pupilName);
  const { attendancePresent, attendanceTotal, average, division, position } = facts;
  const parts: string[] = [];

  if (typeof attendancePresent === "number" && typeof attendanceTotal === "number" && attendanceTotal > 0) {
    parts.push(`${who} attended ${attendancePresent} of ${attendanceTotal} days.`);
  }

  if (typeof average === "number") {
    const target = average >= 70 ? "met" : average >= 60 ? "nearly met" : "has not yet met";
    parts.push(
      `${who} ${target} the expectation for this class, averaging ${Math.round(average)}%${
        division && division !== "Not applicable"
          ? /^[A-G]\*?$/.test(division)
            ? ` with grade ${division}`
            : ` in ${division}`
          : ""
      }.`,
    );
  }

  if (parts.length > 0 && typeof position === "number") {
    const near = position <= 10;
    // Praise only agrees with "met the expectation" above, never with "not yet met".
    if (near && (average == null || average >= 70)) {
      parts.push("Keep up the good work.");
    } else if (near && average != null && average >= 60) {
      parts.push("A little more effort will get there.");
    } else {
      parts.push("Continued effort at home will make a real difference.");
    }
  } else if (parts.length === 0) {
    return `${who} has no recorded marks or attendance for this term yet. Add assessments to generate a useful remark.`;
  }

  return parts.join(" ");
}

function competencyBand(level: string | null | undefined): "secure" | "developing" | "emerging" | null {
  const normalized = (level || "").trim().toLowerCase();
  if (["secure", "achieved", "mastered", "excellent", "very good", "very_good"].includes(normalized)) return "secure";
  if (["developing", "demonstrates", "good"].includes(normalized)) return "developing";
  if (["emerging", "beginning", "fair"].includes(normalized)) return "emerging";
  return null;
}

/** Remarks for competency-only cards; statements are based only on recorded ratings. */
export function suggestCompetencyClassTeacherRemark(facts: CompetencyRemarkFacts): string {
  const who = firstName(facts.pupilName);
  const secure = facts.learningAreas.filter((area) => competencyBand(area.level) === "secure");
  const developing = facts.learningAreas.filter((area) => competencyBand(area.level) === "developing");
  const emerging = facts.learningAreas.filter((area) => competencyBand(area.level) === "emerging");
  const parts: string[] = [];
  if (secure.length)
    parts.push(`${who} is demonstrating secure competency in ${listSubjects(secure.map((area) => area.name))}.`);
  if (developing.length)
    parts.push(`Continue guided practice in ${listSubjects(developing.map((area) => area.name))}.`);
  if (emerging.length)
    parts.push(`${listSubjects(emerging.map((area) => area.name))} will benefit from regular, supported practice.`);
  const observation = facts.learningAreas.find((area) => area.observation?.trim())?.observation?.trim();
  if (observation) parts.push(observation);
  return parts.join(" ") || `${who} needs more competency observations recorded for a useful progress comment.`;
}

/** Short school-wide tone, without inventing an achievement where no rating exists. */
export function suggestCompetencyHeadTeacherRemark(facts: CompetencyRemarkFacts): string {
  const who = firstName(facts.pupilName);
  const rated = facts.learningAreas.filter((area) => competencyBand(area.level) !== null);
  const emerging = facts.learningAreas.filter((area) => competencyBand(area.level) === "emerging");
  if (rated.length === 0) return `${who} needs more recorded observations before progress can be assessed.`;
  if (emerging.length)
    return `We will continue supporting ${who} to build confidence in ${listSubjects(emerging.map((area) => area.name))}.`;
  return `${who} is making progress across the recorded learning areas. Keep encouraging regular participation and practice.`;
}

function listSubjects(names: string[]): string {
  const unique = [...new Set(names)].slice(0, 3);
  if (unique.length === 0) return "";
  if (unique.length === 1) return unique[0];
  return `${unique.slice(0, -1).join(", ")} and ${unique[unique.length - 1]}`;
}

/**
 * The line printed against one subject when its teacher has written nothing.
 * Short enough for the remarks column; blank when there is no mark to judge.
 */
export function suggestSubjectRemark(average: number | null | undefined): string {
  if (average === null || average === undefined || Number.isNaN(average)) return "";
  if (average >= 80) return "Excellent work";
  if (average >= 70) return "Very good";
  if (average >= 60) return "Good, keep it up";
  if (average >= 50) return "Fair, aim higher";
  if (average >= 40) return "Needs more effort";
  return "Needs close support";
}
