"use client";
import Image from "next/image";
import { QRCodeSVG } from "qrcode.react";
import { createElement, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState } from "@/components/EmptyState";
import MaterialIcon from "@/components/MaterialIcon";
import { VideoLessonButton } from "@/components/onboarding/VideoLesson";
import { OwlyHelpLink } from "@/components/owly/OwlyHelpLink";
import { PageErrorBoundary } from "@/components/PageErrorBoundary";
import ReportTemplatesCard from "@/components/reports/ReportTemplatesCard";
import {
  generateNurseryReportBody,
  generateUgandaPrimaryBody,
  ugandaDocumentShell,
} from "@/components/reports/ugandaPrimaryReport";
import { AssessmentMaximumsCard, ReportRowsCard, TermGradeBasisCard } from "@/components/settings/AcademicSettings";
import { useToast } from "@/components/Toast";
import { Card, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/index";
import { PageHeader } from "@/components/ui/PageHeader";
import PersonInitials from "@/components/ui/PersonInitials";
import SearchField from "@/components/ui/SearchField";
import { useAcademic } from "@/lib/academic-context";
import { alevelPoints, collapsePaperRows, isUpperSecondaryClass, PAPER_ASSESSMENT_TYPES } from "@/lib/alevel-report";
import { APP_NAME } from "@/lib/app-name";
import { useAuth } from "@/lib/auth-context";
import {
  type CBCSubjectEntry,
  calculateCBCSubject,
  cbcIdentifierValue,
  combineCBCReportHTML,
  generateCBCReportHTML,
  summarizeCBCSubjects,
} from "@/lib/cbc-report";
import { DEMO_GRADES, DEMO_SUBJECTS } from "@/lib/demo-data";
import { computeFeeClearance, type FeeClearance } from "@/lib/fee-clearance";
import { detectLevelFromClass, type ReportLayoutId, resolveUseBot, SETTING_KEYS } from "@/lib/grading-tracks";
import {
  useClasses,
  useFeeAdjustments,
  useFeePayments,
  useFeeStructure,
  useStaff,
  useStudents,
  useSubjects,
} from "@/lib/hooks";
import { isTimeoutResult, timeoutFallback, withTimeout } from "@/lib/hooks/utils";
import { logger } from "@/lib/logger";
import { mediaUrl } from "@/lib/media-url";
import { openPrintWindow, printWhenReady, writePrintDocument } from "@/lib/print-window";
import { writeAnalysisRemark } from "@/lib/report-analysis";
import { qrBlockHtml, watermarkHtml } from "@/lib/report-brand";
import { competencyBadge, reportGradeColor } from "@/lib/report-card-presentation";
import { buildReportConfigSnapshot } from "@/lib/report-config-snapshot";
import { searchReportList } from "@/lib/report-list";
import {
  suggestClassTeacherRemark,
  suggestCompetencyClassTeacherRemark,
  suggestCompetencyHeadTeacherRemark,
  suggestHeadTeacherRemark,
  suggestSubjectRemark,
} from "@/lib/report-remarks";
import { followingTerm, nextTermRequirements, type ReportRequirement } from "@/lib/report-requirements";
import {
  groupSubjectDetails,
  parseReportRows,
  parseTermGradeBasis,
  REPORT_ROWS_KEY,
  type ReportRowsConfig,
  resolveReportRows,
  TERM_GRADE_BASIS_KEY,
  type TermGradeBasis,
} from "@/lib/report-rows";
import { classicReportSubject, rankCompleteReports, summarizeClassicReport } from "@/lib/report-summary";
import {
  parseReportTemplates,
  REPORT_TEMPLATES_KEY,
  type ReportTemplate,
  TEMPLATE_MARKS,
  templateBasis,
} from "@/lib/report-templates";
import { loadSchoolSettings } from "@/lib/school-settings";
import {
  buildSecondarySummaryMarkup,
  isLowerSecondaryClass,
  SECONDARY_SUMMARY_STYLES,
  summaryAverage,
  summaryBand,
} from "@/lib/secondary-summary-report";
import { canSendSms } from "@/lib/sms-permissions";
import { subjectsForClass, taughtSubjects } from "@/lib/subject-level";
import { supabase } from "@/lib/supabase";
import {
  bucketUgandaSubject,
  type GradeBasisType,
  isPleCoreSubject,
  orderUgandaSubjects,
  rowsForBasis,
  sumUgandaTotals,
  type UgandaSubjectResult,
} from "@/lib/uganda-report";

interface StudentReport {
  studentId: string;
  name: string;
  studentNumber: string;
  pleIndexNumber?: string;
  gender: string;
  photoUrl?: string;
  className: string;
  classTeacherName?: string;
  subjects: {
    subjectId?: string;
    name: string;
    score: number;
    grade: string;
    gradeColor: string;
    competencyLevel?: string;
    competencyNotes?: string;
    teacherRemark?: string;
    teacherInitials?: string;
    isMissing?: boolean;
    /** MID/END/AVG/AGG breakdown for the Uganda print layout (additive). */
    uganda?: UgandaSubjectResult;
  }[];
  assessmentModel?: "secondary_progressive";
  secondaryPoints?: number | null;
  totalMarks: number;
  maxMarks: number;
  average: number;
  position: number;
  division: string;
  classTeacherComment: string;
  hmComment: string;
  feeBalance: number;
  isComplete?: boolean;
  recordedSubjects?: number;
  aggregate?: number | null;
}

const NO_CBC_SCORES =
  "No CBC activity scores for this term. For a marks report, set Report Format to Numerical (Marks).";

function buildSecondaryProgressMarkup(
  report: StudentReport,
  options: {
    schoolName: string;
    schoolCode: string;
    schoolColor: string;
    logoUrl: string;
    photoUrl: string;
    motto: string;
    address: string;
    phone: string;
    email: string;
    classTeacherName: string;
    headTeacherName: string;
    classTeacherSignatureUrl: string;
    headTeacherSignatureUrl: string;
    showMinistryLine: boolean;
    showConduct: boolean;
    behaviour: Record<string, number | null>;
    feeBalance: number | null;
    gradingNote: string;
    assessmentColumns: string[] | null;
    term: number;
    year: string;
    classSize: number;
    classRemark: string;
    headRemark: string;
    template: ReportTemplate | null;
    qrSvg: string;
  },
): string {
  const esc = (value: unknown) =>
    String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\"/g, "&quot;")
      .replace(/'/g, "&#39;");
  const remarkFacts = {
    pupilName: report.name,
    className: report.className,
    classSize: options.classSize,
    average: report.maxMarks > 0 ? report.average : null,
    division: report.division,
    subjects: report.subjects.map((subject) => ({
      name: subject.name,
      avg: subject.uganda?.avg ?? null,
      grade: subject.uganda?.grade ?? subject.grade,
    })),
  };
  const classRemark =
    options.classRemark.trim() || report.classTeacherComment.trim() || suggestClassTeacherRemark(remarkFacts);
  const headRemark = options.headRemark.trim() || report.hmComment.trim() || suggestHeadTeacherRemark(remarkFacts);
  const romanTerm = ({ 1: "I", 2: "II", 3: "III" } as Record<number, string>)[options.term] || String(options.term);
  const date = new Date().toLocaleDateString("en-GB");
  const feeBalance =
    options.feeBalance == null
      ? "Not recorded"
      : options.feeBalance > 0
        ? `UGX ${options.feeBalance.toLocaleString()}`
        : "Cleared";
  const conductRows = Object.entries(options.behaviour)
    .filter(([, rating]) => rating != null)
    .map(([skill, rating]) => `<div class="conduct-item"><span>${esc(skill)}</span><strong>${rating}/5</strong></div>`)
    .join("");
  const template = options.template;
  const conductHtml =
    options.showConduct &&
    (!template || template.extras.includes("conduct")) &&
    (conductRows || !isUpperSecondaryClass(report.className))
      ? `<section class="conduct-section"><h2>Behaviour &amp; Co-curricular</h2>${conductRows || `<p>Not recorded this term.</p>`}</section>`
      : "";
  const assessmentTypes = Array.from(
    new Set(
      report.subjects.flatMap((subject) => (subject.uganda?.assessmentBreakdown || []).map((column) => column.type)),
    ),
  );
  const allColumnKeys = [...assessmentTypes, "grade", "descriptor", "teacherInitials"];
  const visibleColumnKeys = template
    ? [
        ...template.marks,
        ...(template.extras.includes("average") ? ["final_average"] : []),
        ...(template.extras.includes("grade") ? ["grade", "descriptor"] : []),
        ...(template.extras.includes("remarks") ? ["remarks"] : []),
        ...(template.extras.includes("initials") ? ["teacherInitials"] : []),
      ]
    : options.assessmentColumns == null
      ? allColumnKeys
      : allColumnKeys.filter((key) => options.assessmentColumns?.includes(key));
  // A comment a subject teacher typed must reach paper, whichever columns are on.
  if (!template && report.subjects.some((subject) => subject.teacherRemark?.trim())) {
    const before = visibleColumnKeys.indexOf("teacherInitials");
    visibleColumnKeys.splice(before < 0 ? visibleColumnKeys.length : before, 0, "remarks");
  }
  const showsFinalResult = visibleColumnKeys.includes("final_average") || visibleColumnKeys.includes("grade");
  const footerNotes = [
    ...(visibleColumnKeys.includes("holiday_package") ? ["HPG = Holiday Package."] : []),
    ...(visibleColumnKeys.includes("mid_term") ? ["Mock = Mock Examination."] : []),
    ...(visibleColumnKeys.includes("teacherInitials") ? ["TR = subject teacher initials."] : []),
    ...(showsFinalResult
      ? [
          "Grades: A 85–100 · B 75–84 · C 65–74 · D 50–64 · E below 50. Points: A=5, B=4, C=3, D=2, E=1.",
          ...(isUpperSecondaryClass(report.className)
            ? ["Subsidiary subjects earn 1 point for D or better. Papers are averaged."]
            : []),
          options.gradingNote,
        ]
      : []),
  ].filter(Boolean);
  const columnLabels: Record<string, string> = Object.fromEntries(
    report.subjects.flatMap((subject) =>
      (subject.uganda?.assessmentBreakdown || []).map((column) => [column.type, `${column.label} (%)`]),
    ),
  );
  if (template) {
    for (const mark of TEMPLATE_MARKS) columnLabels[mark.key] = `${mark.label} (%)`;
    columnLabels.final_average = "Final (%)";
  }
  Object.assign(columnLabels, {
    grade: "Grade",
    descriptor: "Grade descriptor",
    remarks: "Teacher comment",
    teacherInitials: "TR",
  });
  if (isUpperSecondaryClass(report.className)) {
    Object.assign(columnLabels, { mid_term: "Mock (%)", final_average: "Final (%)" });
  }
  const subjectRows = report.subjects
    .map((subject) => {
      const values = subject.uganda?.assessmentBreakdown || [];
      const cells = visibleColumnKeys
        .map((key) => {
          const value =
            key === "grade"
              ? subject.grade || "—"
              : key === "descriptor"
                ? subject.uganda?.gradeDescriptor || "—"
                : key === "teacherInitials"
                  ? subject.teacherInitials || "—"
                  : key === "remarks"
                    ? subject.teacherRemark || suggestSubjectRemark(subject.uganda?.avg) || "—"
                    : (values.find((item) => item.type === key)?.display ??
                      values.find((item) => item.type === key)?.score ??
                      (key === "final_average"
                        ? subject.uganda?.avg
                        : subject.uganda?.marks?.[key as GradeBasisType]) ??
                      "—");
          const emphasis = ["grade", "final_average"].includes(key) ? " emphasis" : "";
          const numeric = !["descriptor", "teacherInitials", "remarks"].includes(key) ? " numeric" : "";
          return `<td class="${numeric}${emphasis}">${esc(value).replace(/\n/g, "<br>")}</td>`;
        })
        .join("");
      return `<tr><td>${esc(subject.name)}</td>${cells}</tr>`;
    })
    .join("");
  return `<article class="secondary-progress-report" style="--school-color:${esc(options.schoolColor)}">
    <header class="report-header">
      <div class="header-logo">${options.logoUrl ? `<img class="school-logo" src="${esc(options.logoUrl)}" alt="${esc(options.schoolName)} logo">` : ""}</div>
      <div class="header-copy">
        <div class="school-name">${esc(options.schoolName)}</div>
        ${options.motto ? `<div class="motto">“${esc(options.motto)}”</div>` : ""}
        ${options.showMinistryLine ? `<div class="ministry">MINISTRY OF EDUCATION AND SPORTS</div>` : ""}
        <div class="school-details">${esc([options.schoolCode && `SCH. ID: ${options.schoolCode}`, options.phone && `TEL: ${options.phone}`, options.email].filter(Boolean).join(" · "))}</div>
        ${options.address ? `<div class="school-details">${esc(options.address)}</div>` : ""}
        <h1>TERM ${romanTerm} ${template ? esc(template.name.toUpperCase()) : "PROGRESSIVE REPORT"}</h1>
      </div>
      <div class="header-photo">${options.photoUrl ? `<img class="student-photo" src="${esc(options.photoUrl)}" alt="${esc(report.name)}">` : ""}</div>
    </header>
    <section class="student-details">
      <div><small>Name</small><strong>${esc(report.name)}</strong></div>
      <div><small>Term</small><strong>${romanTerm} · ${esc(options.year)}</strong></div>
      <div><small>Date</small><strong>${date}</strong></div>
      <div><small>Learner ID</small><strong>${esc(report.studentNumber)}</strong></div>
      <div><small>Class</small><strong>${esc(report.className)}</strong></div>
      <div><small>Gender</small><strong>${report.gender === "M" ? "Male" : report.gender === "F" ? "Female" : esc(report.gender)}</strong></div>
      <div><small>LIN / AMIS No.</small><strong>${esc(report.pleIndexNumber || "—")}</strong></div>
      <div class="student-position"${template && !template.extras.includes("position") ? ` style="display:none"` : ""}><small>Position</small><strong>${report.position > 0 ? `Class: ${report.position} out of ${options.classSize}` : "Class position: —"}</strong></div>
    </section>
    <table class="grades-table${template ? " custom" : ""}"><thead><tr>
      <th>Subject</th>${visibleColumnKeys
        .map(
          (key) =>
            `<th${template && ["descriptor", "remarks"].includes(key) ? ` style="width:21%"` : ""}>${esc(columnLabels[key] || key)}</th>`,
        )
        .join("")}
    </tr></thead><tbody>${subjectRows}</tbody></table>
    ${showsFinalResult && (!template || template.extras.includes("aggregate")) ? `<div class="points-row"><strong>POINTS</strong><strong>${report.secondaryPoints ?? "—"} POINTS</strong></div>` : ""}
    <section class="remark"><strong>Class teacher’s remarks${options.classTeacherName ? ` · ${esc(options.classTeacherName)}` : ""}</strong><p>${esc(classRemark)}</p></section>
    <section class="remark"><strong>Headteacher’s remarks</strong><p>${esc(headRemark)}</p></section>
    ${conductHtml}
    <section class="report-bottom">
      <div class="fees-balance"><strong>Fees balance:</strong> ${esc(feeBalance)}</div>
      <div class="signature-row">
        <div class="signature">${options.classTeacherSignatureUrl ? `<img src="${esc(options.classTeacherSignatureUrl)}" alt="Class teacher signature">` : `<span class="signature-line"></span>`}<small>Class teacher</small><strong>${esc(options.classTeacherName)}</strong></div>
        <div class="signature">${options.headTeacherSignatureUrl ? `<img src="${esc(options.headTeacherSignatureUrl)}" alt="Headteacher signature">` : `<span class="signature-line"></span>`}<small>Headteacher</small><strong>${esc(options.headTeacherName || "Headteacher")}</strong></div>
      </div>
    </section>
    <div class="stamp-note">NOT VALID WITHOUT THE SCHOOL STAMP</div>
    ${footerNotes.length ? `<footer>${footerNotes.map((note) => esc(note)).join("<br>")}</footer>` : ""}
    ${qrBlockHtml(options.qrSvg)}
    ${watermarkHtml(options.logoUrl)}
  </article>`;
}

const SECONDARY_PROGRESS_STYLES = (schoolColor: string) => `
  @page{size:A4 portrait;margin:8mm}
  *{box-sizing:border-box}
  html{print-color-adjust:exact;-webkit-print-color-adjust:exact}
  body{font:10px Arial,sans-serif;color:#1f2937;margin:0;width:194mm}
  .grades-table.custom th{width:auto}.grades-table.custom th:first-child{width:20%}
  .secondary-progress-report{position:relative;--school-color:${schoolColor};width:194mm;margin:0 auto;padding:0;break-after:page}
  .secondary-progress-report:last-child{break-after:auto}
  .report-header{display:grid;grid-template-columns:62px minmax(0,1fr) 62px;align-items:start;gap:8px;min-height:78px;border:1px solid #cbd5e1;padding:7px 8px;text-align:center}
  .header-logo,.header-photo{display:flex;justify-content:center;align-items:flex-start;min-height:58px}
  .school-logo{max-width:58px;max-height:55px;object-fit:contain}
  .student-photo{width:58px;height:72px;object-fit:cover;border:1px solid #cbd5e1}
  .school-name{font-size:19px;font-weight:bold;color:var(--school-color)}
  .motto{font-style:italic;margin:2px 0}
  .ministry{font-size:9px;font-weight:bold;letter-spacing:.3px;margin:2px 0}
  .school-details{font-size:8px;color:var(--t3, #475569);margin:2px 0}
  .report-header h1{font-size:13px;margin:4px 0 1px;color:var(--school-color);text-decoration:underline}
  .student-details{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0;margin:7px 0;padding:0;border:1px solid #cbd5e1}
  .student-details>div{min-height:30px;padding:4px 6px;border-right:1px solid #e2e8f0;border-bottom:1px solid #e2e8f0}
  .student-details>div:nth-child(3n){border-right:0}
  .student-position{grid-column:span 3}
  .student-details small{display:block;color:#64748b;font-size:8px;text-transform:uppercase;letter-spacing:.3px;margin-bottom:2px}
  .student-details strong{font-size:10px}
  .grades-table{width:100%;table-layout:fixed;border-collapse:collapse;margin:7px 0;font-size:8px}
  .grades-table th{background:var(--school-color);color:white;text-align:left;padding:5px 3px;font-size:7px;text-transform:uppercase;border:1px solid var(--school-color)}
  .grades-table th:nth-child(1){width:22%}.grades-table th:nth-child(2){width:9%}.grades-table th:nth-child(3){width:10%}.grades-table th:nth-child(4){width:9%}.grades-table th:nth-child(5){width:7%}.grades-table th:nth-child(6){width:33%}.grades-table th:nth-child(7){width:10%}
  .grades-table td{border:1px solid #cbd5e1;padding:4px 3px;vertical-align:middle;overflow-wrap:anywhere}
  .grades-table tbody tr:nth-child(even){background:#f8fafc}
  .numeric{text-align:center;white-space:nowrap}.emphasis{font-weight:bold}.teacher-initials{text-align:center;font-weight:bold;white-space:nowrap}
  .points-row{display:flex;gap:32px;align-items:center;border:1px solid #cbd5e1;padding:5px 8px;margin:5px 0;font-size:10px}
  .remark{border:1px solid #cbd5e1;padding:6px 8px;margin:5px 0;min-height:36px}.remark strong{font-size:8px;text-transform:uppercase;color:var(--t3, #475569)}.remark p{margin:4px 0 0;min-height:14px}
  .conduct-section{border:1px solid #cbd5e1;padding:5px 8px;margin:5px 0}.conduct-section h2{font-size:8px;text-transform:uppercase;margin:0 0 4px}.conduct-section p{margin:0;font-size:8px;color:var(--t3, #475569)}.conduct-item{display:inline-flex;gap:6px;min-width:130px;margin:2px 10px 2px 0;font-size:8px}
  .report-bottom{display:grid;grid-template-columns:1fr 2fr;gap:8px;align-items:center;margin-top:5px;min-height:48px}
  .fees-balance{font-size:9px}.stamp-note{margin-top:8px;text-align:center;font-size:7px;letter-spacing:.3px;color:#64748b}
  .signature-row{display:flex;gap:12px;justify-content:space-between}.signature{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;min-width:90px;flex:1;font-size:7px}.signature img{height:24px;max-width:90px;object-fit:contain}.signature-line{width:100%;height:23px;border-bottom:1px solid var(--t3, #475569)}.signature small{margin-top:2px;color:var(--t3, #475569);text-transform:uppercase}.signature strong{font-size:7px}
  footer{border-top:1px solid #cbd5e1;margin-top:5px;padding-top:4px;font-size:7px;color:var(--t3, #475569);line-height:1.35}
  @media print{body{width:auto}.secondary-progress-report{width:100%;break-after:page}.secondary-progress-report:last-child{break-after:auto}}
`;

export default function ReportCardsPage() {
  const { school, user, isDemo } = useAuth();
  // The SMS endpoint only accepts these roles; offering the button to anyone
  // else meant a silent 403 when they pressed it.
  const canSms = canSendSms(user?.role);
  const { academicYear, currentTerm } = useAcademic();
  const toast = useToast();
  const { classes } = useClasses(school?.id);
  const { staff } = useStaff(school?.id);
  const { subjects } = useSubjects(school?.id);
  const { students: classStudents } = useStudents(school?.id, { limit: 5000 });
  const [subjectTeachers, setSubjectTeachers] = useState<Record<string, Record<string, string[]>>>({});
  const { payments } = useFeePayments(school?.id, 1, 5000, true);
  const { feeStructure } = useFeeStructure(school?.id);
  const { adjustments } = useFeeAdjustments(school?.id);

  useEffect(() => {
    let cancelled = false;
    if (!school?.id || isDemo || classes.length === 0) {
      setSubjectTeachers({});
      return;
    }
    void (async () => {
      try {
        const { supabase: sb } = await import("@/lib/supabase");
        const result = await withTimeout(
          sb
            .from("teacher_subjects")
            .select("class_id, subject_id, teacher_id")
            .in(
              "class_id",
              classes.map((entry) => entry.id),
            ),
          10000,
          { data: [], error: null } as any,
        );
        if (result?.error) throw result.error;
        const next: Record<string, Record<string, string[]>> = {};
        for (const assignment of (result?.data || []) as Array<{
          class_id: string;
          subject_id: string;
          teacher_id: string;
        }>) {
          const classMap = (next[assignment.class_id] ||= {});
          classMap[assignment.subject_id] ||= [];
          if (!classMap[assignment.subject_id].includes(assignment.teacher_id)) {
            classMap[assignment.subject_id].push(assignment.teacher_id);
          }
        }
        if (!cancelled) setSubjectTeachers(next);
      } catch (error) {
        logger.warn("Could not load subject teacher assignments for report initials:", error);
        if (!cancelled) setSubjectTeachers({});
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [school?.id, isDemo, classes]);

  const [selectedClass, setSelectedClass] = useState("");
  const [reportFormat, setReportFormat] = useState<"numerical" | "competency" | "both" | "cbc">("numerical");
  const [generated, setGenerated] = useState(false);
  const [hideWithFees, setHideWithFees] = useState(false);
  const [reports, setReports] = useState<StudentReport[]>([]);
  const [progressiveVisibleColumns, setProgressiveVisibleColumns] = useState<string[] | null>(null);
  const [comments, setComments] = useState<Record<string, { classTeacher: string; hm: string }>>({});
  // Remarks that were saved for this class, loaded from report_cards. The
  // comments map above is what the teacher sees; this is what is on the
  // server. Generation must not overwrite it, and a page reload must bring
  // it back.
  const [savedRemarks, setSavedRemarks] = useState<Record<string, { classTeacher: string; hm: string }>>({});
  const [remarksLoaded, setRemarksLoaded] = useState(false);
  // Cards already on file for this class and term (rows in report_cards).
  // Powers the readiness strip; null means "not measured yet".
  const [savedCardCount, setSavedCardCount] = useState<number | null>(null);
  const remarkLoadToken = useRef(0);
  // Behaviour / co-curricular ratings, 1-5. The report printed four empty
  // boxes for every pupil in every school because nothing could be written
  // there; these are what fill them.
  const [behaviour, setBehaviour] = useState<Record<string, Record<string, number | null>>>({});
  const [savingRating, setSavingRating] = useState<string | null>(null);
  // Guards the bulk remark action against silently overwriting a hand-written line.
  const [confirmOverwrite, setConfirmOverwrite] = useState<{ field: "classTeacher" | "hm"; count: number } | null>(
    null,
  );
  const [confirmGenerateAll, setConfirmGenerateAll] = useState(false);
  const [sendingSms, setSendingSms] = useState(false);
  const [printingAll, setPrintingAll] = useState(false);
  const [printProgress, setPrintProgress] = useState<{ current: number; total: number } | null>(null);
  const [hasMissingMarks, setHasMissingMarks] = useState(false);
  // Report cards print published marks only. A school that never publishes can
  // switch this on; the choice is remembered on this device.
  const [includeUnpublished, setIncludeUnpublishedState] = useState(
    () => typeof window !== "undefined" && window.localStorage.getItem("report_include_unpublished") === "1",
  );
  const includeUnpublishedRef = useRef(includeUnpublished);
  const heldBackRef = useRef(0);
  const [heldBackMarks, setHeldBackMarks] = useState(0);
  const setIncludeUnpublished = (value: boolean) => {
    includeUnpublishedRef.current = value;
    setIncludeUnpublishedState(value);
    window.localStorage.setItem("report_include_unpublished", value ? "1" : "0");
  };
  const [generatingAll, setGeneratingAll] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generationProgress, setGenerationProgress] = useState<{
    current: number;
    total: number;
    currentClass: string;
    studentsProcessed: number;
    errors: number;
  }>({ current: 0, total: 0, currentClass: "", studentsProcessed: 0, errors: 0 });
  const [searchQuery, setSearchQuery] = useState("");
  const [urlStudentIds, setUrlStudentIds] = useState<string[]>([]);
  // True when the shown cards were computed from the on-device cache because
  // the network was down or timed out — preview + print work, saving waits.
  const [offlinePreview, setOfflinePreview] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const classId = params.get("class");
    if (classId && classes.some((c) => c.id === classId)) {
      setSelectedClass(classId);
    }
    const studentsParam = params.get("students");
    if (studentsParam) {
      setUrlStudentIds(studentsParam.split(",").filter(Boolean));
    }
  }, [classes]);

  // A class teacher has one class: open on it instead of asking them to pick.
  const autoPickedClass = useRef(false);
  useEffect(() => {
    if (autoPickedClass.current || selectedClass || classes.length !== 1) return;
    if (new URLSearchParams(window.location.search).get("class")) return;
    autoPickedClass.current = true;
    setSelectedClass(classes[0].id);
  }, [classes, selectedClass]);

  const filteredStudents = useMemo(() => {
    if (!selectedClass) return [];
    let list = classStudents.filter((s) => s.class_id === selectedClass);
    if (urlStudentIds.length > 0) {
      const idSet = new Set(urlStudentIds);
      list = list.filter((s) => idSet.has(s.id));
    }
    return list;
  }, [classStudents, selectedClass, urlStudentIds]);

  const selectedClassObj = classes.find((c) => c.id === selectedClass);
  const selectedClassName = selectedClassObj
    ? `${selectedClassObj.name}${selectedClassObj.stream ? ` ${selectedClassObj.stream}` : ""}`
    : "";
  const staffNameById = useMemo(
    () => new Map((staff as Array<{ id: string; full_name: string }>).map((member) => [member.id, member.full_name])),
    [staff],
  );
  const initialsForName = (name: string | undefined) =>
    (name || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .filter((_, index, words) => index === 0 || index === words.length - 1)
      .map((part) => part[0]?.toUpperCase() || "")
      .join("");
  const classTeacherNameFor = (classId: string) => {
    const classTeacherId = classes.find((entry) => entry.id === classId)?.class_teacher_id;
    return classTeacherId ? staffNameById.get(classTeacherId) || "" : "";
  };
  const subjectTeacherInitialsFor = (
    classId: string,
    subjectId: string,
    gradeRows: Array<{ recorded_by?: string | null }>,
  ) => {
    const assignedIds = subjectTeachers[classId]?.[subjectId] || [];
    const teacherIds =
      assignedIds.length > 0 ? assignedIds : (gradeRows.map((row) => row.recorded_by).filter(Boolean) as string[]);
    return [...new Set(teacherIds)]
      .map((teacherId) => initialsForName(staffNameById.get(teacherId)))
      .filter(Boolean)
      .join(", ");
  };
  const selectedClassStage = detectLevelFromClass(selectedClassName);
  const reportSubjects = subjectsForClass(subjects as any[], selectedClassName);
  const selectedForm = Number(selectedClassName.match(/(?:S\.?\s*)(\d+)/i)?.[1] || 0);
  const reportFormatGuidance =
    selectedClassStage === "nursery"
      ? "Nursery: Competency format is recommended. It shows learning areas, ratings, teacher observations and a rating key without percentages or class positions."
      : selectedClassStage === "secondary" && selectedForm >= 1 && selectedForm <= 4
        ? "Lower secondary: CBC/NCDC format can show AOI or identifier evidence, continuous assessment, projects and end-of-term results with a grading key."
        : selectedClassStage === "secondary" && selectedForm >= 5
          ? "Upper secondary: the report shows the holiday package and mock by paper, the final mark, A to E grades and points."
          : selectedClassStage === "primary" && /P\.?\s*[1-3]/i.test(selectedClassName)
            ? "Lower primary: choose competency ratings for thematic learning areas, or use Combined when your school reports both ratings and marks."
            : selectedClassStage === "primary"
              ? "Upper primary: Numerical format supports subject marks and grades; use the competency or combined formats when those ratings are recorded."
              : "Choose a format that matches the assessments and ratings recorded for this class.";

  // What stands between this class and cards going home. One strip, not a
  // scavenger scroll: the headmaster shouldn't have to find the two pupils
  // with missing marks by paging through every card. Counts read the saved
  // rows first (the truth without a network) and the on-screen generation.
  const readiness = useMemo(() => {
    const roster = filteredStudents.length;
    const teacherOutstanding = filteredStudents.filter((s) => !savedRemarks[s.id]?.classTeacher?.trim()).length;
    const hmOutstanding = filteredStudents.filter((s) => !savedRemarks[s.id]?.hm?.trim()).length;
    const incomplete = reports.filter((r) => r.isComplete === false).length;
    const missingMarksCount = reports.filter((r) => r.subjects.some((s) => s.isMissing)).length;
    return {
      roster,
      onFile: savedCardCount ?? (generated && reports.length > 0 ? reports.length : null),
      teacherOutstanding,
      hmOutstanding,
      incomplete,
      missingMarksCount,
    };
  }, [filteredStudents, savedRemarks, reports, savedCardCount, generated]);

  // Fee clearance per pupil, from the same engine the bursar's screen uses
  // (class/boarding/meal applicability, adjustments and opening balance). This
  // is the lawful lever: withholding the REPORT CARD, never the exam sitting.
  const clearanceByStudent = useMemo(() => {
    const paymentsByStudent = new Map<string, typeof payments>();
    payments.forEach((p) => {
      if (!paymentsByStudent.has(p.student_id)) paymentsByStudent.set(p.student_id, []);
      paymentsByStudent.get(p.student_id)!.push(p);
    });
    const adjustmentsByStudent = new Map<string, typeof adjustments>();
    adjustments.forEach((a) => {
      if (!adjustmentsByStudent.has(a.student_id)) adjustmentsByStudent.set(a.student_id, []);
      adjustmentsByStudent.get(a.student_id)!.push(a);
    });
    const map = new Map<string, FeeClearance>();
    classStudents.forEach((s) => {
      map.set(
        s.id,
        computeFeeClearance({
          student: s,
          fees: feeStructure,
          payments: paymentsByStudent.get(s.id) || [],
          adjustments: adjustmentsByStudent.get(s.id) || [],
          academicYear,
          currentTerm,
        }),
      );
    });
    return map;
  }, [classStudents, feeStructure, payments, adjustments, academicYear, currentTerm]);

  const getStudentFeeBalance = useCallback(
    (studentId: string): number => clearanceByStudent.get(studentId)?.balance ?? 0,
    [clearanceByStudent],
  );

  // "Cleared" means a bill was paid. A pupil with no fee set has no bill, so
  // their card says the balance is not recorded.
  const printedFeeBalance = useCallback(
    (studentId: string, balance: number): number | null => {
      const clearance = clearanceByStudent.get(studentId);
      return clearance && clearance.expected === 0 && clearance.paid === 0 ? null : balance;
    },
    [clearanceByStudent],
  );

  const displayedReports = useMemo(() => {
    const eligible = hideWithFees ? reports.filter((r) => getStudentFeeBalance(r.studentId) === 0) : reports;
    return searchReportList(eligible, searchQuery);
  }, [reports, hideWithFees, getStudentFeeBalance, searchQuery]);

  const progressiveColumnOptions = useMemo(() => {
    const labels = new Map<string, string>();
    for (const report of reports) {
      if (report.assessmentModel !== "secondary_progressive") continue;
      for (const subject of report.subjects) {
        for (const column of subject.uganda?.assessmentBreakdown || []) labels.set(column.type, column.label);
      }
    }
    if (labels.size === 0) return [];
    return [
      ...Array.from(labels, ([key, label]) => ({ key, label: `${label} (%)` })),
      { key: "grade", label: "Grade" },
      { key: "descriptor", label: "Grade descriptor" },
      { key: "teacherInitials", label: "Teacher initials (TR)" },
    ];
  }, [reports]);

  const [reportLayout, setReportLayout] = useState<ReportLayoutId>("uganda_classic");
  // S1–S4 reports are built from activity scores and the exam, whatever layout
  // the school uses for its other classes.
  useEffect(() => {
    if (!selectedClassName) return;
    if (detectLevelFromClass(selectedClassName) === "nursery") {
      setReportFormat("competency");
      return;
    }
    setReportFormat(
      !isUpperSecondaryClass(selectedClassName) &&
        (isLowerSecondaryClass(selectedClassName) || reportLayout === "ncdc_cbc")
        ? "cbc"
        : "numerical",
    );
  }, [selectedClassName, reportLayout]);
  // Whether the school runs a beginning-of-term test. Drives whether the printed
  // report has a BOT column at all.
  const [showBot, setShowBot] = useState(true);
  // The school's term-grade recipe (which assessments count and their weights)
  // and report-row grouping (subjects taught separately, graded as one line).
  const [gradeBasis, setGradeBasis] = useState<TermGradeBasis | null>(null);
  // The school's own report layouts; "" prints the standard card.
  const [reportTemplates, setReportTemplates] = useState<ReportTemplate[]>([]);
  const [templateId, setTemplateId] = useState("");
  const activeTemplate =
    reportFormat === "numerical" ? (reportTemplates.find((item) => item.id === templateId) ?? null) : null;
  const [reportRows, setReportRows] = useState<ReportRowsConfig | null>(null);
  useEffect(() => {
    let cancelled = false;
    setReportLayout("uganda_classic");
    setReportFormat("numerical");
    if (!school?.id) return;
    if (isDemo) {
      try {
        const settings = JSON.parse(sessionStorage.getItem("demo-grading-settings") || "{}");
        const layout = settings[SETTING_KEYS.reportLayout] === "ncdc_cbc" ? "ncdc_cbc" : "uganda_classic";
        setReportLayout(layout);
        setReportFormat(layout === "ncdc_cbc" ? "cbc" : "numerical");
        setShowBot(resolveUseBot(settings));
        setGradeBasis(parseTermGradeBasis(settings[TERM_GRADE_BASIS_KEY]));
        setReportRows(parseReportRows(settings[REPORT_ROWS_KEY]));
      } catch {
        setReportFormat("numerical");
      }
      return;
    }
    void withTimeout(loadSchoolSettings(school.id), 10000, {}).then((settings) => {
      if (cancelled) return;
      const resolved = settings[SETTING_KEYS.reportLayout] === "ncdc_cbc" ? "ncdc_cbc" : "uganda_classic";
      setReportLayout(resolved);
      setReportFormat(resolved === "ncdc_cbc" ? "cbc" : "numerical");
      setShowBot(resolveUseBot(settings));
      setGradeBasis(parseTermGradeBasis(settings[TERM_GRADE_BASIS_KEY]));
      setReportRows(parseReportRows(settings[REPORT_ROWS_KEY]));
      setReportTemplates(parseReportTemplates(settings[REPORT_TEMPLATES_KEY]));
    });
    return () => {
      cancelled = true;
    };
  }, [school?.id, isDemo]);

  const stats = useMemo(() => {
    if (reports.length === 0) return { avgTotal: 0, div1: 0, withFees: 0 };

    const completed = reports.filter((report) => report.isComplete !== false && report.maxMarks > 0);
    const avg = completed.length ? completed.reduce((sum, report) => sum + report.average, 0) / completed.length : null;
    const div1 = completed.filter((report) => ["Division 1", "Division I"].includes(report.division)).length;
    const withFees = reports.filter((r) => getStudentFeeBalance(r.studentId) > 0).length;

    return {
      avgTotal: avg === null ? null : Math.round(avg * 10) / 10,
      div1,
      withFees,
    };
  }, [reports, getStudentFeeBalance]);

  // Grades for one class: live from Supabase, falling back to the on-device
  // IndexedDB cache when offline or timed out (a timeout means UNKNOWN, not
  // empty — see isTimeoutResult). Cached rows lack the joined subjects, so
  // subject names are hydrated from the already-loaded subjects list.
  const fetchReportGrades = async (
    classId: string,
    assessmentTypes: string[],
  ): Promise<{ rows: any[]; offline: boolean }> => {
    const result = await fetchReportGradesRaw(classId, assessmentTypes);
    if (includeUnpublishedRef.current) return result;
    // A mark still being typed or awaiting approval must not reach a printed card.
    const rows = result.rows.filter((row) => row.status === "published");
    heldBackRef.current += result.rows.length - rows.length;
    return { ...result, rows };
  };

  const fetchReportGradesRaw = async (
    classId: string,
    assessmentTypes: string[],
  ): Promise<{ rows: any[]; offline: boolean }> => {
    const { supabase: sb } = await import("@/lib/supabase");
    try {
      if (typeof navigator !== "undefined" && !navigator.onLine) throw new Error("offline");
      const res = await withTimeout(
        sb
          .from("grades")
          .select("*, subjects(id, name)")
          .eq("class_id", classId)
          .eq("term", currentTerm)
          .eq("academic_year", academicYear)
          .in("assessment_type", assessmentTypes),
        15000,
        timeoutFallback(),
      );
      if ((res as { error?: unknown })?.error) throw (res as { error: unknown }).error;
      if (isTimeoutResult(res)) throw new Error("timeout");
      return { rows: ((res as { data?: unknown }).data as any[]) || [], offline: false };
    } catch {
      const { offlineDB } = await import("@/lib/offline");
      const cached = await offlineDB.getAll("grades", { class_id: classId });
      const nameById = new Map((subjects as any[]).map((s: any) => [s.id, s.name]));
      const rows = (cached as Record<string, unknown>[])
        .filter(
          (g) =>
            String(g.term) === String(currentTerm) &&
            String(g.academic_year) === String(academicYear) &&
            assessmentTypes.includes(String(g.assessment_type)),
        )
        .map((g) => ({
          ...(g as object),
          subjects: {
            id: g.subject_id,
            name: nameById.get(g.subject_id as string) || (g as any).subject_id || "Subject",
          },
        }));
      return { rows, offline: true };
    }
  };

  async function generateReportsForClass(
    classId: string,
    className: string,
    students: any[],
  ): Promise<{ reports: StudentReport[]; missingMarks: boolean; offline: boolean }> {
    // Nursery cards are ratings only, whatever format is on screen: the marks
    // format never reads them and printed every area "Not assessed".
    const format = detectLevelFromClass(className) === "nursery" ? "competency" : reportFormat;
    if (format === "cbc") {
      return generateCBCReports(classId, className, students);
    }
    let gradesData: any[] = [];
    let competencyData: any[] = [];
    let usedOffline = false;

    if (isDemo) {
      gradesData = DEMO_GRADES.filter((grade) => grade.class_id === classId).map((grade) => {
        const fixtureSubject = DEMO_SUBJECTS.find((subject) => subject.id === grade.subject_id);
        const currentSubject = reportSubjects.find((subject) => subject.name === fixtureSubject?.name);
        return {
          ...grade,
          subject_id: currentSubject?.id || grade.subject_id,
          subjects: currentSubject || fixtureSubject || null,
        };
      });
    } else {
      const main = await fetchReportGrades(classId, [
        "bot",
        "mid_term",
        "ca1",
        "ca2",
        "ca3",
        "ca4",
        "project",
        "exam",
        "u1",
        "u2",
        "eot",
        "holiday_package",
        "hpg",
        "mock",
        "mock_exam",
        ...PAPER_ASSESSMENT_TYPES,
      ]);
      gradesData = main.rows;
      usedOffline = main.offline;

      if (format !== "numerical") {
        const comp = await fetchReportGrades(classId, ["competency"]);
        competencyData = comp.rows;
        usedOffline = usedOffline || comp.offline;
      }
    }

    const studentSubjectScores: Record<
      string,
      Record<
        string,
        {
          name: string;
          rows: {
            assessment_type: string;
            score: number;
            max_score?: number | null;
            teacher_remark?: string | null;
            recorded_by?: string | null;
          }[];
        }
      >
    > = {};
    const studentCompetencies: Record<string, Record<string, { level: string; notes: string; name: string }>> = {};

    for (const g of gradesData) {
      if (!studentSubjectScores[g.student_id]) {
        studentSubjectScores[g.student_id] = {};
      }
      const subjName = g.subjects?.name || subjects.find((s: any) => s.id === g.subject_id)?.name || "Subject";
      if (!studentSubjectScores[g.student_id][g.subject_id]) {
        studentSubjectScores[g.student_id][g.subject_id] = {
          name: subjName,
          rows: [],
        };
      }
      studentSubjectScores[g.student_id][g.subject_id].rows.push({
        assessment_type: g.assessment_type,
        score: g.score == null ? Number.NaN : Number(g.score),
        max_score: g.max_score ?? null,
        teacher_remark: g.teacher_remark ?? null,
        recorded_by: g.recorded_by ?? null,
      });
    }

    for (const c of competencyData) {
      if (!studentCompetencies[c.student_id]) {
        studentCompetencies[c.student_id] = {};
      }
      const subjName = c.subjects?.name || subjects.find((s: any) => s.id === c.subject_id)?.name || "Subject";
      studentCompetencies[c.student_id][c.subject_id] = {
        level: c.competency_level || "not_started",
        notes: c.competency_notes || "",
        name: subjName,
      };
    }

    if (students.length === 0) {
      return { reports: [], missingMarks: false, offline: usedOffline };
    }

    const classHasHolidayPackage = gradesData.some((grade) =>
      ["holiday_package", "hpg"].includes(String(grade.assessment_type).toLowerCase()),
    );
    const classHasMidterm = gradesData.some((grade) =>
      ["mid_term", "mock", "mock_exam"].includes(String(grade.assessment_type).toLowerCase()),
    );
    const upperSecondary = isUpperSecondaryClass(className);
    const secondaryProgressive =
      upperSecondary ||
      (detectLevelFromClass(className) === "secondary" &&
        (Boolean(activeTemplate) ||
          (classHasHolidayPackage && classHasMidterm) ||
          Boolean(gradeBasis?.types.some((type) => type === "holiday_package" || type === "mid_term"))));
    const competencyOnly = format === "competency";
    const classTeacherName = classTeacherNameFor(classId);

    const reportList: StudentReport[] = students.map((student) => {
      const subjScores = studentSubjectScores[student.id] || {};
      const studentComp = studentCompetencies[student.id] || {};
      const subjectDetails = Object.entries(subjScores).map(([subjId, data]) => {
        const { rows: markRows, papers } = upperSecondary
          ? collapsePaperRows(data.rows)
          : { rows: data.rows, papers: {} as Partial<Record<string, string>> };
        const basis = activeTemplate ? templateBasis(activeTemplate, gradeBasis) : gradeBasis;
        const level = detectLevelFromClass(className);
        const result = classicReportSubject(
          activeTemplate ? rowsForBasis(markRows, activeTemplate.marks) : markRows,
          basis,
          { progressive: upperSecondary ? true : level === "primary" ? false : activeTemplate ? true : undefined },
        );
        result.uganda.assessmentBreakdown?.forEach((column) => {
          if (papers[column.type]) column.display = papers[column.type];
        });
        const comp = studentComp[subjId];
        return {
          subjectId: subjId,
          name: data.name,
          score: result.score,
          grade: result.grade,
          gradeColor: reportGradeColor(result.grade),
          competencyLevel: comp?.level,
          competencyNotes: comp?.notes,
          teacherInitials: subjectTeacherInitialsFor(classId, subjId, data.rows),
          isMissing: competencyOnly ? !comp : format === "both" ? result.isMissing || !comp : result.isMissing,
          teacherRemark: data.rows.find((row) => row.teacher_remark?.trim())?.teacher_remark?.trim() || "",
          uganda: result.uganda,
        };
      });

      // A subject the learner does not take must not appear on their report.
      // Start from recorded evidence, then add any subject allocated to this
      // class that has no marks yet (so a partially graded learner still shows
      // the missing subjects instead of looking complete). Fabricating rows for
      // every school subject (the old behaviour) is wrong; fabricating none is
      // also wrong — a missing mark is information, not absence of a subject.
      // Only subjects that belong to this class: a nursery card with nothing
      // fitting allocated lists the learning areas.
      const offered = subjectsForClass(subjects as any[], className);
      const assignedIds = Object.keys(subjectTeachers[classId] || {});
      const classSubjectIds =
        detectLevelFromClass(className) === "nursery"
          ? taughtSubjects(subjects as any[], className, assignedIds).map((subject) => subject.id)
          : assignedIds;
      const allSubjectDetails = [...subjectDetails];
      for (const subjId of classSubjectIds) {
        if (allSubjectDetails.some((sd) => sd.subjectId === subjId)) continue;
        const sub = offered.find((s: any) => s.id === subjId);
        if (!sub) continue;
        allSubjectDetails.push({
          subjectId: subjId,
          name: sub.name,
          score: 0,
          grade: "M.M",
          gradeColor: "text-[var(--amber)]",
          competencyLevel: studentComp[subjId]?.level || "not_started",
          competencyNotes: studentComp[subjId]?.notes || "",
          teacherInitials: subjectTeacherInitialsFor(classId, subjId, []),
          isMissing: !(competencyOnly && studentComp[subjId]),
          teacherRemark: "",
          uganda: bucketUgandaSubject([]),
        });
      }

      // Subjects the school reports as one line (e.g. science and social
      // studies on a P.2 card) fold together here; ungrouped subjects keep
      // their own lines. No configuration → unchanged ladder.
      const classLevel = classes.find((c: any) => c.id === classId)?.level as string | undefined;
      const cardSubjects = competencyOnly
        ? allSubjectDetails
        : groupSubjectDetails(allSubjectDetails, resolveReportRows(reportRows, classLevel));

      const numericalSummary = summarizeClassicReport(cardSubjects, className);
      const competencyRecorded = cardSubjects.filter((subject) => !subject.isMissing).length;
      const summary = competencyOnly
        ? {
            totalMarks: 0,
            maxMarks: 0,
            average: 0,
            recordedSubjects: competencyRecorded,
            isComplete: cardSubjects.length > 0 && competencyRecorded === cardSubjects.length,
            isRankable: false,
            aggregate: null,
            division: "Not applicable",
          }
        : numericalSummary;

      return {
        studentId: student.id,
        name: `${student.first_name} ${student.last_name}`,
        studentNumber: student.student_number || "",
        pleIndexNumber: student.ple_index_number || "",
        gender: student.gender,
        photoUrl: mediaUrl(student.photo_url),
        className,
        classTeacherName,
        subjects: cardSubjects,
        ...(secondaryProgressive ? { assessmentModel: "secondary_progressive" as const } : {}),
        ...(secondaryProgressive
          ? {
              secondaryPoints: upperSecondary
                ? alevelPoints(cardSubjects)
                : cardSubjects.reduce((total, subject) => {
                    const points: Record<string, number> = { A: 5, B: 4, C: 3, D: 2, E: 1 };
                    return total + (points[subject.grade] || 0);
                  }, 0),
            }
          : {}),
        ...summary,
        position: 0,
        division: summary.division,
        classTeacherComment: "",
        hmComment: "",
        feeBalance: getStudentFeeBalance(student.id),
      };
    });

    const rankedReports = competencyOnly
      ? reportList.map((report) => ({ ...report, position: 0 }))
      : rankCompleteReports(reportList);
    // Suggestions are based on recorded marks/competencies and remain editable;
    // saved teacher remarks still take precedence when the comments map merges.
    rankedReports.forEach((r) => {
      r.classTeacherComment = competencyOnly
        ? suggestCompetencyClassTeacherRemark(competencyRemarkFactsFor(r))
        : suggestClassTeacherRemark(remarkFactsFor(r));
      r.hmComment = competencyOnly
        ? suggestCompetencyHeadTeacherRemark(competencyRemarkFactsFor(r))
        : suggestHeadTeacherRemark(remarkFactsFor(r));
    });

    const missing = reportList.some((r) => r.subjects.some((s: any) => s.isMissing));

    return { reports: rankedReports, missingMarks: missing, offline: usedOffline };
  }

  async function generateCBCReports(
    classId: string,
    className: string,
    students: any[],
  ): Promise<{ reports: StudentReport[]; missingMarks: boolean; offline: boolean }> {
    if (students.length === 0) return { reports: [], missingMarks: false, offline: false };
    const classTeacherName = classTeacherNameFor(classId);

    // One cached-or-live fetch, split client-side (was 3 round-trips).
    const fetched = isDemo
      ? { rows: [], offline: false }
      : await fetchReportGrades(classId, [
          "u1",
          "u2",
          "eot",
          "exam",
          "competency",
          "identifier_score",
          "aoi",
          "project",
          "ca1",
          "ca2",
          "ca3",
          "ca4",
          "class_test",
          "saturday",
        ]);

    const reportList: StudentReport[] = students.map((student) => {
      const studentRows = fetched.rows.filter((row: any) => row.student_id === student.id);
      // What the class is taught, plus anything this pupil has marks in.
      const taught = taughtSubjects(subjects as any[], className, Object.keys(subjectTeachers[classId] || {}));
      const marked = (subjects as any[]).filter(
        (subject) => !taught.includes(subject) && studentRows.some((row: any) => row.subject_id === subject.id),
      );
      const subjectsCBC = [...taught, ...marked].map((subject) => {
        const rows = studentRows.filter((row: any) => row.subject_id === subject.id);
        const u1ForSubj = rows.filter((row: any) => row.assessment_type === "u1");
        const u2ForSubj = rows.filter((row: any) => row.assessment_type === "u2");
        const calculation = calculateCBCSubject(rows);
        const grade =
          isLowerSecondaryClass(className) && calculation.totalMark !== null
            ? summaryBand(calculation.totalMark).grade
            : calculation.grade;
        const learningOutcomes: CBCSubjectEntry["learningOutcomes"] = [];
        const maxLen = Math.max(u1ForSubj.length, u2ForSubj.length);
        for (let i = 0; i < maxLen; i++) {
          learningOutcomes.push({
            description: u1ForSubj[i]?.topic_name || u2ForSubj[i]?.topic_name || `Learning outcome ${i + 1}`,
            u1Score: u1ForSubj[i] ? cbcIdentifierValue(u1ForSubj[i]) : null,
            u2Score: u2ForSubj[i] ? cbcIdentifierValue(u2ForSubj[i]) : null,
          });
        }
        for (const row of rows.filter((item: any) =>
          ["competency", "identifier_score", "aoi"].includes(item.assessment_type),
        )) {
          learningOutcomes.push({
            description: row.topic_name || "Learning outcome",
            u1Score: null,
            u2Score: null,
            identifierScore: cbcIdentifierValue(row),
            scoreLabel: row.assessment_type === "aoi" ? "AOI level" : "Identifier level",
          });
        }

        return {
          ...calculation,
          grade,
          subjectId: subject.id,
          name: subject.name,
          score: calculation.totalMark ?? 0,
          gradeColor:
            grade === "A*" || grade === "A"
              ? "text-green-600"
              : grade === "B" || grade === "C"
                ? "text-blue-600"
                : grade === "D" || grade === "E"
                  ? "text-amber-600"
                  : "text-red-500",
          isMissing: calculation.totalMark === null,
          teacherName: u1ForSubj[0]?.teacher_remark ? "Subject Teacher" : "Subject Teacher",
          teacherRemark: rows.find((row: any) => row.teacher_remark?.trim())?.teacher_remark?.trim() || "",
          teacherInitials: subjectTeacherInitialsFor(classId, subject.id, rows),
          learningOutcomes,
        };
      });

      const summary = summarizeCBCSubjects(subjectsCBC);
      // S1–S4 average the same way the printed table does, so remarks match it.
      const printedAverage = isLowerSecondaryClass(className)
        ? summaryAverage(
            subjectsCBC.map((subject) => ({
              name: subject.name,
              a1: subject.u1Average ?? subject.averageIdentifier ?? null,
              a2: subject.u2Average ?? null,
              examPercent: subject.eotScore ?? null,
            })),
          )
        : null;

      return {
        studentId: student.id,
        name: `${student.first_name} ${student.last_name}`,
        studentNumber: student.student_number || "",
        pleIndexNumber: student.ple_index_number || "",
        gender: student.gender,
        photoUrl: mediaUrl(student.photo_url),
        className,
        classTeacherName,
        subjects: subjectsCBC as any,
        totalMarks: summary.totalMarkSum ?? 0,
        maxMarks: summary.recordedSubjects * 100,
        average: printedAverage ?? summary.overallAverage ?? 0,
        isComplete: summary.isComplete,
        recordedSubjects: summary.recordedSubjects,
        position: 0,
        division: printedAverage != null ? summaryBand(printedAverage).grade : summary.averageGrade,
        classTeacherComment: "",
        hmComment: "",
        feeBalance: getStudentFeeBalance(student.id),
      } as StudentReport;
    });

    const rankedReports = rankCompleteReports(reportList);
    // Pre-filled from the pupil's own results, not from a position band. The
    // head-teacher line is left for the head teacher to write -- it is their
    // signature, and auto-filling it with a generated sentence put words in a
    // head teacher's mouth on every report in the school.
    rankedReports.forEach((r) => {
      r.classTeacherComment = suggestClassTeacherRemark(remarkFactsFor(r));
      r.hmComment = suggestHeadTeacherRemark(remarkFactsFor(r));
    });

    const missing = reportList.some((r) => r.subjects.some((s: any) => s.isMissing));
    return { reports: rankedReports, missingMarks: missing, offline: fetched.offline };
  }

  const persistReportCards = async (
    reportList: StudentReport[],
    classId: string,
    gradesFromCache = false,
  ): Promise<{ savedCount: number; failedNames: string[]; queued: boolean }> => {
    // A school layout is a view of some of the marks. It must not replace the
    // saved official card that parents and records rely on.
    if (isDemo || activeTemplate) return { savedCount: 0, failedNames: [], queued: false };
    const persistableReports = reportList.filter((report) => report.isComplete !== false);
    const incompleteNames = reportList.filter((report) => report.isComplete === false).map((report) => report.name);
    const configurationCapturedAt = new Date().toISOString();
    const cardPayloads = persistableReports.map((rpt) => {
      const subjectsJson = rpt.subjects.map((s) => ({
        name: s.name,
        score: s.isMissing ? null : s.score,
        grade: s.grade,
        gradeColor: s.gradeColor,
        competencyLevel: s.competencyLevel,
        competencyNotes: s.competencyNotes,
        teacherRemark: s.teacherRemark,
        uganda: s.uganda,
        isMissing: s.isMissing,
        ...(reportFormat === "cbc"
          ? {
              u1Average: (s as any).u1Average ?? null,
              u2Average: (s as any).u2Average ?? null,
              averageIdentifier: (s as any).averageIdentifier ?? null,
              formativeScore: (s as any).formativeScore ?? null,
              eotScore: (s as any).eotScore ?? null,
              summativeScore: (s as any).summativeScore ?? null,
              projectScore: (s as any).projectScore ?? null,
              continuousAssessmentScore: (s as any).continuousAssessmentScore ?? null,
              learningOutcomes: (s as any).learningOutcomes ?? [],
            }
          : {}),
      }));
      // Prefer the four PLE core subjects (English, Maths, Science, SST).
      // Fall back to all subjects when none are identifiable, so legacy/demo
      // rows without subject codes still aggregate.
      const coreSubjects = rpt.subjects.filter((subject) => isPleCoreSubject(subject));
      const aggregateSubjects = coreSubjects.length > 0 ? coreSubjects : rpt.subjects;
      const rptBest4 =
        rpt.recordedSubjects !== undefined
          ? aggregateSubjects
              .map((subject) => subject.uganda?.agg)
              .filter((points): points is number => points != null)
              .sort((left, right) => left - right)
              .slice(0, 4)
          : aggregateSubjects
              .map((subject) => subject.score)
              .sort((left, right) => right - left)
              .slice(0, 4);
      return {
        school_id: school?.id,
        student_id: rpt.studentId,
        class_id: classId,
        academic_year: academicYear,
        term: currentTerm,
        report_format: reportFormat === "cbc" ? "cbc" : reportFormat === "competency" ? "competency" : "numerical",
        grading_scheme: buildReportConfigSnapshot({
          format: reportFormat,
          layout: reportLayout,
          useBeginningOfTerm: showBot,
          gradeBasis,
          reportRows,
          assessmentModel: rpt.assessmentModel,
          capturedAt: configurationCapturedAt,
        }),
        subjects: subjectsJson,
        aggregate: rpt.recordedSubjects !== undefined ? (rpt.aggregate ?? null) : rptBest4.reduce((a, b) => a + b, 0),
        division: rpt.division,
        best4: rptBest4,
        generated_at: new Date().toISOString(),
        generated_by: user?.full_name || user?.id || "system",
        _name: rpt.name,
      };
    });

    // Offline (or grades served from cache after a timeout): queue cards into
    // IndexedDB (synced by Sync Center on reconnect) instead of burning a
    // timeout per row against a dead network.
    if (gradesFromCache || (typeof navigator !== "undefined" && !navigator.onLine)) {
      const { offlineDB } = await import("@/lib/offline");
      let queued = 0;
      const failedNames: string[] = [...incompleteNames];
      for (const payload of cardPayloads) {
        try {
          const { _name, ...row } = payload as Record<string, unknown> & { _name?: string };
          void _name;
          await offlineDB.save("report_cards", row);
          queued++;
        } catch {
          failedNames.push(String((payload as { _name?: string })._name || "unknown"));
        }
      }
      return { savedCount: queued, failedNames, queued: true };
    }

    const { supabase: sb } = await import("@/lib/supabase");

    let savedCount = 0;
    const failedNames: string[] = [...incompleteNames];

    for (let i = 0; i < cardPayloads.length; i++) {
      const rpt = persistableReports[i];
      const { _name, ...cardPayload } = cardPayloads[i] as Record<string, unknown> & { _name?: string };
      void _name;
      const existingResult = await withTimeout(
        sb
          .from("report_cards")
          .select("id")
          .eq("student_id", rpt.studentId)
          .eq("academic_year", academicYear)
          .eq("term", currentTerm)
          .limit(1),
        10000,
        timeoutFallback(),
      );
      const existingCard = existingResult.data;

      let writeResult: { error?: unknown } | null = null;
      if (existingCard && existingCard.length > 0) {
        writeResult = await withTimeout(
          sb.from("report_cards").update(cardPayload).eq("id", existingCard[0].id),
          15000,
          timeoutFallback(),
        );
      } else {
        writeResult = await withTimeout(sb.from("report_cards").insert(cardPayload), 15000, timeoutFallback());
      }

      if (writeResult?.error) {
        logger.error(`Failed to save report card for ${rpt.name}:`, writeResult.error);
        failedNames.push(rpt.name);
      } else {
        savedCount++;
      }
    }

    return { savedCount, failedNames, queued: false };
  };

  const handleGenerate = async () => {
    if (generating || generatingAll) return;
    if (!selectedClass) {
      toast.error("Please select a class first");
      return;
    }
    if (filteredStudents.length === 0 && !isDemo) {
      toast.error("No students in this class");
      return;
    }

    setGenerating(true);
    heldBackRef.current = 0;
    try {
      const {
        reports: reportList,
        missingMarks,
        offline,
      } = await generateReportsForClass(selectedClass, selectedClassName, filteredStudents);

      if (reportList.length === 0) {
        toast.error("No students found for the selected class");
        return;
      }

      const initialComments: Record<string, { classTeacher: string; hm: string }> = {};
      for (const r of reportList) {
        initialComments[r.studentId] = {
          classTeacher: r.classTeacherComment,
          hm: r.hmComment,
        };
      }

      setHasMissingMarks(missingMarks);
      setHeldBackMarks(heldBackRef.current);
      setReports(reportList);
      setComments(mergeWithSavedRemarks(initialComments));
      setGenerated(true);
      setOfflinePreview(offline);

      const { savedCount, failedNames, queued } = await persistReportCards(reportList, selectedClass, offline);

      if (isDemo) {
        toast.info(`Demo preview generated for ${reportList.length} students. No school records were saved.`);
      } else if (queued) {
        toast.info(
          `Offline — ${savedCount} card${savedCount === 1 ? "" : "s"} queued on this device, will upload on reconnect. Print works now.`,
        );
      } else if (failedNames.length > 0) {
        toast.warning(
          `Saved ${savedCount}/${reportList.length} report cards. Incomplete or unsaved: ${failedNames.slice(0, 3).join(", ")}${
            failedNames.length > 3 ? ` and ${failedNames.length - 3} more` : ""
          }`,
        );
      } else {
        toast.success(`Report cards generated for ${savedCount} students`);
      }
    } catch (err) {
      logger.error("Error generating report cards:", err);
      toast.error("Failed to generate report cards");
    } finally {
      setGenerating(false);
    }
  };

  const handleGenerateAll = async () => {
    if (generating || generatingAll) return;
    if (classes.length === 0) {
      toast.error("No classes available");
      return;
    }

    setGeneratingAll(true);
    heldBackRef.current = 0;
    setOfflinePreview(false);
    setGenerationProgress({
      current: 0,
      total: classes.length,
      currentClass: "",
      studentsProcessed: 0,
      errors: 0,
    });

    const allReports: StudentReport[] = [];
    let totalErrors = 0;
    let totalStudents = 0;
    let totalSaved = 0;
    let totalFailed = 0;
    let totalQueued = 0;

    for (let i = 0; i < classes.length; i++) {
      const c = classes[i];
      const className = `${c.name}${c.stream ? ` ${c.stream}` : ""}`;

      setGenerationProgress((prev) => ({
        ...prev,
        current: i + 1,
        currentClass: className,
      }));

      const studentsForClass = classStudents.filter((s) => s.class_id === c.id);

      if (studentsForClass.length === 0) {
        continue;
      }

      try {
        const { reports: classReports, offline: classOffline } = await generateReportsForClass(
          c.id,
          className,
          studentsForClass,
        );

        allReports.push(...classReports);
        totalStudents += classReports.length;
        setGenerationProgress((prev) => ({
          ...prev,
          studentsProcessed: totalStudents,
        }));

        if (classOffline) {
          // Offline: queue into IndexedDB (synced on reconnect), skip the
          // per-row live saves — each would burn a timeout.
          const queued = await persistReportCards(classReports, c.id, true);
          totalQueued += queued.savedCount;
          totalFailed += queued.failedNames.length;
          setOfflinePreview(true);
        } else {
          const { savedCount, failedNames } = await persistReportCards(classReports, c.id, false);
          totalSaved += savedCount;
          totalFailed += failedNames.length;
        }
      } catch (err) {
        logger.error(`Error generating reports for class ${className}:`, err);
        totalErrors++;
        setGenerationProgress((prev) => ({
          ...prev,
          errors: totalErrors,
        }));
      }
    }

    setGeneratingAll(false);

    if (allReports.length > 0) {
      const initialComments: Record<string, { classTeacher: string; hm: string }> = {};
      for (const r of allReports) {
        initialComments[r.studentId] = {
          classTeacher: r.classTeacherComment,
          hm: r.hmComment,
        };
      }

      const hasMissing = allReports.some((r) => r.subjects.some((s: any) => s.isMissing));

      setHasMissingMarks(hasMissing);
      setHeldBackMarks(heldBackRef.current);
      setReports(allReports);
      setComments(mergeWithSavedRemarks(initialComments));
      setGenerated(true);

      if (isDemo) {
        toast.info(`Demo preview generated for ${allReports.length} students. No school records were saved.`);
      } else if (totalQueued > 0) {
        toast.info(
          `Offline — ${totalQueued} cards queued on this device across ${classes.length} classes, will upload on reconnect. Print works now.`,
        );
      } else if (totalFailed > 0) {
        toast.warning(
          `Report cards generated for ${totalSaved} students across ${classes.length} classes. ${totalFailed} could not be saved${
            totalErrors > 0 ? `, and ${totalErrors} class${totalErrors > 1 ? "es" : ""} failed to generate` : ""
          }.`,
        );
      } else if (totalErrors > 0) {
        toast.warning(
          `Generated and saved ${totalSaved} report cards, but ${totalErrors} class${totalErrors > 1 ? "es" : ""} failed to generate.`,
        );
      } else {
        toast.success(`Report cards generated and saved for ${totalSaved} students across ${classes.length} classes`);
      }
    } else {
      toast.error("No reports could be generated for any class");
    }
  };

  /**
   * Merge freshly generated remark text with what is already saved. A saved
   * remark always wins: the teacher wrote it, the generator only proposed it.
   */
  const mergeWithSavedRemarks = (
    generated: Record<string, { classTeacher: string; hm: string }>,
  ): Record<string, { classTeacher: string; hm: string }> => {
    const merged: Record<string, { classTeacher: string; hm: string }> = { ...generated };
    for (const [studentId, saved] of Object.entries(savedRemarks)) {
      merged[studentId] = {
        classTeacher: saved.classTeacher,
        hm: saved.hm,
      };
    }
    return merged;
  };

  const handleCommentChange = (studentId: string, field: "classTeacher" | "hm", value: string) => {
    setComments((prev) => ({
      ...prev,
      [studentId]: { ...prev[studentId], [field]: value },
    }));
  };

  /**
   * Write remarks to the report_cards row for this pupil and term.
   *
   * Upsert on (student_id, academic_year, term) so a remark written before
   * the cards were generated still lands -- the row appears with the remark
   * on it, and the later "Generate" fills in the rest of the card. The
   * remark columns are deliberately NOT part of the generate payload, so
   * regenerating a card never wipes a teacher's words.
   */
  const persistRemarks = async (changes: { studentId: string; field: "classTeacher" | "hm"; value: string }[]) => {
    if (isDemo) {
      // A demo user has no row of their own, so there is nowhere to save.
      // Say so once, rather than failing silently on every keystroke.
      toast.info("Demo mode: remarks are not saved to a school record.");
      return;
    }
    if (!school?.id || !selectedClass || changes.length === 0) return;
    try {
      const { supabase: sb } = await import("@/lib/supabase");
      for (const change of changes) {
        const column = change.field === "classTeacher" ? "class_teacher_remark" : "head_teacher_remark";
        const result = await withTimeout(
          sb.from("report_cards").upsert(
            {
              school_id: school.id,
              student_id: change.studentId,
              class_id: selectedClass,
              academic_year: academicYear,
              term: currentTerm,
              [column]: change.value,
              remark_updated_at: new Date().toISOString(),
            },
            { onConflict: "student_id,academic_year,term" },
          ),
          10000,
          timeoutFallback(),
        );
        if (isTimeoutResult(result)) {
          toast.error("Saving is taking too long. Check your connection before leaving this page.");
          return;
        }
        if (result.error) {
          logger.error("Failed to save remark:", result.error);
          toast.error("The remark could not be saved. It will be lost when you leave this page.");
          return;
        }
      }
      setSavedRemarks((prev) => {
        const next = { ...prev };
        for (const change of changes) {
          next[change.studentId] = {
            classTeacher: change.field === "classTeacher" ? change.value : (next[change.studentId]?.classTeacher ?? ""),
            hm: change.field === "hm" ? change.value : (next[change.studentId]?.hm ?? ""),
          };
        }
        return next;
      });
    } catch (err) {
      logger.error("Failed to save remark:", err);
      toast.error("The remark could not be saved.");
    }
  };

  /**
   * Load the remarks already written for this class, so a teacher who comes
   * back tomorrow finds their words where they left them.
   */
  const loadSavedRemarks = useCallback(async () => {
    const requestToken = ++remarkLoadToken.current;
    setRemarksLoaded(false);
    setSavedRemarks({});
    setSavedCardCount(null);
    if (!school?.id || !selectedClass) {
      setRemarksLoaded(true);
      return;
    }
    if (isDemo) {
      setSavedCardCount(0);
      setRemarksLoaded(true);
      return;
    }
    try {
      const { supabase: sb } = await import("@/lib/supabase");
      const { data, error } = await withTimeout(
        sb
          .from("report_cards")
          .select("student_id, class_teacher_remark, head_teacher_remark, remark_updated_at")
          .eq("class_id", selectedClass)
          .eq("academic_year", academicYear)
          .eq("term", currentTerm),
        10000,
        timeoutFallback(),
      );
      if (requestToken !== remarkLoadToken.current) return;
      if (error) {
        logger.error("Failed to load saved remarks:", error);
        setRemarksLoaded(true);
        return;
      }
      const rows = data || [];
      const loaded: Record<string, { classTeacher: string; hm: string }> = {};
      for (const row of rows) {
        const classTeacher = row.class_teacher_remark || "";
        const hm = row.head_teacher_remark || "";
        if (!classTeacher && !hm && !row.remark_updated_at) continue;
        loaded[row.student_id] = { classTeacher, hm };
      }
      setSavedRemarks(loaded);
      setSavedCardCount(rows.length);
      // Anything already saved wins over the freshly generated text.
      if (Object.keys(loaded).length > 0) {
        setComments((prev) => {
          const next = { ...prev };
          for (const [studentId, remark] of Object.entries(loaded)) {
            next[studentId] = {
              classTeacher: remark.classTeacher,
              hm: remark.hm,
            };
          }
          return next;
        });
      }
    } catch (err) {
      if (requestToken !== remarkLoadToken.current) {
        logger.error("Failed to load saved remarks:", err);
        return;
      }
      // Offline (or the fetch timed out): the on-device cache holds the rows
      // queued by earlier generations. Reading them keeps the readiness
      // numbers on screen instead of showing blanks that say "you have no
      // cards" when the truth is "you have no network".
      try {
        const { offlineDB } = await import("@/lib/offline");
        const cached = await offlineDB.getAll("report_cards", {
          class_id: selectedClass,
          academic_year: academicYear,
          term: currentTerm,
        });
        const rows = cached || [];
        const loaded: Record<string, { classTeacher: string; hm: string }> = {};
        for (const row of rows) {
          const classTeacher = (row.class_teacher_remark as string) || "";
          const hm = (row.head_teacher_remark as string) || "";
          if (!classTeacher && !hm) continue;
          loaded[String(row.student_id)] = { classTeacher, hm };
        }
        setSavedRemarks(loaded);
        setSavedCardCount(rows.length);
        if (Object.keys(loaded).length > 0) {
          setComments((prev) => {
            const next = { ...prev };
            for (const [studentId, remark] of Object.entries(loaded)) {
              next[studentId] = { classTeacher: remark.classTeacher, hm: remark.hm };
            }
            return next;
          });
        }
      } catch (cacheErr) {
        logger.warn("Saved remarks cache fallback failed:", cacheErr);
      }
      if (requestToken === remarkLoadToken.current) logger.error("Failed to load saved remarks:", err);
    } finally {
      if (requestToken === remarkLoadToken.current) setRemarksLoaded(true);
    }
  }, [school?.id, selectedClass, academicYear, currentTerm, isDemo]);

  useEffect(() => {
    void loadSavedRemarks();
  }, [loadSavedRemarks]);

  const handleCommentBlur = (studentId: string, field: "classTeacher" | "hm") => {
    if (!remarksLoaded) return;
    void persistRemarks([{ studentId, field, value: comments[studentId]?.[field] ?? "" }]);
  };

  /** A subject remark lives on the pupil's marks for that subject and term. */
  const saveSubjectRemark = async (studentId: string, subjectId: string, value: string) => {
    if (isDemo) {
      toast.info("Demo mode: remarks are not saved to a school record.");
      return;
    }
    if (!school?.id || !selectedClass) return;
    try {
      const { supabase: sb } = await import("@/lib/supabase");
      const result = await withTimeout(
        sb
          .from("grades")
          .update({ teacher_remark: value || null })
          .eq("student_id", studentId)
          .eq("subject_id", subjectId)
          .eq("class_id", selectedClass)
          .eq("term", currentTerm)
          .eq("academic_year", academicYear)
          .select("id"),
        10000,
        timeoutFallback(),
      );
      if (isTimeoutResult(result) || result.error || !result.data?.length) {
        if (!isTimeoutResult(result) && result.error) logger.error("Failed to save subject remark:", result.error);
        toast.error("The subject remark could not be saved.");
        return;
      }
      setReports((prev) =>
        prev.map((report) =>
          report.studentId === studentId
            ? {
                ...report,
                subjects: report.subjects.map((subject) =>
                  subject.subjectId === subjectId ? { ...subject, teacherRemark: value } : subject,
                ),
              }
            : report,
        ),
      );
    } catch (err) {
      logger.error("Failed to save subject remark:", err);
      toast.error("The subject remark could not be saved.");
    }
  };

  const BEHAVIOUR_SKILLS = ["Discipline", "Cleanliness", "Responsibility", "Sports"];

  useEffect(() => {
    if (!selectedClass || !school?.id) {
      setBehaviour({});
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const { supabase: sb } = await import("@/lib/supabase");
        const { data } = await sb
          .from("student_behaviour_ratings")
          .select("student_id, skill, rating")
          .eq("class_id", selectedClass)
          .eq("academic_year", academicYear)
          .eq("term", currentTerm);
        if (cancelled) return;
        const next: Record<string, Record<string, number | null>> = {};
        for (const row of (data ?? []) as Array<{ student_id: string; skill: string; rating: number }>) {
          next[row.student_id] = { ...(next[row.student_id] ?? {}), [row.skill]: row.rating };
        }
        setBehaviour(next);
      } catch {
        // A missing ratings table must not break the report -- the grid simply
        // prints as unrecorded, which is what it did before this existed.
        if (!cancelled) setBehaviour({});
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedClass, currentTerm, academicYear, school?.id]);

  /** Rate one skill. Clearing it deletes the row rather than storing a null. */
  const handleRate = async (studentId: string, skill: string, rating: number | null) => {
    const key = `${studentId}:${skill}`;
    setSavingRating(key);
    setBehaviour((prev) => ({
      ...prev,
      [studentId]: { ...(prev[studentId] ?? {}), [skill]: rating },
    }));
    try {
      const { supabase: sb } = await import("@/lib/supabase");
      if (rating === null) {
        await sb
          .from("student_behaviour_ratings")
          .delete()
          .eq("student_id", studentId)
          .eq("skill", skill)
          .eq("academic_year", academicYear)
          .eq("term", currentTerm);
      } else {
        const { error } = await sb.from("student_behaviour_ratings").upsert(
          {
            school_id: school?.id,
            student_id: studentId,
            class_id: selectedClass,
            academic_year: academicYear,
            term: currentTerm,
            skill,
            rating,
            recorded_by: user?.id,
          },
          { onConflict: "student_id,academic_year,term,skill" },
        );
        if (error) throw error;
      }
    } catch {
      toast.error("Could not save that rating. Check your connection and try again.");
      // Put the optimistic value back the way it was, so the UI never claims a
      // rating was saved when it was not.
      setBehaviour((prev) => {
        const next = { ...prev, [studentId]: { ...(prev[studentId] ?? {}) } };
        void (async () => {
          try {
            const { supabase: sb } = await import("@/lib/supabase");
            const { data } = await sb
              .from("student_behaviour_ratings")
              .select("skill, rating")
              .eq("student_id", studentId)
              .eq("academic_year", academicYear)
              .eq("term", currentTerm);
            const restored: Record<string, number | null> = {};
            for (const row of (data ?? []) as Array<{ skill: string; rating: number }>) {
              restored[row.skill] = row.rating;
            }
            next[studentId] = restored;
            setBehaviour((prev2) => ({ ...prev2, [studentId]: restored }));
          } catch {
            /* leave the optimistic value; the refetch on next visit corrects it */
          }
        })();
        return next;
      });
    } finally {
      setSavingRating(null);
    }
  };

  /** Everything the remark writer needs, pulled from one report row. */
  const remarkFactsFor = (report: StudentReport) => ({
    pupilName: report.name,
    className: report.className,
    position: typeof report.position === "number" && report.position > 0 ? report.position : null,
    classSize: filteredStudents.length,
    average: typeof report.average === "number" && report.average > 0 ? report.average : null,
    division: report.division || null,
    subjects: (report.subjects ?? [])
      .filter((subject) => subject?.uganda)
      .map((subject) => ({
        name: subject.name,
        avg: subject.uganda?.avg ?? null,
        grade: subject.uganda?.grade ?? subject.grade,
      })),
  });
  const competencyRemarkFactsFor = (report: StudentReport) => ({
    pupilName: report.name,
    learningAreas: report.subjects.map((subject) => ({
      name: subject.name,
      level: subject.competencyLevel,
      observation: subject.competencyNotes,
    })),
  });

  /**
   * Draft both remarks for every report on screen, in one action.
   *
   * A head teacher closing a term has one report per child per class and no
   * time to write them individually, so the realistic workflow is: press this,
   * read what it produced, edit the few that need a human sentence, print.
   * Anything already typed is left alone unless the teacher confirms the
   * overwrite, because silently replacing a sentence somebody wrote by hand is
   * worse than leaving it blank.
   */
  const handleSuggestAllComments = (field: "classTeacher" | "hm", overwrite: boolean) => {
    if (displayedReports.length === 0) return;
    const written = displayedReports.filter((report) => comments[report.studentId]?.[field]?.trim());
    if (written.length > 0 && !overwrite) {
      setConfirmOverwrite({ field, count: written.length });
      return;
    }
    setComments((prev) => {
      const next = { ...prev };
      for (const report of displayedReports) {
        const facts = analysisFactsFor(report);
        next[report.studentId] = {
          ...next[report.studentId],
          classTeacher:
            field === "classTeacher" ? writeAnalysisRemark(facts) : (next[report.studentId]?.classTeacher ?? ""),
          hm: field === "hm" ? writeAnalysisRemark(facts) : (next[report.studentId]?.hm ?? ""),
        };
      }
      return next;
    });
    setConfirmOverwrite(null);
    toast.success(
      `Drafted ${field === "hm" ? "head teacher" : "class teacher"} remarks for ${displayedReports.length} pupils. Review before printing.`,
    );
  };

  /** Facts for the analysis writer, including class averages where known. */
  const analysisFactsFor = (report: StudentReport) => {
    const classMarkTotals = new Map<string, number[]>();
    for (const other of displayedReports) {
      for (const subject of other.subjects ?? []) {
        const avg = subject?.uganda?.avg;
        if (typeof avg === "number") {
          const list = classMarkTotals.get(subject.name) ?? [];
          list.push(avg);
          classMarkTotals.set(subject.name, list);
        }
      }
    }
    const classAverages = new Map<string, number>();
    for (const [subject, marks] of classMarkTotals) {
      classAverages.set(subject, marks.reduce((a, b) => a + b, 0) / marks.length);
    }
    return {
      pupilName: report.name,
      average: typeof report.average === "number" && report.average > 0 ? report.average : null,
      division: report.division || null,
      position: typeof report.position === "number" && report.position > 0 ? report.position : null,
      classSize: displayedReports.length || null,
      subjects: (report.subjects ?? [])
        .filter((subject) => subject?.uganda)
        .map((subject) => ({
          name: subject.name,
          bot: subject.uganda?.mid ?? null,
          mot: subject.uganda?.mot ?? null,
          eot: subject.uganda?.end ?? null,
          avg: subject.uganda?.avg ?? null,
          classAverage: classAverages.get(subject.name) ?? null,
        })),
    };
  };

  /**
   * Fill both remark boxes from what the report already says -- attendance,
   * average, class position, and which subjects carried the pupil.
   *
   * This used to band the child by class position and write one of four fixed
   * sentences, into *both* boxes. Every child in the top five received
   * "Excellent performance. Keep it up!" twice, which reads as if nobody read
   * the report. These are suggestions: the teacher edits them, or clears them.
   */
  const handleSuggestComment = (report: StudentReport) => {
    const facts = {
      pupilName: report.name,
      className: report.className,
      position: typeof report.position === "number" && report.position > 0 ? report.position : null,
      classSize: displayedReports.length || null,
      average: typeof report.average === "number" ? report.average : null,
      division: report.division || null,
      subjects: (report.subjects ?? [])
        .filter((subject) => subject?.uganda)
        .map((subject) => ({
          name: subject.name,
          avg: subject.uganda?.avg ?? null,
          grade: subject.uganda?.grade ?? subject.grade,
        })),
    };
    setComments((prev) => ({
      ...prev,
      [report.studentId]: {
        classTeacher: suggestClassTeacherRemark(facts),
        hm: suggestHeadTeacherRemark(facts),
      },
    }));
    toast.info("Suggested from this pupil's results — edit before printing.");
  };

  // Term attendance + next-term start for the Uganda print layout. Best
  // effort: any failure yields blanks ("—"), never zeros or thrown errors.
  // Batched per class so print-all pays one attendance query, not hundreds.
  const fetchUgandaBatch = async (
    classId: string,
  ): Promise<{
    byStudent: Map<string, { present: number; total: number }>;
    nextTermBegins: string | null;
    termEnds?: string | null;
    requirements?: string[];
  }> => {
    const empty = {
      byStudent: new Map<string, { present: number; total: number }>(),
      nextTermBegins: null as string | null,
    };
    if (isDemo || !school?.id || !classId) return empty;
    try {
      const { supabase: sb } = await import("@/lib/supabase");
      const termsRes = await withTimeout(
        sb
          .from("academic_terms")
          .select("term_number,start_date,end_date,academic_year")
          .eq("school_id", school.id)
          .then((r) => {
            if (r.error) throw r.error;
            return r.data ?? [];
          }),
        8000,
        null,
      );
      if (!termsRes) return empty;
      type TermRow = { term_number: number; start_date: string; end_date: string; academic_year: string };
      const next = followingTerm(Number(currentTerm), String(academicYear));
      const terms = termsRes as TermRow[];
      const current = terms.find(
        (t) => String(t.academic_year) === String(academicYear) && Number(t.term_number) === Number(currentTerm),
      );
      const following = terms.find((t) => String(t.academic_year) === next.year && Number(t.term_number) === next.term);
      const requirementRows = await withTimeout(
        sb
          .from("requirement_items")
          .select("class_id,name,is_mandatory,is_monetary,amount,unit,term,academic_year")
          .eq("school_id", school.id)
          .is("deleted_at", null)
          .order("display_order", { ascending: true })
          .then((r) => (r.error ? [] : ((r.data ?? []) as ReportRequirement[]))),
        8000,
        [] as ReportRequirement[],
      );
      const requirements = nextTermRequirements(requirementRows, classId, Number(currentTerm), String(academicYear));
      const nextTermBegins = following?.start_date
        ? new Date(`${following.start_date}T00:00:00`).toLocaleDateString("en-GB")
        : null;
      const termEnds = current?.end_date ? new Date(`${current.end_date}T00:00:00`).toLocaleDateString("en-GB") : null;
      if (!current?.start_date || !current?.end_date)
        return { byStudent: empty.byStudent, nextTermBegins, termEnds, requirements };
      const attRes = await withTimeout(
        sb
          .from("attendance")
          .select("student_id,date,status")
          .eq("class_id", classId)
          .gte("date", current.start_date)
          .lte("date", current.end_date)
          .limit(10000)
          .then((r) => {
            if (r.error) throw r.error;
            return (r.data ?? []) as { student_id: string; date: string; status: string }[];
          }),
        12000,
        null,
      );
      if (!attRes) return { byStudent: empty.byStudent, nextTermBegins, termEnds, requirements };
      const days = new Set(attRes.map((r) => r.date)).size;
      const byStudent = new Map<string, { present: number; total: number }>();
      for (const row of attRes) {
        if (row.status !== "present") continue;
        const entry = byStudent.get(row.student_id) ?? { present: 0, total: days };
        entry.present += 1;
        byStudent.set(row.student_id, entry);
      }
      return { byStudent, nextTermBegins, termEnds, requirements };
    } catch (err) {
      logger.warn("Uganda report context unavailable, printing with blanks:", err);
      return { byStudent: new Map(), nextTermBegins: null };
    }
  };

  const buildUgandaBody = async (
    report: StudentReport,
    ctx: {
      byStudent: Map<string, { present: number; total: number }>;
      nextTermBegins: string | null;
      termEnds?: string | null;
      requirements?: string[];
    },
  ): Promise<string> => {
    // P1–P3 in competency format: ratings and observations, no marks or positions.
    const lowerPrimaryRatings = reportFormat === "competency" && /^\s*P\.?\s*[1-3](?!\d)/i.test(report.className);
    if (selectedClassStage === "nursery" || lowerPrimaryRatings) {
      const att = ctx.byStudent.get(report.studentId);
      return generateNurseryReportBody({
        title: lowerPrimaryRatings ? "LOWER PRIMARY PROGRESS REPORT" : undefined,
        school: {
          name: school?.name || "SCHOOL NAME",
          address: (school as any)?.address || "",
          phone: school?.phone || school?.email || "",
          motto: (school as any)?.school_motto || (school as any)?.motto || "",
          logoUrl: school?.logo_url || "",
          primaryColor: school?.primary_color || "",
          sigClassUrl: mediaUrl((school as any)?.signature_class_teacher_url),
          sigHeadUrl: mediaUrl((school as any)?.signature_headteacher_url),
        },
        pupil: {
          name: report.name,
          studentNumber: report.studentNumber,
          gender: report.gender === "M" ? "Male" : report.gender === "F" ? "Female" : report.gender || "",
          className: report.className,
          photoUrl: report.photoUrl || "",
          term: currentTerm,
          year: academicYear,
          attendancePresent: att?.present ?? null,
          attendanceTotal: att && att.total > 0 ? att.total : null,
        },
        subjects: report.subjects.map((s) => ({
          name: s.name,
          bot: null,
          mot: null,
          eot: null,
          avg: null,
          agg: null,
          grade: s.grade,
          remarks: s.competencyNotes || "",
          competencyLevel: s.competencyLevel,
          competencyNotes: s.competencyNotes,
        })) as any,
        totals: { midTotal: null, endTotal: null, avgMean: null, aggSum: null, division: "" },
        comments: {
          classTeacher: comments[report.studentId]?.classTeacher || report.classTeacherComment || "",
          hm: comments[report.studentId]?.hm || report.hmComment || "",
        },
        behaviour: behaviour[report.studentId]
          ? Object.entries(behaviour[report.studentId]).map(([skill, rating]) => ({ skill, rating: rating as number }))
          : [],
        feeBalance: printedFeeBalance(report.studentId, report.feeBalance),
        nextTermBegins: ctx.nextTermBegins,
        qrSvg: reportQrSvg(report),
      });
    }
    const studentComment = comments[report.studentId] || { classTeacher: "", hm: "" };
    const remarkFacts = {
      pupilName: report.name,
      className: report.className,
      classSize: filteredStudents.length,
      average: report.maxMarks > 0 ? report.average : null,
      division: report.division,
      subjects: report.subjects.map((subject) => ({
        name: subject.name,
        avg: subject.uganda?.avg ?? null,
        grade: subject.uganda?.grade ?? subject.grade,
      })),
    };
    const classTeacherComment =
      studentComment.classTeacher.trim() || report.classTeacherComment.trim() || suggestClassTeacherRemark(remarkFacts);
    const headTeacherComment =
      studentComment.hm.trim() || report.hmComment.trim() || suggestHeadTeacherRemark(remarkFacts);
    const raw = report.subjects.map((s) => ({
      name: s.name,
      bot: s.uganda?.mid ?? null,
      mot: s.uganda?.mot ?? null,
      eot: s.uganda?.end ?? null,
      avg: s.uganda?.avg ?? null,
      agg: s.uganda?.agg ?? null,
      grade: s.uganda?.grade ?? "—",
      remarks: s.teacherRemark || s.competencyNotes || suggestSubjectRemark(s.uganda?.avg),
      initials: s.teacherInitials || "",
      marks: s.uganda?.marks,
    }));
    // With configured report rows the card's line order IS the school's
    // chosen order — the canonical subject re-sort would scatter grouped
    // lines like "Science and Social Studies" to the bottom.
    const groupedActive = resolveReportRows(reportRows, (selectedClassObj as any)?.level).length > 0;
    const ordered = groupedActive ? raw : orderUgandaSubjects(raw);
    const totals = sumUgandaTotals(
      ordered.map((subject) => ({ mid: subject.bot, end: subject.eot, avg: subject.avg, agg: subject.agg })),
    );
    const att = ctx.byStudent.get(report.studentId);
    return generateUgandaPrimaryBody({
      title:
        activeTemplate?.name.toUpperCase() ??
        (selectedClassStage === "secondary" ? "STUDENT'S PROGRESS REPORT" : undefined),
      template: activeTemplate ?? undefined,
      qrSvg: reportQrSvg(report),
      school: {
        name: school?.name || "SCHOOL NAME",
        address: (school as any)?.address || "",
        phone: (school as any)?.phone || "",
        email: school?.email || "",
        classTeacherName: report.classTeacherName || classTeacherNameFor(selectedClass),
        headTeacherName: (school as any)?.principal_name || "",
        motto: (school as any)?.school_motto || (school as any)?.motto || "",
        logoUrl: school?.logo_url || "",
        primaryColor: school?.primary_color || "",
        sigClassUrl: mediaUrl((school as any)?.signature_class_teacher_url),
        sigHeadUrl: mediaUrl((school as any)?.signature_headteacher_url),
      },
      pupil: {
        name: report.name,
        studentNumber: report.studentNumber,
        gender: report.gender === "M" ? "Male" : report.gender === "F" ? "Female" : report.gender || "",
        className: report.className,
        photoUrl: report.photoUrl || "",
        term: currentTerm,
        year: academicYear,
        attendancePresent: att?.present ?? null,
        attendanceTotal: att && att.total > 0 ? att.total : null,
      },
      subjects: ordered,
      totals:
        report.recordedSubjects === undefined
          ? totals
          : { ...totals, aggSum: report.aggregate ?? null, division: report.division },
      comments: { classTeacher: classTeacherComment, hm: headTeacherComment },
      behaviour:
        activeTemplate && !activeTemplate.extras.includes("conduct")
          ? []
          : BEHAVIOUR_SKILLS.map((skill) => ({
              skill,
              rating: behaviour[report.studentId]?.[skill] ?? null,
            })),
      showBot,
      // Schools that do not rank pupils switch this off.
      position:
        (school as any)?.show_position_in_report !== false &&
        (!activeTemplate || activeTemplate.extras.includes("position")) &&
        report.position > 0
          ? report.position
          : null,
      feeBalance: printedFeeBalance(report.studentId, report.feeBalance),
      nextTermBegins: ctx.nextTermBegins,
      requirements: ctx.requirements,
      termEnds: ctx.termEnds,
      classSize: filteredStudents.length,
    });
  };

  const openUgandaPrintWindow = async (title: string, bodyHtml: string, existingWindow?: Window) => {
    const printWindow = existingWindow || window.open("", "_blank");
    if (!printWindow) return false;
    printWindow.document.open();
    printWindow.document.title = title;
    printWindow.document.write(ugandaDocumentShell(title, bodyHtml));
    printWindow.document.close();
    await Promise.all(
      Array.from(printWindow.document.images).map((image) =>
        image.complete
          ? Promise.resolve()
          : new Promise<void>((resolve) => {
              image.onload = () => resolve();
              image.onerror = () => resolve();
              setTimeout(resolve, 5000);
            }),
      ),
    );
    printWindow.focus();
    printWindow.print();
    return true;
  };

  const handlePrintUganda = async (report: StudentReport) => {
    const ctx = await fetchUgandaBatch(selectedClass);
    await openUgandaPrintWindow(`Progress Report - ${report.name}`, await buildUgandaBody(report, ctx));
  };

  const buildSummaryBody = (
    report: StudentReport,
    ctx: { nextTermBegins: string | null; termEnds?: string | null },
  ) => {
    const typed = comments[report.studentId] || { classTeacher: "", hm: "" };
    return buildSecondarySummaryMarkup({
      school: {
        name: school?.name || "School Name",
        phone: school?.phone || "",
        email: school?.email || "",
        logoUrl: school?.logo_url || "",
        address: (school as any)?.address || "",
        motto: (school as any)?.school_motto || (school as any)?.motto || "",
        color: school?.primary_color || "",
      },
      term: currentTerm,
      year: academicYear,
      student: {
        name: report.name,
        admissionNo: report.studentNumber,
        className: report.className,
        photoUrl: report.photoUrl || "",
        // Promotion and result codes are not recorded yet, so they print blank.
        status: "",
        result: "",
      },
      subjects: report.subjects.map((subject) => {
        const details = subject as typeof subject & Partial<CBCSubjectEntry>;
        return {
          name: subject.name,
          a1: details.u1Average ?? details.averageIdentifier ?? null,
          a2: details.u2Average ?? null,
          examPercent: details.eotScore ?? null,
          project: details.projectScore ?? null,
          comment: subject.teacherRemark,
          teacher: subject.teacherInitials,
        };
      }),
      classTeacher: {
        name: report.classTeacherName || classTeacherNameFor(selectedClass) || "",
        comment:
          typed.classTeacher.trim() ||
          report.classTeacherComment.trim() ||
          suggestClassTeacherRemark(remarkFactsFor(report)),
        signatureUrl: mediaUrl((school as any)?.signature_class_teacher_url),
      },
      headTeacher: {
        name: (school as any)?.principal_name || "",
        comment: typed.hm.trim() || report.hmComment.trim() || suggestHeadTeacherRemark(remarkFactsFor(report)),
        signatureUrl: mediaUrl((school as any)?.signature_headteacher_url),
      },
      termEnds: ctx.termEnds ?? null,
      nextTermBegins: ctx.nextTermBegins,
      qrSvg: reportQrSvg(report),
    });
  };

  const printSummaryReports = async (list: StudentReport[], existingWindow?: Window) => {
    // Opened before any await, or the browser blocks it as a pop-up.
    const printWindow = existingWindow || openPrintWindow();
    if (!printWindow) {
      toast.error("Your browser blocked the print window. Allow pop-ups for this site and try again.");
      return;
    }
    const ctx = await fetchUgandaBatch(selectedClass);
    const title = list.length === 1 ? `Summary Report - ${list[0].name}` : `Summary Reports - ${selectedClassName}`;
    writePrintDocument(printWindow, title, list.map((report) => buildSummaryBody(report, ctx)).join(""), {
      styles: SECONDARY_SUMMARY_STYLES,
    });
    void printWhenReady(printWindow);
  };

  /** A printed summary a reader can compare with the paper in their hand. */
  const reportQrSvg = (report: StudentReport) =>
    renderToStaticMarkup(
      createElement(QRCodeSVG, {
        value: [
          school?.name || "",
          `${report.name} ${report.studentNumber}`.trim(),
          `${report.className}, Term ${currentTerm} ${academicYear}`,
          report.maxMarks > 0 ? `Average ${report.average}%` : "",
        ]
          .filter(Boolean)
          .join(" | "),
        size: 72,
      }),
    );

  const progressivePrintOptions = (
    report: StudentReport,
    classRemark: string,
    headRemark: string,
    classSize: number,
  ) => {
    const basisLabels: Record<string, string> = {
      bot: "BOT",
      mid_term: "Mock / Midterm",
      eot: "EOT",
      ca: "Continuous assessment",
      holiday_package: "HPG",
    };
    const gradingNote = gradeBasis?.types.length
      ? `Configured final basis: ${gradeBasis.types
          .map((type) => {
            const weight = gradeBasis.weights?.[type];
            return `${basisLabels[type] || type}${weight ? ` ${weight}%` : ""}`;
          })
          .join(" + ")}.`
      : "Final mark follows the school's recorded assessments.";
    return {
      schoolName: school?.name || "School Name",
      schoolCode: (school as any)?.school_code || "",
      schoolColor: school?.primary_color || "var(--secondary, #002045)",
      logoUrl: school?.logo_url || "",
      photoUrl: report.photoUrl || "",
      motto: (school as any)?.school_motto || (school as any)?.motto || "",
      address: (school as any)?.address || "",
      phone: school?.phone || "",
      email: school?.email || "",
      term: currentTerm,
      year: academicYear,
      classSize,
      classRemark,
      headRemark,
      classTeacherName: report.classTeacherName || classTeacherNameFor(selectedClass),
      headTeacherName: (school as any)?.principal_name || (school as any)?.headteacher_name || "Headteacher",
      classTeacherSignatureUrl: mediaUrl((school as any)?.signature_class_teacher_url),
      headTeacherSignatureUrl: mediaUrl((school as any)?.signature_headteacher_url),
      showMinistryLine: true,
      showConduct: (school as any)?.show_conduct_in_report !== false,
      behaviour: behaviour[report.studentId] || {},
      feeBalance: printedFeeBalance(report.studentId, report.feeBalance),
      gradingNote,
      assessmentColumns: progressiveVisibleColumns,
      template: activeTemplate,
      qrSvg: reportQrSvg(report),
    };
  };

  const handleDownloadPDF = async (report: StudentReport) => {
    // Print and Download PDF must produce the same content, so both go through
    // the same renderer. The browser's "Save as PDF" in the print dialog is
    // what actually writes the file, guaranteeing identical output.
    handlePrintReport(report);
  };

  const handlePrintReport = (report: StudentReport) => {
    if (reportFormat === "cbc" && isLowerSecondaryClass(report.className)) {
      void printSummaryReports([report]);
      return;
    }
    if (reportFormat === "cbc") {
      handlePrintCBCReport(report);
      return;
    }
    if (report.assessmentModel === "secondary_progressive" && reportFormat !== "competency") {
      const printWindow = openPrintWindow();
      if (!printWindow) {
        toast.error("Your browser blocked the print window. Allow pop-ups for this site and try again.");
        return;
      }
      const studentComment = comments[report.studentId] || { classTeacher: "", hm: "" };
      const body = buildSecondaryProgressMarkup(
        report,
        progressivePrintOptions(report, studentComment.classTeacher, studentComment.hm, filteredStudents.length),
      );
      writePrintDocument(printWindow, `Progress Report - ${report.name}`, body, {
        styles: SECONDARY_PROGRESS_STYLES(school?.primary_color || "var(--secondary, #002045)"),
      });
      void printWhenReady(printWindow);
      return;
    }
    const studentComment = comments[report.studentId] || {
      classTeacher: "",
      hm: "",
    };
    const schoolName = school?.name || "School Name";
    const schoolColor = school?.primary_color || "var(--secondary, #002045)";
    const logoUrl = school?.logo_url || "";
    const schoolMotto = (school as any)?.school_motto || (school as any)?.motto || "";
    const schoolAddress = (school as any)?.address || "";
    const reportHeader = (school as any)?.report_header_text || (school as any)?.report_header || "";
    const reportFooter = (school as any)?.report_footer_text || (school as any)?.report_footer || "";
    const isSecondaryProgressive = report.assessmentModel === "secondary_progressive" && reportFormat !== "competency";
    const reportForm = Number(report.className.match(/(?:S\.?\s*)(\d+)/i)?.[1] || 0);
    const isLowerSecondaryCompetency =
      detectLevelFromClass(report.className) === "secondary" && reportForm >= 1 && reportForm <= 4;
    const competencyLabelForReport = (level: string | undefined) => {
      const label = competencyBadge(level).label;
      if (!isLowerSecondaryCompetency) return label;
      return (
        (
          {
            Emerging: "1 · Below expectation",
            Developing: "2 · Approaching / achieving",
            Secure: "3 · Exceeding expectations",
          } as Record<string, string>
        )[label] || label
      );
    };
    const generatedClassRemark =
      reportFormat === "competency"
        ? suggestCompetencyClassTeacherRemark(competencyRemarkFactsFor(report))
        : suggestClassTeacherRemark(remarkFactsFor(report));
    const generatedHeadRemark =
      reportFormat === "competency"
        ? suggestCompetencyHeadTeacherRemark(competencyRemarkFactsFor(report))
        : suggestHeadTeacherRemark(remarkFactsFor(report));
    const classTeacherRemark =
      studentComment.classTeacher.trim() || report.classTeacherComment.trim() || generatedClassRemark;
    const headTeacherRemark = studentComment.hm.trim() || report.hmComment.trim() || generatedHeadRemark;
    const escapeHtml = (s: string) =>
      String(s)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");

    const subjectRows = report.subjects
      .map((s) => {
        const compCell =
          reportFormat !== "numerical"
            ? `<td style="padding:6px 10px;border:1px solid var(--border, #ddd);text-align:center">${escapeHtml(competencyLabelForReport(s.competencyLevel))}</td>`
            : "";
        const competencyNoteCell =
          reportFormat !== "numerical"
            ? `<td style="padding:6px 10px;border:1px solid var(--border, #ddd)">${escapeHtml(s.competencyNotes || "")}</td>`
            : "";
        if (isSecondaryProgressive) {
          const assessments = s.uganda?.assessmentBreakdown || [];
          const valueFor = (type: string) => assessments.find((item) => item.type === type)?.score;
          const hpg = valueFor("holiday_package");
          const midterm = valueFor("mid_term");
          const finalAverage = valueFor("final_average");
          return `<tr>
            <td>${escapeHtml(s.name)}</td>
            <td class="number">${hpg == null ? "—" : hpg}</td>
            <td class="number">${midterm == null ? "—" : midterm}</td>
            <td class="number final-mark">${finalAverage == null ? "—" : finalAverage}</td>
            <td class="number grade-mark">${escapeHtml(s.grade || "—")}</td>
            <td>${escapeHtml(s.uganda?.gradeDescriptor || "—")}</td>
            <td>${escapeHtml(s.teacherRemark || "")}</td>
          </tr>`;
        }
        return `<tr>
          <td style="padding:6px 10px;border:1px solid var(--border, #ddd)">${escapeHtml(s.name)}</td>
          ${
            reportFormat !== "competency"
              ? `<td style="padding:6px 10px;border:1px solid var(--border, #ddd);text-align:center">${s.isMissing ? "—" : s.score}</td>
          <td style="padding:6px 10px;border:1px solid var(--border, #ddd);text-align:center;font-weight:bold">${escapeHtml(s.grade)}</td>`
              : ""
          }
          ${compCell}
          ${competencyNoteCell}
        </tr>`;
      })
      .join("");

    const feeBlock =
      report.feeBalance > 0
        ? `<div style="background:#fff3f3;border:1px solid #fca5a5;border-radius:8px;padding:10px;margin-top:12px;text-align:center">
           <strong style="color:#dc2626">Fees outstanding: UGX ${report.feeBalance.toLocaleString()}</strong>
         </div>`
        : "";
    const photoBlock = report.photoUrl
      ? `<img src="${escapeHtml(report.photoUrl)}" alt="${escapeHtml(report.name)}" class="student-photo" />`
      : "";

    const printWindow = openPrintWindow();
    if (!printWindow) {
      toast.error("Your browser blocked the print window. Allow pop-ups for this site and try again.");
      return;
    }

    const printCardStyles = `
      body{font-family:Arial,sans-serif;padding:16px;max-width:950px;margin:0 auto;color:#1f2937;position:relative}
      .signatures{display:flex;gap:24px;margin-top:10px}.signature{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;min-height:40px}
      .signature img{max-height:34px;max-width:140px;object-fit:contain}.signature span{width:100%;border-bottom:1px solid #475569}.signature small{font-size:9px;text-transform:uppercase;color:#475569}
      .header{text-align:center;border:1px solid #cbd5e1;padding:12px 90px 10px;margin-bottom:10px;position:relative;min-height:94px}
      .logo{position:absolute;left:12px;top:12px;max-width:64px;max-height:58px;object-fit:contain}
      .student-photo{position:absolute;right:12px;top:8px;width:64px;height:76px;object-fit:cover;border:1px solid #cbd5e1;border-radius:4px}
      .school-name{font-size:22px;font-weight:bold;color:${schoolColor}}
      .school-motto{font-size:12px;font-style:italic;margin:2px 0;color:var(--t3, #475569)}
      .school-info{font-size:10px;color:#555;margin:2px 0}
      .report-title{font-size:15px;font-weight:bold;color:${schoolColor};margin:5px 0}
      .info-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3px 14px;margin:8px 0;font-size:11px;border:1px solid #cbd5e1;padding:7px 10px}
      .info-grid div{padding:3px 0}
      .info-label{color:#64748b;display:block;font-size:9px;text-transform:uppercase;letter-spacing:.3px}
      .info-value{font-weight:bold}
      table{width:100%;border-collapse:collapse;margin:8px 0;font-size:${isSecondaryProgressive ? "10px" : "12px"}}
      th{background:${schoolColor};color:#fff;padding:7px 5px;border:1px solid ${schoolColor};text-align:left;font-size:10px;text-transform:uppercase}
      td{padding:6px 5px;border:1px solid #cbd5e1;vertical-align:middle}
      td.number{text-align:center;white-space:nowrap}
      td.final-mark,td.grade-mark{font-weight:bold}
      tbody tr:nth-child(even){background:#f8fafc}
      .summary{display:grid;grid-template-columns:repeat(${isSecondaryProgressive ? 4 : 4},minmax(0,1fr));gap:8px;margin:10px 0}
      .summary-card{border:1px solid #cbd5e1;padding:8px;text-align:center}
      .summary-value{font-size:20px;font-weight:bold;color:${schoolColor}}
      .summary-label{font-size:10px;color:#888;text-transform:uppercase}
      .competency-key{border:1px solid #cbd5e1;padding:8px 10px;margin:10px 0;font-size:10px;line-height:1.5;background:#f8fafc}
      .comment-box{border:1px solid #cbd5e1;padding:8px;margin:7px 0;min-height:48px}
      .comment-label{font-size:11px;font-weight:bold;text-transform:uppercase;color:#888;margin-bottom:4px}
      .notes{font-size:9px;color:var(--t3, #475569);border-top:1px solid #cbd5e1;padding-top:6px;margin-top:8px;line-height:1.4}
      .footer{text-align:center;margin-top:10px;font-size:9px;color:#64748b;border-top:1px solid #cbd5e1;padding-top:7px}
    `;

    const printCardBody = `
      <div class="header">
        ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" class="logo" alt="${escapeHtml(schoolName)}">` : ""}
        ${photoBlock}
        <div class="school-name">${escapeHtml(schoolName)}</div>
        ${schoolMotto ? `<div class="school-motto">“${escapeHtml(schoolMotto)}”</div>` : ""}
        ${schoolAddress ? `<div class="school-info">${escapeHtml(schoolAddress)}</div>` : ""}
        <div class="school-info">Tel: ${escapeHtml(school?.phone || "")} | Email: ${escapeHtml(school?.email || "")}</div>
        <div class="report-title">${escapeHtml(reportHeader || (isSecondaryProgressive ? "TERM PROGRESSIVE REPORT" : reportFormat === "competency" ? "COMPETENCY PROGRESS REPORT" : "STUDENT REPORT CARD"))}</div>
        <div class="school-info">Term ${currentTerm}, ${academicYear} · ${new Date().toLocaleDateString("en-GB")}</div>
      </div>
      <div class="info-grid">
        <div><span class="info-label">Student name</span><span class="info-value">${escapeHtml(report.name)}</span></div>
        <div><span class="info-label">Learner ID</span><span class="info-value">${escapeHtml(report.studentNumber)}</span></div>
        <div><span class="info-label">Class</span><span class="info-value">${escapeHtml(report.className)}</span></div>
        <div><span class="info-label">Gender</span><span class="info-value">${report.gender === "M" ? "Male" : report.gender === "F" ? "Female" : escapeHtml(report.gender)}</span></div>
        <div><span class="info-label">Term</span><span class="info-value">${currentTerm} · ${academicYear}</span></div>
        ${reportFormat !== "competency" ? `<div><span class="info-label">Class position</span><span class="info-value">${report.position || "—"} of ${filteredStudents.length}</span></div>` : ""}
      </div>
      <table>
        <thead>
          <tr>${
            isSecondaryProgressive
              ? '<th>Subject</th><th style="text-align:center">HPG (%)</th><th style="text-align:center">Midterm / Mock (%)</th><th style="text-align:center">Final (%)</th><th style="text-align:center">Grade</th><th>Grade descriptor</th><th>Teacher remark</th>'
              : `<th>Learning area / subject</th>${reportFormat !== "competency" ? '<th style="text-align:center">Score</th><th style="text-align:center">Grade</th>' : ""}${reportFormat !== "numerical" ? '<th style="text-align:center">Competency rating</th><th>Teacher observation</th>' : ""}`
          }</tr>
        </thead>
        <tbody>${subjectRows}</tbody>
      </table>
      ${
        reportFormat === "competency"
          ? ""
          : `<div class="summary">
            ${
              isSecondaryProgressive
                ? `<div class="summary-card"><div class="summary-value">${report.maxMarks ? `${report.average}%` : "—"}</div><div class="summary-label">Overall average</div></div>
                 <div class="summary-card"><div class="summary-value">${report.secondaryPoints ?? "—"}</div><div class="summary-label">Points (A=5 to E=1)</div></div>`
                : `<div class="summary-card"><div class="summary-value">${report.maxMarks ? `${report.totalMarks}/${report.maxMarks}` : "—"}</div><div class="summary-label">Total</div></div>
                 <div class="summary-card"><div class="summary-value">${report.maxMarks ? `${report.average}%` : "—"}</div><div class="summary-label">Average (recorded subjects)</div></div>`
            }
            ${
              selectedClassStage !== "nursery" && reportFormat === "numerical"
                ? `<div class="summary-card"><div class="summary-value">${report.position || "—"}</div><div class="summary-label">Position</div></div>
                 ${
                   report.division === "Not applicable"
                     ? ""
                     : `<div class="summary-card"><div class="summary-value">${escapeHtml(report.division)}</div><div class="summary-label">Division</div></div>`
                 }`
                : ""
            }
          </div>`
      }
      ${
        reportFormat !== "numerical"
          ? `<div class="competency-key"><strong>Competency key:</strong> ${
              isLowerSecondaryCompetency
                ? "1 Below expectation · 2 Approaching / achieving expectation · 3 Exceeding expectations."
                : "1 Emerging — needs substantial support · 2 Developing — progressing but not yet secure · 3 Secure — demonstrates the expected competency."
            }</div>`
          : ""
      }
      <div class="comment-box">
        <div class="comment-label">Class Teacher's Comment</div>
        <div>${escapeHtml(classTeacherRemark)}</div>
      </div>
      <div class="comment-box">
        <div class="comment-label">Headteacher's Comment</div>
        <div>${escapeHtml(headTeacherRemark)}</div>
      </div>
      ${isSecondaryProgressive ? `<div class="notes">HPG = Holiday Package. Midterm / Mock = the school's mid-term examination. Final mark uses the assessment basis configured for this school. Grade bands: A 85–100, B 75–84, C 65–74, D 50–64, E below 50.</div>` : ""}
      ${feeBlock}
      <div class="signatures">
        ${[
          ["Class teacher", mediaUrl((school as any)?.signature_class_teacher_url)],
          ["Headteacher", mediaUrl((school as any)?.signature_headteacher_url)],
        ]
          .map(
            ([label, url]) =>
              `<div class="signature">${url ? `<img src="${escapeHtml(url)}" alt="${label} signature">` : `<span></span>`}<small>${label}</small></div>`,
          )
          .join("")}
      </div>
      ${qrBlockHtml(reportQrSvg(report))}
      <div class="footer">
        <div>${escapeHtml(reportFooter || `Generated by ${APP_NAME}`)}</div>
      </div>
      ${watermarkHtml(logoUrl)}
    `;

    // Was document.open() + body.innerHTML, which threw because Chrome leaves
    // document.body null after open() -- the popup stayed blank and print() was
    // never reached, so this produced an empty tab and no PDF.
    writePrintDocument(printWindow, `Report Card - ${report.name}`, printCardBody, {
      styles: printCardStyles,
    });
    void printWhenReady(printWindow);
  };

  const buildCBCHtml = (report: StudentReport): string | null => {
    const student = classStudents.find((s) => s.id === report.studentId);
    // A card with no scores at all would be a blank sheet: print nothing for it.
    if (!student || report.subjects.every((subject) => subject.isMissing)) return null;
    const classTeacherName = report.classTeacherName || classTeacherNameFor(selectedClass);
    const studentComment = comments[report.studentId] || { classTeacher: "", hm: "" };
    const classTeacherComment =
      studentComment.classTeacher.trim() ||
      report.classTeacherComment.trim() ||
      suggestClassTeacherRemark(remarkFactsFor(report));
    const headTeacherComment =
      studentComment.hm.trim() || report.hmComment.trim() || suggestHeadTeacherRemark(remarkFactsFor(report));
    // Only the subjects this pupil has marks in, not every subject the school teaches.
    const assessed = report.subjects.filter((subject) => !subject.isMissing);
    const cbcSubjects: CBCSubjectEntry[] = assessed.map((subject) => {
      const details = subject as typeof subject & Partial<CBCSubjectEntry>;
      return {
        name: subject.name,
        teacherName: details.teacherName || "Subject Teacher",
        teacherRemark: details.teacherRemark || "",
        teacherInitials: details.teacherInitials || "",
        learningOutcomes: details.learningOutcomes || [],
        u1Average: details.u1Average ?? null,
        u2Average: details.u2Average ?? null,
        averageIdentifier: details.averageIdentifier ?? null,
        formativeScore: details.formativeScore ?? null,
        eotScore: details.eotScore ?? null,
        summativeScore: details.summativeScore ?? null,
        totalMark: subject.isMissing ? null : subject.score,
        grade: subject.grade,
      };
    });

    const cbcData = {
      school: {
        name: school?.name || "School Name",
        schoolCode: (school as any)?.school_code || "",
        unebCenterNumber: (school as any)?.uneb_center_number || "",
        phone: school?.phone || "",
        email: school?.email || "",
        address: (school as any)?.address || "",
        logoUrl: school?.logo_url || "",
        motto: (school as any)?.motto || "",
        primaryColor: school?.primary_color || "var(--secondary, #002045)",
      },
      student: {
        firstName: student.first_name,
        lastName: student.last_name,
        fullName: report.name,
        studentNumber: report.studentNumber,
        photoUrl: report.photoUrl || "",
        className: report.className,
        formClass: "Class",
        gender: report.gender,
      },
      term: currentTerm,
      academicYear,
      examTitle: `End of Term ${currentTerm} Exams - ${academicYear}`,
      subjects: cbcSubjects,
      summary: summarizeCBCSubjects(cbcSubjects),
      gradingScheme: "See below",
      identifierRanges: [
        {
          level: 3,
          label: "Outstanding",
          descriptor: "Most or all LO's achieved for overall achievement",
          min: 2.5,
          max: 3.0,
        },
        {
          level: 2,
          label: "Moderate",
          descriptor: "Many LO's achieved, enough for overall achievement",
          min: 1.5,
          max: 2.49,
        },
        {
          level: 1,
          label: "Basic",
          descriptor: "Few LO's achieved, but not sufficient for overall achievement",
          min: 0.9,
          max: 1.49,
        },
      ],
      classTeacher: {
        name: classTeacherName || "Class Teacher",
        comment: classTeacherComment,
        signatureUrl: mediaUrl((school as any)?.signature_class_teacher_url),
      },
      headTeacher: {
        name: (school as any)?.principal_name || "Headteacher",
        comment: headTeacherComment,
        signatureUrl: mediaUrl((school as any)?.signature_headteacher_url),
      },
      qrSvg: reportQrSvg(report),
      nextTermOpens: "—",
      dateOfIssue: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
    };

    return generateCBCReportHTML(cbcData);
  };

  const handlePrintCBCReport = (report: StudentReport) => {
    const printHtml = buildCBCHtml(report);
    if (!printHtml) {
      toast.info(NO_CBC_SCORES);
      return;
    }
    const printWindow = window.open("", "_blank");
    if (!printWindow) return;
    printWindow.document.open();
    printWindow.document.write(printHtml);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => printWindow.print(), 500);
  };

  const prepareBulkPrint = async (printWindow: Window) => {
    if (displayedReports.length === 0) return;

    if (reportFormat === "cbc" && isLowerSecondaryClass(selectedClassName)) {
      await printSummaryReports(displayedReports, printWindow);
      setPrintProgress({ current: displayedReports.length, total: displayedReports.length });
      return;
    }
    if (reportFormat === "cbc") {
      const documents = displayedReports.map(buildCBCHtml).filter((html): html is string => Boolean(html));
      if (documents.length === 0) {
        printWindow.close();
        toast.info(NO_CBC_SCORES);
        return;
      }
      printWindow.document.open();
      printWindow.document.write(combineCBCReportHTML(documents));
      printWindow.document.close();
      setPrintProgress({ current: documents.length, total: displayedReports.length });
      void printWhenReady(printWindow);
      return;
    }

    if (
      reportFormat !== "competency" &&
      displayedReports.every((report) => report.assessmentModel === "secondary_progressive")
    ) {
      const pages = displayedReports
        .map((report) => {
          const remarks = comments[report.studentId] || { classTeacher: "", hm: "" };
          return buildSecondaryProgressMarkup(
            report,
            progressivePrintOptions(report, remarks.classTeacher, remarks.hm, filteredStudents.length),
          );
        })
        .join("");
      writePrintDocument(printWindow, `Progress Reports - ${selectedClassName} (${displayedReports.length})`, pages, {
        styles: SECONDARY_PROGRESS_STYLES(school?.primary_color || "var(--secondary, #002045)"),
      });
      setPrintProgress({ current: displayedReports.length, total: displayedReports.length });
      void printWhenReady(printWindow);
      return;
    }

    // S1–S4 follow the new curriculum: never print them on the primary form.
    if (isLowerSecondaryClass(selectedClassName)) {
      printWindow.close();
      toast.info("For S1–S4, choose the CBC/NCDC report format, then print.");
      return;
    }

    // Uganda progress reports for the whole list, one attendance batch.
    const ctx = await fetchUgandaBatch(selectedClass);
    const pages: string[] = [];
    let failedReports = 0;
    for (const [index, report] of displayedReports.entries()) {
      setPrintProgress({ current: index, total: displayedReports.length });
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      try {
        const body = await buildUgandaBody(report, ctx);
        pages.push(`<div class="${pages.length > 0 ? "page-break" : ""}">${body}</div>`);
      } catch (error) {
        failedReports++;
        logger.error("Failed to prepare one report in the print batch", { studentId: report.studentId });
        pages.push(
          `<div class="${pages.length > 0 ? "page-break" : ""}"><h1>Report not ready</h1><p>Report ${index + 1} of ${displayedReports.length} could not be prepared. Retry this pupil individually.</p></div>`,
        );
      }
      setPrintProgress({ current: index + 1, total: displayedReports.length });
    }
    await openUgandaPrintWindow(
      `Progress Reports - ${selectedClassName} (${displayedReports.length})`,
      pages.join(""),
      printWindow,
    );
    if (failedReports)
      toast.warning(
        `${failedReports} report${failedReports === 1 ? " was" : "s were"} not ready. Review the marked page and retry individually.`,
      );
  };

  const handlePrintAll = async () => {
    if (displayedReports.length === 0 || printingAll) return;
    // Open synchronously from the click so browsers do not treat the window as
    // a popup after the data and report-building awaits below.
    const printWindow = openPrintWindow();
    if (!printWindow) {
      toast.error("Your browser blocked the print window. Allow pop-ups for this site and try again.");
      return;
    }
    setPrintingAll(true);
    setPrintProgress({ current: 0, total: displayedReports.length });
    writePrintDocument(
      printWindow,
      "Preparing report batch",
      "<main><h1>Preparing report batch…</h1><p>Keep this window open while the reports are assembled.</p></main>",
    );
    try {
      await prepareBulkPrint(printWindow);
    } catch (error) {
      logger.error("Bulk report preparation failed", error);
      printWindow.close();
      toast.error("The report batch could not be prepared. Try fewer pupils or print them individually.");
    } finally {
      setPrintingAll(false);
      setPrintProgress(null);
    }
  };

  /* Bulk print uses the Uganda layout in handlePrintAll above; the old builder was removed. */

  const handleSendSms = async (report: StudentReport) => {
    if (report.isComplete === false) {
      toast.warning("Complete missing or invalid marks before sending results.");
      return;
    }
    const student = classStudents.find((s) => s.id === report.studentId);
    if (!student || !student.parent_phone) {
      toast.error(`Phone number missing for ${report.name}`);
      return;
    }

    setSendingSms(true);
    try {
      const message = `SkoolMate Alert: ${report.name} (Term ${currentTerm} Results). Avg: ${report.average}%, Pos: ${report.position}, Div: ${report.division}. Balance: UGX ${report.feeBalance.toLocaleString()}.`;

      const response = await fetch("/api/sms/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: student.parent_phone,
          message,
          schoolId: school?.id,
          studentId: student.id,
          type: "individual",
        }),
      });
      const result = await response.json().catch(() => null);
      const resultData = result?.data || {};

      if (response.ok && resultData.status === "sent") {
        const { supabase: sb } = await import("@/lib/supabase");
        const msgResult = await withTimeout(
          sb.from("messages").insert({
            school_id: school?.id,
            recipient_type: "individual",
            recipient_id: student.id,
            phone: student.parent_phone,
            message,
            status: "sent",
            sent_by: user?.id,
            sent_at: new Date().toISOString(),
          }),
          15000,
          timeoutFallback(),
        );
        if (msgResult?.error) throw msgResult.error;
        toast.success(`Result summary sent to ${student.parent_phone}`);
      } else if (response.ok && resultData.demo) {
        toast.info(`Demo mode: result summary logged for ${student.parent_phone} (no SMS gateway)`);
      } else if (response.ok && resultData.status === "fallback") {
        toast.warning(
          resultData.smsError
            ? `SMS provider failed for ${student.parent_phone}: ${resultData.smsError}`
            : `SMS could not be sent to ${student.parent_phone}`,
        );
      } else {
        toast.error(result?.error || "Failed to send results via SMS");
      }
    } catch (err) {
      logger.error("SMS Error:", err);
      toast.error("Failed to send results via SMS");
    } finally {
      setSendingSms(false);
    }
  };

  const actions = (
    <div className="flex flex-wrap gap-2">
      {generated && reports.length > 0 && (
        <Button
          variant="secondary"
          onClick={() => handleSuggestAllComments("hm", false)}
          icon={<MaterialIcon icon="auto_awesome" />}
          title="Draft a head-teacher remark for every pupil on screen from their actual results"
        >
          Draft all HM remarks
        </Button>
      )}
      {generated && reports.length > 0 && (
        <Button
          variant="ghost"
          onClick={handlePrintAll}
          disabled={printingAll}
          className="border-amber-200 text-amber-700 bg-amber-50 hover:bg-amber-100"
          title="Print the visible report cards or choose Save as PDF in your browser's print dialog"
        >
          <MaterialIcon icon="print_connect" style={{ fontSize: "18px" }} />
          {printingAll && printProgress
            ? `Preparing ${printProgress.current}/${printProgress.total}…`
            : `Print visible / Save PDF (${displayedReports.length})`}
        </Button>
      )}
      {generated && reports.length > 0 && !printingAll && (
        <span className="self-center text-xs text-[var(--t3)]">
          To keep a copy, choose “Save as PDF” in the print dialog.
        </span>
      )}
      {printingAll && printProgress && (
        <span role="status" aria-live="polite" className="self-center text-xs text-[var(--t3)]">
          Preparing report {Math.min(printProgress.current + 1, printProgress.total)} of {printProgress.total}. Keep
          this page open.
        </span>
      )}
      {classes.length > 1 && user?.role !== "teacher" && (
        <Button
          variant="ghost"
          onClick={() => setConfirmGenerateAll(true)}
          disabled={generatingAll || generating}
          className="border-emerald-200 text-emerald-700 bg-emerald-50 hover:bg-emerald-100"
        >
          <MaterialIcon icon="select_all" style={{ fontSize: "18px" }} />
          Generate All Classes
        </Button>
      )}
      <Button onClick={handleGenerate} disabled={generatingAll || generating || !selectedClass} loading={generating}>
        <MaterialIcon icon="bolt" style={{ fontSize: "18px" }} />
        {selectedClass
          ? classes.length === 1
            ? `Generate ${selectedClassName} report cards`
            : "Generate selected class"
          : "Select a class to generate"}
      </Button>
      <VideoLessonButton lesson="comments" label="Watch how comments are written" />
      <VideoLessonButton lesson="reportCards" label="Watch how to print" />
    </div>
  );

  return (
    <PageErrorBoundary>
      <ConfirmDialog
        isOpen={!!confirmOverwrite}
        onClose={() => setConfirmOverwrite(null)}
        onConfirm={() => confirmOverwrite && handleSuggestAllComments(confirmOverwrite.field, true)}
        title="Replace existing remarks?"
        message={`${confirmOverwrite?.count ?? 0} pupil(s) already have a ${confirmOverwrite?.field === "hm" ? "head teacher" : "class teacher"} remark written. Replace them with drafted text?`}
        confirmLabel="Replace"
        variant="danger"
      />
      <ConfirmDialog
        isOpen={confirmGenerateAll}
        onClose={() => setConfirmGenerateAll(false)}
        onConfirm={() => {
          setConfirmGenerateAll(false);
          handleGenerateAll();
        }}
        title="Generate report cards for all classes?"
        message={`This will generate and save report cards for every class with students (${classes.length} classes). It may take a while. Continue?`}
        confirmLabel="Generate all"
        variant="danger"
      />
      <div className="p-4 pb-24 sm:p-6 sm:pb-24 lg:p-8">
        <PageHeader title="Report Cards" subtitle="Generate and manage student report cards" actions={actions} />

        <details className="mb-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
          <summary className="flex cursor-pointer list-none items-center gap-3 font-semibold text-[var(--t1)]">
            <MaterialIcon icon="tune" className="text-primary" />
            Report setup
            <span className="ml-auto text-xs font-normal text-[var(--t3)]">
              Assessment recipe, marks and report lines
            </span>
          </summary>
          <div className="mt-5 grid grid-cols-1 gap-4 xl:grid-cols-2 [&>*]:min-w-0">
            <TermGradeBasisCard />
            <AssessmentMaximumsCard />
            <div className="xl:col-span-2">
              <ReportRowsCard />
            </div>
            <div className="xl:col-span-2">
              <ReportTemplatesCard
                templates={reportTemplates}
                onSaved={(next) => {
                  setReportTemplates(next);
                  setGenerated(false);
                  setReports([]);
                }}
              />
            </div>
            <div className="xl:col-span-2 flex flex-wrap items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-container-low)] p-4">
              <MaterialIcon icon="print" className="text-primary" />
              <div className="min-w-48 flex-1">
                <p className="text-sm font-semibold text-[var(--t1)]">Printed report layout</p>
                <p className="text-xs text-[var(--t3)]">
                  Choose the standard Uganda report or the competency based CBC layout.
                </p>
              </div>
              <select
                value={reportLayout}
                onChange={async (event) => {
                  const next = event.target.value === "ncdc_cbc" ? "ncdc_cbc" : "uganda_classic";
                  setReportLayout(next);
                  setReportFormat(next === "ncdc_cbc" ? "cbc" : "numerical");
                  try {
                    if (isDemo)
                      sessionStorage.setItem(
                        "demo-grading-settings",
                        JSON.stringify({
                          ...JSON.parse(sessionStorage.getItem("demo-grading-settings") || "{}"),
                          [SETTING_KEYS.reportLayout]: next,
                        }),
                      );
                    else if (school?.id)
                      await supabase
                        .from("school_settings")
                        .upsert(
                          { school_id: school.id, key: SETTING_KEYS.reportLayout, value: next },
                          { onConflict: "school_id,key" },
                        );
                    toast.success("Report layout saved");
                  } catch {
                    toast.error("Could not save report layout");
                  }
                }}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--t1)]"
                aria-label="Printed report layout"
              >
                <option value="uganda_classic">Standard Uganda report</option>
                <option value="ncdc_cbc">CBC / NCDC report</option>
              </select>
            </div>
          </div>
        </details>

        {offlinePreview && generated && (
          <div
            role="status"
            className="mb-5 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            <MaterialIcon icon="cloud_off" style={{ fontSize: "20px" }} />
            <div>
              <span className="font-semibold">Offline preview.</span> These cards were computed from marks saved on this
              device — you can print them now. Reconnect and re-generate to save official copies.
            </div>
          </div>
        )}

        {selectedClass && (
          <Card className="mb-5">
            <CardBody>
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
                <h2 className="text-sm font-bold text-[var(--t1)]">Ready to go home?</h2>
                <span className="text-xs text-[var(--t3)]">
                  {selectedClassName} · Term {currentTerm}, {academicYear}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
                <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
                  <MaterialIcon
                    icon={readiness.onFile && readiness.onFile > 0 ? "description" : "warning"}
                    className={readiness.onFile && readiness.onFile > 0 ? "text-emerald-600" : "text-amber-600"}
                    style={{ fontSize: 20 }}
                  />
                  <div>
                    <p className="font-bold text-[var(--t1)]">
                      {readiness.onFile == null
                        ? "Cards on file: measuring…"
                        : readiness.onFile === 0
                          ? "No cards on file yet"
                          : `${readiness.onFile} of ${readiness.roster} cards saved`}
                    </p>
                    <p className="text-xs text-[var(--t3)]">
                      {readiness.onFile == null
                        ? "Offline — numbers come from the device cache"
                        : readiness.onFile === 0
                          ? "Press Generate Now to make them"
                          : "Official copies for this term"}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
                  <MaterialIcon
                    icon={generated && readiness.missingMarksCount === 0 ? "check_circle" : "error"}
                    className={
                      generated && readiness.missingMarksCount === 0
                        ? "text-emerald-600"
                        : readiness.missingMarksCount > 0
                          ? "text-amber-600"
                          : "text-[var(--t3)]"
                    }
                    style={{ fontSize: 20 }}
                  />
                  <div>
                    <p className="font-bold text-[var(--t1)]">
                      {generated
                        ? readiness.missingMarksCount === 0
                          ? "All marks in"
                          : `${readiness.missingMarksCount} pupil${readiness.missingMarksCount === 1 ? "" : "s"} missing marks`
                        : "Marks: check after generating"}
                    </p>
                    <p className="text-xs text-[var(--t3)]">
                      {generated
                        ? readiness.missingMarksCount > 0
                          ? "Those blank slots print with a dash"
                          : "Everything the teachers recorded is on the cards"
                        : "Generate the class cards to see which pupils have missing marks."}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
                  <MaterialIcon
                    icon={readiness.teacherOutstanding === 0 ? "check_circle" : "edit_note"}
                    className={readiness.teacherOutstanding === 0 ? "text-emerald-600" : "text-amber-600"}
                    style={{ fontSize: 20 }}
                  />
                  <div>
                    <p className="font-bold text-[var(--t1)]">
                      {readiness.teacherOutstanding === 0
                        ? "Class-teacher remarks done"
                        : `${readiness.teacherOutstanding} class-teacher remark${readiness.teacherOutstanding === 1 ? "" : "s"} waiting`}
                    </p>
                    <p className="text-xs text-[var(--t3)]">
                      {readiness.teacherOutstanding === 0
                        ? "Every pupil has one"
                        : "Generate drafts one per pupil — you review and it saves"}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
                  <MaterialIcon
                    icon={readiness.hmOutstanding === 0 ? "task_alt" : "history_edu"}
                    className={readiness.hmOutstanding === 0 ? "text-emerald-600" : "text-amber-600"}
                    style={{ fontSize: 20 }}
                  />
                  <div>
                    <p className="font-bold text-[var(--t1)]">
                      {readiness.hmOutstanding === 0
                        ? "Head-teacher remarks done"
                        : `${readiness.hmOutstanding} HM remark${readiness.hmOutstanding === 1 ? "" : "s"} waiting`}
                    </p>
                    <p className="text-xs text-[var(--t3)]">
                      {readiness.hmOutstanding === 0
                        ? "Nothing further needed from you"
                        : "“Draft all HM remarks” starts every card on screen"}
                    </p>
                  </div>
                </div>
              </div>
            </CardBody>
          </Card>
        )}

        {generatingAll && (
          <Card className="mb-5">
            <CardBody>
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <MaterialIcon icon="progress_activity" className="animate-spin text-emerald-600" />
                    <span className="font-semibold text-[var(--on-surface)]">Generating All Classes...</span>
                  </div>
                  <span className="text-sm text-[var(--t3)]">
                    {generationProgress.current} of {generationProgress.total}
                  </span>
                </div>

                <div className="w-full bg-[var(--surface-container-high)] rounded-full h-3">
                  <div
                    className="bg-emerald-500 h-3 rounded-full transition-all duration-300"
                    style={{
                      width: `${generationProgress.total > 0 ? (generationProgress.current / generationProgress.total) * 100 : 0}%`,
                    }}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                  <div>
                    <span className="text-[var(--t3)]">Current Class:</span>{" "}
                    <span className="font-semibold">{generationProgress.currentClass || "Starting..."}</span>
                  </div>
                  <div>
                    <span className="text-[var(--t3)]">Students Processed:</span>{" "}
                    <span className="font-semibold">{generationProgress.studentsProcessed}</span>
                  </div>
                  <div>
                    <span className="text-[var(--t3)]">Errors:</span>{" "}
                    <span
                      className={`font-semibold ${generationProgress.errors > 0 ? "text-red-600" : "text-green-600"}`}
                    >
                      {generationProgress.errors}
                    </span>
                  </div>
                </div>
              </div>
            </CardBody>
          </Card>
        )}

        <Card className="mb-5">
          <CardBody>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label htmlFor="report-cards-class" className="block text-sm font-medium mb-2 text-[var(--on-surface)]">
                  Select Class
                </label>
                {classes.length === 0 ? (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-sm text-amber-800">
                    No classes available
                  </div>
                ) : (
                  <select
                    id="report-cards-class"
                    disabled={generating || generatingAll}
                    value={selectedClass}
                    onChange={(e) => {
                      setSelectedClass(e.target.value);
                      setProgressiveVisibleColumns(null);
                      setGenerated(false);
                      setReports([]);
                      setSearchQuery("");
                    }}
                    className="w-full px-4 py-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--on-surface)]"
                  >
                    <option value="">Select Class</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {c.stream ? ` ${c.stream}` : ""}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium mb-2 text-[var(--on-surface)]">Term</label>
                <div className="px-4 py-3 rounded-xl bg-[var(--surface-container)] text-[var(--primary)] font-semibold">
                  Term {currentTerm}, {academicYear}
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium mb-2 text-[var(--on-surface)]">Students</label>
                <div className="px-4 py-3 rounded-xl bg-[var(--surface-container)] text-[var(--primary)] font-semibold">
                  {filteredStudents.length} students
                </div>
              </div>
              {reportTemplates.length > 0 && reportFormat === "numerical" && (
                <div>
                  <label
                    htmlFor="report-card-template"
                    className="block text-sm font-medium mb-2 text-[var(--on-surface)]"
                  >
                    Report to print
                  </label>
                  <select
                    id="report-card-template"
                    disabled={generating || generatingAll}
                    value={templateId}
                    onChange={(event) => {
                      setTemplateId(event.target.value);
                      setGenerated(false);
                      setReports([]);
                      setComments({});
                      setSearchQuery("");
                    }}
                    className="w-full px-4 py-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--on-surface)]"
                  >
                    <option value="">Standard report</option>
                    {reportTemplates.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                  {activeTemplate && (
                    <p className="mt-2 text-xs leading-relaxed text-[var(--t3)]">
                      The final mark counts only the assessments on this report. It prints, and does not replace the
                      saved term card.
                    </p>
                  )}
                </div>
              )}
              <div>
                <label htmlFor="report-card-format" className="block text-sm font-medium mb-2 text-[var(--on-surface)]">
                  Report Format
                </label>
                <select
                  id="report-card-format"
                  disabled={generating || generatingAll}
                  value={reportFormat}
                  onChange={(event) => {
                    setReportFormat(event.target.value as "numerical" | "competency" | "both" | "cbc");
                    setGenerated(false);
                    setReports([]);
                    setComments({});
                    setProgressiveVisibleColumns(null);
                    setSearchQuery("");
                  }}
                  className="w-full px-4 py-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--on-surface)]"
                >
                  <option value="numerical">Numerical (Marks)</option>
                  <option value="competency">CBC Competency</option>
                  <option value="both">Combined (Marks + Competency)</option>
                  <option value="cbc">CBC/NCDC Report (A4)</option>
                </select>
                <p className="mt-2 text-xs leading-relaxed text-[var(--t3)]">{reportFormatGuidance}</p>
                {selectedClassStage === "nursery" && (
                  <p className="mt-1 text-xs text-[var(--t3)]">Rating key: 1 = Emerging, 2 = Developing, 3 = Secure.</p>
                )}
                {selectedClassStage === "nursery" && (
                  <p className="mt-1 text-xs text-[var(--t3)]">Rating key: 1 = Emerging, 2 = Developing, 3 = Secure.</p>
                )}
              </div>
            </div>
          </CardBody>
        </Card>

        {generated && reportFormat !== "competency" && progressiveColumnOptions.length > 0 && (
          <Card>
            <CardBody>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-semibold text-[var(--on-surface)]">Progressive report columns</h2>
                  <p className="text-xs text-[var(--t3)]">
                    Choose any combination of the school’s recorded assessments.
                  </p>
                </div>
                <Button variant="secondary" size="sm" onClick={() => setProgressiveVisibleColumns(null)}>
                  Show all
                </Button>
              </div>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-3">
                {progressiveColumnOptions.map(({ key, label }) => (
                  <label
                    key={key}
                    className="inline-flex cursor-pointer items-center gap-2 text-sm text-[var(--on-surface)]"
                  >
                    <input
                      type="checkbox"
                      checked={progressiveVisibleColumns == null || progressiveVisibleColumns.includes(key)}
                      onChange={(event) => {
                        setProgressiveVisibleColumns((current) => {
                          const selected = new Set(current ?? progressiveColumnOptions.map((column) => column.key));
                          if (event.target.checked) selected.add(key);
                          else selected.delete(key);
                          return Array.from(selected);
                        });
                      }}
                      className="h-4 w-4 accent-[var(--primary)]"
                    />
                    {label}
                  </label>
                ))}
              </div>
            </CardBody>
          </Card>
        )}

        {generated && (heldBackMarks > 0 || includeUnpublished) && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-5 flex items-center gap-3">
            <MaterialIcon icon="lock_clock" className="text-amber-600" />
            <div className="flex-1">
              <div className="font-semibold text-amber-800">
                {includeUnpublished
                  ? "These cards include marks that are not published yet"
                  : `${heldBackMarks} mark${heldBackMarks === 1 ? " is" : "s are"} not published, so ${heldBackMarks === 1 ? "it is" : "they are"} left off these cards`}
              </div>
              <div className="text-sm text-amber-700">
                {includeUnpublished
                  ? "Drafts and marks awaiting approval are being printed. Publish marks on the Grades page, then turn this off."
                  : "Marks appear here once the head teacher publishes them on the Grades page. A school that does not use publishing can include every recorded mark instead."}
              </div>
            </div>
            <Button
              variant="secondary"
              onClick={() => {
                setIncludeUnpublished(!includeUnpublished);
                if (selectedClass) void handleGenerate();
              }}
            >
              {includeUnpublished ? "Published only" : "Include them"}
            </Button>
          </div>
        )}

        {generated && hasMissingMarks && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-5 flex items-center gap-3">
            <MaterialIcon icon="warning" className="text-amber-600" style={{ color: "var(--brand-accent)" }} />
            <div>
              <div className="font-semibold text-amber-800">Incomplete Data Detected</div>
              <div className="text-sm text-amber-700">
                {reportFormat === "competency"
                  ? "Missing competency ratings show as Not Started. Incomplete reports are provisional and are not saved as official results."
                  : "Averages use recorded subjects only. Missing or invalid marks show as —. Incomplete reports are provisional: they are not ranked, sent by SMS, or saved as official results."}
              </div>
              <OwlyHelpLink
                question="Why are some marks missing from this report card?"
                className="mt-1 text-amber-800"
              />
            </div>
          </div>
        )}

        {generated && (
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 mb-5">
            <Card>
              <CardBody className="text-center">
                <div className="text-xs font-semibold text-[var(--t3)] mb-1">Class Average</div>
                <div className="text-2xl font-bold text-[var(--primary)]">
                  {stats.avgTotal === null ? "—" : `${stats.avgTotal}%`}
                </div>
                <p className="mt-1 text-xs text-[var(--t3)]">Completed reports only</p>
              </CardBody>
            </Card>
            <Card>
              <CardBody className="text-center">
                <div className="text-xs font-semibold text-[var(--t3)] mb-1">Division 1</div>
                <div className="text-2xl font-bold text-green-600">{stats.div1} students</div>
              </CardBody>
            </Card>
            <Card>
              <CardBody className="text-center">
                <div className="text-xs font-semibold text-[var(--t3)] mb-1">Cards withheld</div>
                <div className="text-2xl font-bold text-red-600">{stats.withFees} students</div>
              </CardBody>
            </Card>
            <Card>
              <CardBody className="text-center">
                <div className="text-xs font-semibold text-[var(--t3)] mb-1">Total Students</div>
                <div className="text-2xl font-bold text-[var(--on-surface)]">{reports.length}</div>
              </CardBody>
            </Card>
          </div>
        )}

        {generated && (
          <div className="flex items-center gap-3 mb-5">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={hideWithFees}
                onChange={(e) => setHideWithFees(e.target.checked)}
                className="w-4 h-4"
              />
              <span className="text-sm font-semibold text-[var(--on-surface)]">
                Withhold report cards from pupils with unpaid fees
              </span>
            </label>
          </div>
        )}

        {generated && (
          <Card>
            <CardBody>
              <div className="mb-4 space-y-2">
                <SearchField
                  label="Search report cards"
                  placeholder="Student name or number…"
                  value={searchQuery}
                  onChange={setSearchQuery}
                />
                <p role="status" className="text-xs text-[var(--t3)]">
                  Showing {displayedReports.length} of {reports.length} report cards
                </p>
              </div>
              {displayedReports.length > 0 ? (
                <div className="overflow-x-auto" role="region" aria-label="Report card results" tabIndex={0}>
                  <table className="block w-full border-collapse md:table md:min-w-[1180px]">
                    <thead className="hidden md:table-header-group">
                      <tr className="bg-[var(--surface-container)] text-left">
                        <th className="px-6 py-4 text-xs uppercase tracking-widest font-semibold text-[var(--t1)]">
                          Student
                        </th>
                        <th className="px-4 py-4 text-xs uppercase tracking-widest font-semibold text-[var(--t1)] text-center">
                          Total
                        </th>
                        <th className="px-4 py-4 text-xs uppercase tracking-widest font-semibold text-[var(--t1)] text-center">
                          Average
                        </th>
                        <th className="px-4 py-4 text-xs uppercase tracking-widest font-semibold text-[var(--t1)] text-center">
                          Position
                        </th>
                        <th className="px-4 py-4 text-xs uppercase tracking-widest font-semibold text-[var(--t1)] text-center">
                          Division
                        </th>
                        <th className="px-4 py-4 text-xs uppercase tracking-widest font-semibold text-[var(--t1)]">
                          Fees
                        </th>
                        <th className="px-4 py-4 text-xs uppercase tracking-widest font-semibold text-[var(--t1)]">
                          Comments
                        </th>
                        <th className="px-6 py-4 text-xs uppercase tracking-widest font-semibold text-[var(--t1)] text-right">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="grid gap-4 md:table-row-group md:divide-y md:divide-[var(--border)]">
                      {displayedReports.map((report) => {
                        const studentComment = comments[report.studentId] || {
                          classTeacher: "",
                          hm: "",
                        };
                        return (
                          <tr
                            key={report.studentId}
                            className="grid grid-cols-2 gap-3 rounded-2xl border border-[var(--border)] p-4 md:table-row md:border-0 md:p-0 md:hover:bg-[var(--surface-container)] transition-colors"
                          >
                            <td className="col-span-2 min-w-0 md:px-6 md:py-4">
                              <div className="flex items-center gap-3">
                                <div className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full">
                                  {report.photoUrl ? (
                                    <Image
                                      src={report.photoUrl}
                                      alt={report.name}
                                      width={36}
                                      height={36}
                                      unoptimized
                                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                                    />
                                  ) : (
                                    <PersonInitials name={report.name} size={36} />
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <div className="break-words font-semibold text-sm text-[var(--primary)]">
                                    {report.name}
                                  </div>
                                  <div className="break-all text-xs text-[var(--t3)] font-mono">
                                    {report.studentNumber}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="md:px-4 md:py-4 md:text-center">
                              <span className="block text-xs text-[var(--t3)] md:hidden">Total marks</span>
                              <span className="font-bold text-lg text-[var(--primary)]">
                                {report.maxMarks ? report.totalMarks : "—"}
                              </span>
                              {report.maxMarks > 0 && (
                                <span className="text-xs text-[var(--t3)]">/{report.maxMarks}</span>
                              )}
                            </td>
                            <td className="md:px-4 md:py-4 md:text-center font-semibold">
                              <span className="block text-xs font-normal text-[var(--t3)] md:hidden">Average</span>
                              <span data-report-average="">{report.maxMarks ? `${report.average}%` : "—"}</span>
                              {report.isComplete === false && (
                                <span className="block text-xs font-normal text-amber-700">
                                  Provisional · {report.recordedSubjects}/{report.subjects.length} subjects
                                </span>
                              )}
                            </td>
                            <td className="md:px-4 md:py-4 md:text-center">
                              <span className="mb-1 block text-xs text-[var(--t3)] md:hidden">Position</span>
                              <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-[var(--primary)] text-white font-bold text-sm">
                                {report.position || "—"}
                              </span>
                            </td>
                            <td className="md:px-4 md:py-4 md:text-center">
                              <span className="mb-1 block text-xs text-[var(--t3)] md:hidden">Division</span>
                              <span
                                className={`whitespace-nowrap px-3 py-1 rounded-full text-xs font-semibold ${report.isComplete === false ? "bg-amber-100 text-amber-800" : ["Division 1", "Division I"].includes(report.division) ? "bg-green-100 text-green-700" : ["Division 2", "Division II"].includes(report.division) ? "bg-blue-100 text-blue-700" : "bg-[var(--surface-container)] text-[var(--t2)]"}`}
                              >
                                {report.division}
                              </span>
                            </td>
                            <td className="col-span-2 md:px-4 md:py-4">
                              <span className="mb-1 block text-xs text-[var(--t3)] md:hidden">Fee balance</span>
                              {report.feeBalance > 0 ? (
                                <span className="text-xs font-semibold text-red-700 bg-red-50 px-2 py-1 rounded-full">
                                  {report.feeBalance.toLocaleString()} UGX
                                </span>
                              ) : (
                                <span className="text-xs font-semibold text-green-700 bg-green-50 px-2 py-1 rounded-full">
                                  Clear
                                </span>
                              )}
                            </td>
                            <td className="col-span-2 min-w-0 md:px-4 md:py-4">
                              <div className="space-y-2 md:max-w-[260px]">
                                <fieldset className="min-w-0 rounded-xl border border-[var(--border)] p-1 sm:p-2">
                                  <legend className="px-1 text-xs font-semibold text-[var(--t3)]">
                                    Behaviour (1–5)
                                  </legend>
                                  <div className="space-y-1.5">
                                    {BEHAVIOUR_SKILLS.map((skill) => {
                                      const current = behaviour[report.studentId]?.[skill] ?? null;
                                      return (
                                        <div
                                          key={skill}
                                          className="flex min-w-0 flex-col gap-1 sm:flex-row sm:items-center sm:gap-1.5"
                                        >
                                          <span className="min-w-0 text-xs text-[var(--t2)] sm:flex-1 sm:truncate">
                                            {skill}
                                          </span>
                                          <div
                                            role="radiogroup"
                                            aria-label={`${skill} rating for ${report.name}`}
                                            className="grid grid-cols-3 gap-1 sm:flex sm:gap-0.5"
                                          >
                                            {[1, 2, 3, 4, 5].map((value) => (
                                              <button
                                                key={value}
                                                type="button"
                                                role="radio"
                                                aria-checked={current === value}
                                                aria-label={`${skill} ${value} of 5`}
                                                disabled={savingRating === `${report.studentId}:${skill}`}
                                                onClick={() =>
                                                  handleRate(report.studentId, skill, current === value ? null : value)
                                                }
                                                className={`h-11 w-11 rounded-md text-xs font-bold transition-colors sm:h-8 sm:w-8 ${
                                                  current === value
                                                    ? "bg-[var(--primary)] text-white"
                                                    : "bg-[var(--surface-container-low)] text-[var(--t3)] hover:bg-[var(--navy-soft)]"
                                                }`}
                                              >
                                                {value}
                                              </button>
                                            ))}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </fieldset>
                                <div>
                                  <label
                                    htmlFor={`teacher-comment-${report.studentId}`}
                                    className="text-xs font-semibold text-[var(--t3)]"
                                  >
                                    Class Teacher
                                  </label>
                                  <textarea
                                    id={`teacher-comment-${report.studentId}`}
                                    rows={3}
                                    value={studentComment.classTeacher}
                                    disabled={!remarksLoaded && !isDemo}
                                    onChange={(e) =>
                                      handleCommentChange(report.studentId, "classTeacher", e.target.value)
                                    }
                                    onBlur={() => handleCommentBlur(report.studentId, "classTeacher")}
                                    className="min-h-11 w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm leading-relaxed"
                                    placeholder="Class teacher comment..."
                                  />
                                </div>
                                <div>
                                  <label
                                    htmlFor={`hm-comment-${report.studentId}`}
                                    className="text-xs font-semibold text-[var(--t3)]"
                                  >
                                    Headteacher
                                  </label>
                                  <textarea
                                    id={`hm-comment-${report.studentId}`}
                                    rows={3}
                                    value={studentComment.hm}
                                    disabled={!remarksLoaded && !isDemo}
                                    onChange={(e) => handleCommentChange(report.studentId, "hm", e.target.value)}
                                    onBlur={() => handleCommentBlur(report.studentId, "hm")}
                                    className="min-h-11 w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm leading-relaxed"
                                    placeholder="HM comment..."
                                  />
                                </div>
                                {(reportFormat !== "cbc" || isLowerSecondaryClass(report.className)) &&
                                  resolveReportRows(reportRows, (selectedClassObj as any)?.level).length === 0 && (
                                    <details className="rounded-xl border border-[var(--border)] px-3">
                                      <summary className="flex min-h-11 cursor-pointer items-center text-xs font-semibold text-[var(--primary)]">
                                        Subject remarks
                                      </summary>
                                      <div className="space-y-2 pb-3">
                                        {report.subjects.map((subject) => {
                                          if (!subject.subjectId || subject.isMissing) return null;
                                          const id = `subject-remark-${report.studentId}-${subject.subjectId}`;
                                          return (
                                            <div key={subject.subjectId}>
                                              <label htmlFor={id} className="text-xs text-[var(--t3)]">
                                                {subject.name}
                                              </label>
                                              <input
                                                id={id}
                                                type="text"
                                                maxLength={60}
                                                defaultValue={subject.teacherRemark || ""}
                                                placeholder={
                                                  subject.competencyNotes || suggestSubjectRemark(subject.uganda?.avg)
                                                }
                                                onBlur={(e) => {
                                                  const value = e.target.value.trim();
                                                  if (value !== (subject.teacherRemark || "")) {
                                                    void saveSubjectRemark(report.studentId, subject.subjectId!, value);
                                                  }
                                                }}
                                                className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
                                              />
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </details>
                                  )}
                                <button
                                  onClick={() => handleSuggestComment(report)}
                                  type="button"
                                  className="min-h-11 w-full text-xs font-semibold text-[var(--primary)] hover:underline"
                                >
                                  Auto-suggest
                                </button>
                              </div>
                            </td>
                            <td className="col-span-2 md:px-6 md:py-4">
                              <div className="flex flex-wrap gap-1.5 md:justify-end">
                                {reportFormat !== "cbc" &&
                                  !isLowerSecondaryClass(report.className) &&
                                  !isUpperSecondaryClass(report.className) && (
                                    <button
                                      onClick={() => handlePrintUganda(report)}
                                      title="Print Uganda progress report"
                                      aria-label={`Print Uganda progress report for ${report.name}`}
                                      className="p-2 rounded-lg hover:bg-[var(--surface-container)] text-[var(--t3)] min-h-[44px] min-w-[44px] flex items-center justify-center"
                                    >
                                      <MaterialIcon className="text-xl">print</MaterialIcon>
                                    </button>
                                  )}
                                <button
                                  onClick={() => handlePrintReport(report)}
                                  title={reportFormat === "cbc" ? "Print CBC report" : "Print standard card"}
                                  aria-label={`${reportFormat === "cbc" ? "Print CBC report" : "Print standard card"} for ${report.name}`}
                                  className="p-2 rounded-lg hover:bg-[var(--surface-container)] text-[var(--t3)] min-h-[44px] min-w-[44px] flex items-center justify-center"
                                >
                                  <MaterialIcon className="text-xl">description</MaterialIcon>
                                </button>
                                <button
                                  onClick={() => handleDownloadPDF(report)}
                                  title="Download PDF"
                                  aria-label={`Download PDF for ${report.name}`}
                                  className="p-2 rounded-lg hover:bg-[var(--surface-container)] text-[var(--t3)] min-h-[44px] min-w-[44px] flex items-center justify-center"
                                >
                                  <MaterialIcon className="text-xl">download</MaterialIcon>
                                </button>
                                {canSms && (
                                  <button
                                    onClick={() => handleSendSms(report)}
                                    disabled={sendingSms || report.isComplete === false}
                                    title="Send SMS"
                                    aria-label={`Send results by SMS for ${report.name}`}
                                    className="min-h-11 min-w-11 p-2 rounded-lg hover:bg-[var(--surface-container)] text-[var(--t3)] disabled:opacity-40"
                                  >
                                    <MaterialIcon className="text-xl">sms</MaterialIcon>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-[var(--border)] p-5 text-center">
                  <EmptyState
                    icon="filter_alt_off"
                    title={reports.length ? "No matching report cards" : "No report cards generated"}
                    description={
                      reports.length
                        ? "Try another name or number, or clear the fee filter."
                        : "Choose a class with students and generate its report cards."
                    }
                    owlyQuestion="How do I generate report cards for a class?"
                  />
                  {reports.length > 0 && (
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setSearchQuery("");
                        setHideWithFees(false);
                      }}
                    >
                      Clear report filters
                    </Button>
                  )}
                </div>
              )}
            </CardBody>
          </Card>
        )}

        {!generated && (
          <Card>
            <CardBody>
              <EmptyState
                icon="summarize"
                title="Generate Cards"
                description="Select a class and click Generate to create report cards with positions, divisions, and comments."
                owlyQuestion="How do I generate report cards for a class?"
              />
            </CardBody>
          </Card>
        )}
      </div>
    </PageErrorBoundary>
  );
}
