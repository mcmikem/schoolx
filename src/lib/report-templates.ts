/**
 * Schools structure their reports differently: one prints BOT, MOT and EOT on a
 * single card, another issues a holiday package report on its own. A template
 * is one such report as the school names it: which assessments it shows, in
 * what order, and which extra lines it carries. Stored in school_settings.
 */
import type { GradeBasisType, TermGradeBasis } from "./uganda-report";

export const REPORT_TEMPLATES_KEY = "report_templates_v1";

export const TEMPLATE_MARKS: Array<{ key: GradeBasisType; label: string; hint: string }> = [
  { key: "bot", label: "BOT", hint: "Beginning of term" },
  { key: "mid_term", label: "MOT", hint: "Mid of term or mock" },
  { key: "eot", label: "EOT", hint: "End of term" },
  { key: "holiday_package", label: "HPG", hint: "Holiday package" },
  { key: "ca", label: "CA", hint: "Continuous assessment" },
];

export const TEMPLATE_EXTRAS = [
  { key: "average", label: "Average" },
  { key: "aggregate", label: "Aggregate, division and points" },
  { key: "grade", label: "Grade" },
  { key: "remarks", label: "Subject teacher comments" },
  { key: "initials", label: "Teacher initials" },
  { key: "position", label: "Class position" },
  { key: "conduct", label: "Behaviour" },
] as const;

export type TemplateExtra = (typeof TEMPLATE_EXTRAS)[number]["key"];

export interface ReportTemplate {
  id: string;
  /** Name in the picker, and the title printed on the card. */
  name: string;
  /** Assessments shown, in print order. */
  marks: GradeBasisType[];
  extras: TemplateExtra[];
}

export const ALL_EXTRAS = TEMPLATE_EXTRAS.map((extra) => extra.key);

const MARK_KEYS = new Set<string>(TEMPLATE_MARKS.map((mark) => mark.key));
const EXTRA_KEYS = new Set<string>(ALL_EXTRAS);

/** Ignores anything malformed: a bad setting must never stop reports printing. */
export function parseReportTemplates(raw: unknown): ReportTemplate[] {
  let value = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const candidate = item as Partial<ReportTemplate> | null;
    const name = typeof candidate?.name === "string" ? candidate.name.trim() : "";
    const marks = Array.isArray(candidate?.marks) ? candidate.marks.filter((key) => MARK_KEYS.has(key)) : [];
    if (!candidate?.id || !name || marks.length === 0) return [];
    const extras = Array.isArray(candidate.extras) ? candidate.extras.filter((key) => EXTRA_KEYS.has(key)) : ALL_EXTRAS;
    return [{ id: String(candidate.id), name, marks: [...new Set(marks)], extras }];
  });
}

/**
 * The final mark on a template counts only the assessments it shows, using the
 * school's weights where it has set them.
 */
export function templateBasis(template: ReportTemplate, schoolBasis: TermGradeBasis | null): TermGradeBasis {
  return { types: template.marks, weights: schoolBasis?.weights };
}
