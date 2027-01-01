"use client";
import { PageErrorBoundary } from "@/components/PageErrorBoundary";
import { useState, useCallback, useEffect } from "react";
import { useAuth } from "@/lib/auth-context";
import { useAcademic } from "@/lib/academic-context";
import { useStudents, useClasses } from "@/lib/hooks";
import ReportCard from "@/components/reports/ReportCard";
import type { ReportCard as ReportCardType } from "@/types";
import Image from "next/image";
import { PageHeader } from "@/components/ui/PageHeader";
import { logger } from "@/lib/logger";
import { useToast } from "@/components/Toast";
import { writePrintDocument } from "@/lib/print-window";
import MaterialIcon from "@/components/MaterialIcon";
import { Button } from "@/components/ui/index";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/EmptyState";
import { Card } from "@/components/ui/Card";
import PersonInitials from "@/components/ui/PersonInitials";
import { APP_NAME } from "@/lib/app-name";
import { sumUgandaTotals } from "@/lib/uganda-report";
import { generateUgandaPrimaryBody } from "@/components/reports/ugandaPrimaryReport";
import { mediaUrl } from "@/lib/media-url";

export default function ReportsPage() {
  const { school, refreshSchoolFromAPI } = useAuth();
  const { academicYear, currentTerm } = useAcademic();
  const { students, loading: studentsLoading } = useStudents(school?.id, { limit: 5000 });
  const { classes } = useClasses(school?.id);
  const toast = useToast();

  const [searchTerm, setSearchTerm] = useState("");
  const [selectedClass, setSelectedClass] = useState("");
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [studentListLimit, setStudentListLimit] = useState(50);
  const [reportData, setReportData] = useState<ReportCardType | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);
  const [assessmentColumns, setAssessmentColumns] = useState<string[] | null>(null);
  const reportSubjects = ((reportData as any)?.subjects || []) as any[];
  const assessmentModel = (reportData as any)?.assessmentModel as string | undefined;
  const progressiveAssessmentOptions = new Map<string, string>();
  reportSubjects.forEach((subject) =>
    (subject.assessmentBreakdown || []).forEach((item: any) => progressiveAssessmentOptions.set(item.type, item.label)),
  );
  const assessmentOptions: Array<{ key: string; label: string }> =
    assessmentModel === "uganda_primary"
      ? [
          { key: "bot", label: "BOT" },
          { key: "mot", label: "MOT" },
          { key: "eot", label: "EOT" },
          { key: "avg", label: "Average" },
          { key: "agg", label: "Aggregate" },
          { key: "grade", label: "Grade" },
          { key: "remarks", label: "Remarks" },
        ]
      : assessmentModel === "secondary_progressive"
        ? [
            ...Array.from(progressiveAssessmentOptions.entries()).map(([key, label]) => ({ key, label })),
            { key: "grade", label: "Grade" },
            { key: "descriptor", label: "Grade descriptor" },
            { key: "remark", label: "Teacher remark" },
          ]
        : assessmentModel === "weighted"
          ? [
              { key: "ca1", label: "CA1" },
              { key: "ca2", label: "CA2" },
              { key: "ca3", label: "CA3" },
              { key: "ca4", label: "CA4" },
              { key: "project", label: "Project" },
              { key: "totalCA", label: "CA Average" },
              { key: "exam", label: "Exam" },
              { key: "finalScore", label: "Final total" },
              { key: "grade", label: "Grade" },
            ]
          : [];
  const isAssessmentColumnVisible = (key: string) => assessmentColumns == null || assessmentColumns.includes(key);
  const showOverallSummary =
    assessmentColumns == null ||
    assessmentColumns.some((key) =>
      ["avg", "average", "agg", "aggregatePoints", "final_average", "finalScore"].includes(key),
    );

  useEffect(() => {
    refreshSchoolFromAPI?.().catch((err) => logger.warn("[reports] refreshSchoolFromAPI failed", err));
  }, [refreshSchoolFromAPI]);

  const toDataUrl = async (url: string): Promise<string> => {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error("Failed to load image");
    }
    const blob = await response.blob();
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = reader.result;
        if (typeof result === "string") {
          resolve(result);
          return;
        }
        reject(new Error("Failed to encode image"));
      };
      reader.onerror = () => reject(new Error("Failed to encode image"));
      reader.readAsDataURL(blob);
    });
  };

  const filteredStudents = students.filter((s) => {
    const matchesSearch =
      `${s.first_name} ${s.last_name}`.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.student_number?.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesClass = selectedClass === "" || s.class_id === selectedClass;
    return matchesSearch && matchesClass;
  });

  useEffect(() => {
    setStudentListLimit(50);
  }, [searchTerm, selectedClass]);

  const fetchStudentReport = useCallback(
    async (studentId: string) => {
      try {
        setLoadingReport(true);
        const student = students.find((s) => s.id === studentId);
        if (!student) return;

        const response = await fetch("/api/reports/", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            studentId,
            schoolId: school?.id,
            term: currentTerm,
            academicYear,
          }),
        });

        if (!response.ok) {
          const errBody = await response.json().catch(() => null);
          const errMessage =
            (errBody && typeof errBody.error === "string" && errBody.error) || "Failed to fetch report from API";
          logger.error("Failed to fetch report from API:", errMessage);
          toast.error(errMessage);
          return;
        }

        const { data } = await response.json();

        const subjectGrades: Record<string, { name: string; code: string; scores: Record<string, number> }> = {};
        data.subjects?.forEach((s: any) => {
          if (!subjectGrades[s.name]) {
            subjectGrades[s.name] = {
              name: s.name,
              code: s.code,
              scores: {},
            };
          }
        });

        const subjects =
          data.subjects?.map((s: any) => ({
            name: s.name,
            code: s.code,
            ca1: s.ca1 || 0,
            ca2: s.ca2 || 0,
            ca3: s.ca3 || 0,
            ca4: s.ca4 || 0,
            project: s.project || 0,
            exam: s.exam || 0,
            totalCA: s.totalCA ?? null,
            finalScore: s.finalScore ?? null,
            bot: s.bot ?? null,
            mot: s.mot ?? null,
            eot: s.eot ?? null,
            average: s.average ?? null,
            aggregatePoints: s.aggregatePoints ?? null,
            assessmentBreakdown: s.assessmentBreakdown ?? [],
            gradeDescriptor: s.gradeDescriptor ?? "",
            teacherRemark: s.teacherRemark ?? "",
            grade: s.grade || (data.assessmentModel === "uganda_primary" ? "—" : "F9"),
          })) || [];

        setReportData({
          student: {
            first_name: data.student?.first_name || student.first_name,
            last_name: data.student?.last_name || student.last_name,
            student_number: data.student?.student_number || student.student_number || "N/A",
            gender: data.student?.gender || student.gender,
            photo_url: mediaUrl(data.student?.photo_url || student.photo_url),
            ple_index_number: data.student?.ple_index_number,
            classes: data.student?.classes || student.classes,
          },
          school: {
            name: data.school?.name || school?.name || APP_NAME,
            district: data.school?.district || school?.district || "Uganda",
            address: data.school?.address,
            phone: data.school?.phone,
            logo_url: data.school?.logo_url || school?.logo_url,
            uneab_center_number: data.school?.uneab_center_number || school?.uneb_center_number,
            primary_color: data.school?.primary_color || school?.primary_color,
            accent_color: data.school?.accent_color || school?.accent_color,
            school_motto: data.school?.school_motto,
            motto: data.school?.motto || school?.motto,
            report_header_text: data.school?.report_header_text,
            report_footer_text: data.school?.report_footer_text,
            report_header: data.school?.report_header,
            report_footer: data.school?.report_footer,
            signature_headteacher_url: mediaUrl(
              data.school?.signature_headteacher_url || school?.signature_headteacher_url,
            ),
            signature_class_teacher_url: mediaUrl(
              data.school?.signature_class_teacher_url || school?.signature_class_teacher_url,
            ),
          },
          term: data.term || currentTerm,
          academicYear: data.academicYear || academicYear,
          assessmentModel: data.assessmentModel || "weighted",
          subjects,
          attendance: data.attendance || {
            total: 0,
            present: 0,
            absent: 0,
            late: 0,
          },
          overall: data.overall || {
            average: 0,
            grade: "F9",
            division: "Ungraded",
          },
        });

        setSelectedStudentId(studentId);
      } catch (err) {
        logger.error("Error:", err);
        toast.error(err instanceof Error ? err.message : "Failed to fetch student report");
      } finally {
        setLoadingReport(false);
      }
    },
    [students, currentTerm, academicYear, school, toast],
  );

  const handleBulkPrint = useCallback(async () => {
    try {
      setLoadingReport(true);
      const reports = [];

      for (const student of filteredStudents) {
        const response = await fetch("/api/reports/", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            studentId: student.id,
            schoolId: school?.id,
            term: currentTerm,
            academicYear,
          }),
        });

        if (response.ok) {
          const { data } = await response.json();
          reports.push(data);
        }
      }

      if (reports.length === 0) return;

      const printWindow = window.open("", "_blank");
      if (!printWindow) return;

      const primaryColor = school?.primary_color || "var(--secondary, #002045)";
      const reportHeader = (school as any)?.report_header_text || (school as any)?.report_header || "";
      const logoUrl = school?.logo_url || "";

      const bulkPrintStyles = `
        * { font-family: 'Segoe UI', Arial, sans-serif; margin: 0; padding: 0; box-sizing: border-box; }
        body { padding: 15px; }
        .report-card { max-width: 800px; margin: 0 auto 30px; border: 2px solid ${primaryColor}; page-break-after: always; }
        .report-card:last-child { page-break-after: auto; }
        h2.section { font-size: 14px; text-decoration: underline; margin: 16px 0 4px; }
        .header { background: ${primaryColor}; color: white; padding: 20px; text-align: center; }
        .school-logo { max-width: 60px; max-height: 60px; object-fit: contain; margin: 0 auto 8px; display: block; }
        .school-name { font-size: 22px; font-weight: bold; }
        .student-info { padding: 15px; display: flex; justify-content: space-between; border-bottom: 2px solid ${primaryColor}; background: #fafbfc; }
        .info-label { font-size: 10px; color: #666; text-transform: uppercase; }
        .info-value { font-size: 13px; font-weight: 600; color: #1a1a1a; }
        table { width: 100%; border-collapse: collapse; font-size: 11px; }
        th { background: ${primaryColor}; color: white; padding: 8px 4px; text-align: center; border: 1px solid ${primaryColor}; }
        td { padding: 6px 4px; text-align: center; border: 1px solid var(--border, #ddd); }
        td:first-child { text-align: left; padding-left: 8px; font-weight: 500; }
        .summary { padding: 15px; border-top: 2px solid ${primaryColor}; }
        .summary-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
        .summary-item { text-align: center; padding: 12px; border: 1px solid #eee; border-radius: 8px; background: #fafbfc; }
        .summary-value { font-size: 18px; font-weight: 800; color: ${primaryColor}; }
        .progressive-report { padding:16px;border:1px solid #cbd5e1;page-break-after:always }
        .progressive-header { min-height:90px;padding:8px 70px;text-align:center;position:relative }
        .progressive-header img.logo { position:absolute;left:0;top:0;max-width:56px;max-height:52px;object-fit:contain }
        .progressive-header img.photo { position:absolute;right:0;top:0;width:56px;height:70px;object-fit:cover;border:1px solid #cbd5e1 }
        .progressive-header h1 { font-size:18px;color:${primaryColor};margin:4px 0 }
        .progressive-info { display:grid;grid-template-columns:repeat(3,1fr);gap:7px;padding:9px;border:1px solid #cbd5e1;margin:8px 0 }
        .progressive-info small { display:block;color:#64748b;font-size:9px;text-transform:uppercase }
        .progressive-table { width:100%;border-collapse:collapse;font-size:9px }
        .progressive-table th { background:${primaryColor};color:white;text-align:left;padding:6px 4px }
        .progressive-table td { border:1px solid #cbd5e1;padding:5px 4px;text-align:left }
        .progressive-table td.num { text-align:center }
        .progressive-summary { display:flex;justify-content:space-around;margin:8px 0;padding:8px;border:1px solid #cbd5e1 }
        .progressive-remark { border:1px solid #cbd5e1;padding:7px;margin:6px 0;min-height:38px }
        .progressive-note { font-size:8px;color:var(--t3, #475569);margin-top:7px }
        @media print { body { padding: 0; } }
      `;

      const bulkPrintContent = reports
        .map((report: any) => {
          if (report.assessmentModel === "uganda_primary") {
            const subjects = (report.subjects || []).map((subject: any) => ({
              name: subject.name,
              bot: subject.bot ?? null,
              mot: subject.mot ?? null,
              eot: subject.eot ?? null,
              avg: subject.average ?? null,
              agg: subject.aggregatePoints ?? null,
              grade: subject.grade || "—",
              remarks: "",
            }));
            const totals = sumUgandaTotals(
              subjects.map((subject: any) => ({
                mid: subject.bot,
                end: subject.eot,
                avg: subject.avg,
                agg: subject.agg,
              })),
            );
            return `<div class="report-card">${generateUgandaPrimaryBody({
              school: {
                name: report.school?.name || school?.name || APP_NAME,
                address: report.school?.address,
                phone: report.school?.phone || report.school?.email,
                motto: report.school?.school_motto || report.school?.motto,
                logoUrl: report.school?.logo_url || logoUrl,
                sigClassUrl: report.school?.signature_class_teacher_url,
                sigHeadUrl: report.school?.signature_headteacher_url,
              },
              pupil: {
                name: `${report.student?.first_name || ""} ${report.student?.last_name || ""}`.trim(),
                studentNumber: report.student?.ple_index_number || report.student?.student_number || "—",
                pupilId: report.student?.student_number || "—",
                gender:
                  report.student?.gender === "M"
                    ? "Male"
                    : report.student?.gender === "F"
                      ? "Female"
                      : report.student?.gender || "",
                className: report.student?.classes?.name || "N/A",
                photoUrl: report.student?.photo_url,
                term: report.term,
                year: report.academicYear,
                attendancePresent: report.attendance?.present ?? null,
                attendanceTotal: report.attendance?.total ?? null,
              },
              subjects,
              totals: {
                ...totals,
                avgMean: report.overall?.average ?? totals.avgMean,
                aggSum: report.overall?.aggregate ?? totals.aggSum,
                division: report.overall?.division || totals.division,
              },
              assessmentColumns,
              comments: { classTeacher: "", hm: "" },
              position: report.overall?.position,
              feeBalance: null,
              nextTermBegins: null,
            })}</div>`;
          }
          if (report.assessmentModel === "secondary_progressive") {
            const studentName = `${report.student?.first_name || ""} ${report.student?.last_name || ""}`.trim();
            const h = (value: unknown) =>
              String(value ?? "")
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;")
                .replace(/\"/g, "&quot;")
                .replace(/'/g, "&#39;");
            const reportAssessmentColumns = Array.from(
              new Set<string>(
                (report.subjects || []).flatMap((subject: any) =>
                  (subject.assessmentBreakdown || []).map((item: any) => String(item.type)),
                ),
              ),
            );
            const progressiveKeys = [...reportAssessmentColumns, "grade", "descriptor", "remark"].filter(
              isAssessmentColumnVisible,
            );
            const progressiveLabels: Record<string, string> = {};
            (report.subjects || []).forEach((subject: any) =>
              (subject.assessmentBreakdown || []).forEach((item: any) => {
                progressiveLabels[String(item.type)] = String(item.label || item.type);
              }),
            );
            const progressiveSubjects = (report.subjects || [])
              .map((subject: any) => {
                const values = subject.assessmentBreakdown || [];
                const score = (type: string) => values.find((value: any) => value.type === type)?.score;
                const valuesByKey: Record<string, string> = {
                  holiday_package: score("holiday_package") ?? "—",
                  mid_term: score("mid_term") ?? "—",
                  final_average: score("final_average") ?? "—",
                  grade: h(subject.grade || "—"),
                  descriptor: h(subject.gradeDescriptor || "—"),
                  remark: h(subject.teacherRemark || ""),
                };
                return `<tr><td>${h(subject.name)}</td>${progressiveKeys.map((key) => `<td class="num">${["grade", "final_average"].includes(key) ? `<strong>${valuesByKey[key]}</strong>` : valuesByKey[key]}</td>`).join("")}</tr>`;
              })
              .join("");
            const progressiveColumns = progressiveKeys.map(
              (key) =>
                progressiveLabels[key] ||
                ({ grade: "Grade", descriptor: "Grade descriptor", remark: "TR" } as Record<string, string>)[key] ||
                key,
            );
            return `<article class="progressive-report"><header class="progressive-header">
              ${report.school?.logo_url || logoUrl ? `<img class="logo" src="${h(report.school?.logo_url || logoUrl)}" alt="School logo">` : ""}
              ${report.student?.photo_url ? `<img class="photo" src="${h(report.student.photo_url)}" alt="${h(studentName)}">` : ""}
              <strong>${h(report.school?.name || school?.name || APP_NAME)}</strong>
              ${report.school?.motto || report.school?.school_motto ? `<div>${h(report.school.motto || report.school.school_motto)}</div>` : ""}
              <div>${h(report.school?.address || "")}${report.school?.phone ? ` · ${h(report.school.phone)}` : ""}</div>
              <h1>TERM ${h(report.term)} PROGRESSIVE REPORT</h1><div>${h(report.academicYear)}</div></header>
              <section class="progressive-info"><div><small>Student name</small><strong>${h(studentName)}</strong></div>
              <div><small>Learner ID</small><strong>${h(report.student?.student_number || "—")}</strong></div>
              <div><small>Class</small><strong>${h(report.student?.classes?.name || "—")}</strong></div>
              <div><small>Gender</small><strong>${h(report.student?.gender || "—")}</strong></div>
              <div><small>Term</small><strong>${h(report.term)} · ${h(report.academicYear)}</strong></div>
              <div><small>Position</small><strong>${h(report.overall?.position || "—")}</strong></div></section>
              <table class="progressive-table"><thead><tr><th>Subject</th>${progressiveColumns.map((column) => `<th>${column}</th>`).join("")}</tr></thead><tbody>${progressiveSubjects}</tbody></table>
              ${showOverallSummary ? `<div class="progressive-summary"><span>Overall average: <strong>${report.overall?.average == null ? "—" : `${h(report.overall.average)}%`}</strong></span><span>Points (A=5 to E=1): <strong>${h(report.overall?.points ?? "—")}</strong></span><span>Division: <strong>—</strong></span></div>` : ""}
              <div class="progressive-remark"><strong>Class teacher’s remarks</strong><br>${h(report.overall?.classTeacherRemark || "")}</div>
              <div class="progressive-remark"><strong>Headteacher’s remarks</strong><br>${h(report.overall?.headTeacherRemark || "")}</div>
              <div class="progressive-note">HPG = Holiday Package · Midterm / Mock = the school’s mid-term assessment. Final uses this school’s configured assessment basis. Grade bands: A 85–100 · B 75–84 · C 65–74 · D 50–64 · E below 50.</div></article>`;
          }
          const weightedKeys = ["totalCA", "exam", "finalScore", "grade"].filter(isAssessmentColumnVisible);
          const weightedLabels: Record<string, string> = {
            totalCA: "CA Average",
            exam: "Exam",
            finalScore: "Final total",
            grade: "Grade",
          };
          return `
        <div class="report-card">
          <div class="header">
            ${logoUrl ? `<img src="${logoUrl}" alt="School logo" class="school-logo" />` : ""}
            <div class="school-name">${report.school?.name || school?.name}</div>
            <div>${reportHeader || `TERM ${report.term} REPORT CARD — ${report.academicYear}`}</div>
          </div>
          <div class="student-info">
            <div>
              <div class="info-label">Student Name</div>
              <div class="info-value">${report.student?.first_name} ${report.student?.last_name}</div>
            </div>
            <div>
              <div class="info-label">Class</div>
              <div class="info-value">${report.student?.classes?.name || "N/A"}</div>
            </div>
            <div>
              <div class="info-label">Student No.</div>
              <div class="info-value">${report.student?.student_number || "N/A"}</div>
            </div>
          </div>
           <table>
            <thead>
              <tr>
                <th>Subject</th>${weightedKeys.map((key) => `<th>${weightedLabels[key]}</th>`).join("")}
              </tr>
            </thead>
            <tbody>
              ${(report.subjects || [])
                .map(
                  (s: any) => `
                <tr>
                  <td>${s.name}</td>
                  ${weightedKeys.map((key) => `<td>${key === "totalCA" ? Math.round(s.totalCA || 0) : key === "exam" ? s.exam || 0 : key === "finalScore" ? Math.round(s.finalScore || 0) : s.grade || "F9"}</td>`).join("")}
                </tr>
              `,
                )
                .join("")}
            </tbody>
          </table>
          ${
            showOverallSummary
              ? `<div class="summary">
            <div class="summary-grid">
              <div class="summary-item">
                <div class="summary-value">${report.overall?.average == null ? "—" : `${report.overall.average}%`}</div>
                <div>Average</div>
              </div>
              <div class="summary-item">
                <div class="summary-value">${report.overall?.grade || "F9"}</div>
                <div>Grade</div>
              </div>
              <div class="summary-item">
                <div class="summary-value">${report.overall?.division || "Ungraded"}</div>
                <div>Division</div>
              </div>
            </div>
          </div>`
              : ""
          }
        </div>
      `;
        })
        .join("");

      // document.open() left document.body null, so the next line threw and
      // the popup stayed blank -- an empty tab and no PDF.
      writePrintDocument(printWindow, `Bulk Report Cards - ${school?.name || "School"}`, bulkPrintContent, {
        styles: bulkPrintStyles,
      });
      const printImages = Array.from(printWindow.document.images);
      await Promise.all(
        printImages.map((image) =>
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
    } catch (err) {
      logger.error("Error in bulk print:", err);
      toast.error(err instanceof Error ? err.message : "Failed to generate bulk print");
    } finally {
      setLoadingReport(false);
    }
  }, [filteredStudents, school, currentTerm, academicYear, toast, assessmentColumns, showOverallSummary]);

  const handleGenerateReport = useCallback(
    async (studentId: string) => {
      try {
        const response = await fetch("/api/reports/", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            studentId,
            schoolId: school?.id,
            term: currentTerm,
            academicYear,
          }),
        });

        if (!response.ok) {
          const errBody = await response.json().catch(() => null);
          const errMessage =
            (errBody && typeof errBody.error === "string" && errBody.error) || "Failed to generate report";
          logger.error("Failed to generate report:", errMessage);
          toast.error(errMessage);
          return;
        }

        const { data } = await response.json();

        const subjectGrades: Record<string, { name: string; code: string; scores: Record<string, number> }> = {};
        data.subjects?.forEach((s: any) => {
          if (!subjectGrades[s.name]) {
            subjectGrades[s.name] = {
              name: s.name,
              code: s.code,
              scores: {},
            };
          }
        });

        const subjects =
          data.subjects?.map((s: any) => ({
            name: s.name,
            code: s.code,
            ca1: s.ca1 || 0,
            ca2: s.ca2 || 0,
            ca3: s.ca3 || 0,
            ca4: s.ca4 || 0,
            project: s.project || 0,
            exam: s.exam || 0,
            totalCA: s.totalCA ?? null,
            finalScore: s.finalScore ?? null,
            bot: s.bot ?? null,
            mot: s.mot ?? null,
            eot: s.eot ?? null,
            average: s.average ?? null,
            aggregatePoints: s.aggregatePoints ?? null,
            assessmentBreakdown: s.assessmentBreakdown ?? [],
            gradeDescriptor: s.gradeDescriptor ?? "",
            teacherRemark: s.teacherRemark ?? "",
            grade: s.grade || (data.assessmentModel === "uganda_primary" ? "—" : "F9"),
          })) || [];

        const reportDataForPDF = {
          student: {
            first_name: data.student?.first_name || "N/A",
            last_name: data.student?.last_name || "N/A",
            student_number: data.student?.student_number || "N/A",
            gender: data.student?.gender || "M",
            photo_url: mediaUrl(data.student?.photo_url),
            classes: data.student?.classes,
          },
          school: {
            name: data.school?.name || school?.name || APP_NAME,
            district: data.school?.district || school?.district || "Uganda",
            primary_color: data.school?.primary_color,
            logo_url: data.school?.logo_url || school?.logo_url,
            report_header_text: data.school?.report_header_text || data.school?.report_header,
            report_footer_text: data.school?.report_footer_text || data.school?.report_footer,
          },
          term: data.term || currentTerm,
          academicYear: data.academicYear || academicYear,
          assessmentModel: data.assessmentModel || "weighted",
          subjects,
          attendance: data.attendance || {
            total: 0,
            present: 0,
            absent: 0,
            late: 0,
          },
          overall: data.overall || {
            average: data.assessmentModel === "uganda_primary" ? null : 0,
            grade: data.assessmentModel === "uganda_primary" ? "—" : "F9",
            division: data.assessmentModel === "uganda_primary" ? "—" : "Ungraded",
          },
        };

        const { jsPDF } = await import("jspdf");
        const { default: autoTable } = await import("jspdf-autotable");

        const doc = new jsPDF();
        const primaryColor = data.school?.primary_color || school?.primary_color || "var(--secondary, #002045)";

        const hexToRgb = (hex: string) => {
          const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
          return result
            ? {
                r: parseInt(result[1], 16),
                g: parseInt(result[2], 16),
                b: parseInt(result[3], 16),
              }
            : { r: 0, g: 32, b: 69 };
        };

        const pc = hexToRgb(primaryColor);

        doc.setFillColor(pc.r, pc.g, pc.b);
        doc.rect(0, 0, 210, 40, "F");

        if (reportDataForPDF.school.logo_url) {
          try {
            const logoData = await toDataUrl(reportDataForPDF.school.logo_url);
            const logoFormat = logoData.startsWith("data:image/jpeg") ? "JPEG" : "PNG";
            doc.addImage(logoData, logoFormat, 14, 6, 18, 18);
          } catch {
            // Continue PDF generation if logo cannot be loaded.
          }
        }

        doc.setTextColor(255, 255, 255);
        doc.setFontSize(18);
        doc.text(reportDataForPDF.school.name, 105, 15, { align: "center" });
        doc.setFontSize(11);
        doc.setFont("helvetica", "bold");
        doc.text(
          reportDataForPDF.school.report_header_text ||
            `TERM ${reportDataForPDF.term} REPORT CARD — ${reportDataForPDF.academicYear}`,
          105,
          37,
          { align: "center" },
        );

        doc.setTextColor(0, 0, 0);
        doc.setFontSize(10);
        doc.setFont("helvetica", "normal");
        const studentY = 50;
        doc.text(`Name: ${reportDataForPDF.student.first_name} ${reportDataForPDF.student.last_name}`, 14, studentY);
        doc.text(`Class: ${reportDataForPDF.student.classes?.name || "N/A"}`, 120, studentY);
        doc.text(`Student No: ${reportDataForPDF.student.student_number}`, 14, studentY + 7);

        const isSelectedColumn = (key: string) => assessmentColumns == null || assessmentColumns.includes(key);
        const pdfSubjects = reportDataForPDF.subjects as any[];
        let pdfColumns: Array<{ key: string; label: string; value: (subject: any) => unknown }>;
        if (reportDataForPDF.assessmentModel === "secondary_progressive") {
          const types = Array.from(
            new Set(
              pdfSubjects.flatMap((subject) => (subject.assessmentBreakdown || []).map((item: any) => item.type)),
            ),
          );
          const labels = Object.fromEntries(
            pdfSubjects.flatMap((subject) =>
              (subject.assessmentBreakdown || []).map((item: any) => [item.type, item.label]),
            ),
          ) as Record<string, string>;
          pdfColumns = [
            ...types.map((type) => ({
              key: type,
              label: labels[type] || type,
              value: (subject: any) =>
                subject.assessmentBreakdown?.find((item: any) => item.type === type)?.score ?? "—",
            })),
            { key: "grade", label: "Grade", value: (subject: any) => subject.grade || "—" },
            { key: "descriptor", label: "Grade descriptor", value: (subject: any) => subject.gradeDescriptor || "—" },
            { key: "remark", label: "Teacher remark", value: (subject: any) => subject.teacherRemark || "" },
          ].filter((column) => isSelectedColumn(column.key));
        } else if (reportDataForPDF.assessmentModel === "uganda_primary") {
          pdfColumns = [
            { key: "bot", label: "BOT /100", value: (subject: any) => subject.bot ?? "—" },
            { key: "mot", label: "MOT /100", value: (subject: any) => subject.mot ?? "—" },
            { key: "eot", label: "EOT /100", value: (subject: any) => subject.eot ?? "—" },
            { key: "avg", label: "Average", value: (subject: any) => subject.average ?? "—" },
            { key: "agg", label: "Aggregate", value: (subject: any) => subject.aggregatePoints ?? "—" },
            { key: "grade", label: "Grade", value: (subject: any) => subject.grade || "—" },
          ].filter((column) => isSelectedColumn(column.key));
        } else {
          pdfColumns = [
            { key: "ca1", label: "CA1", value: (subject: any) => subject.ca1 ?? "—" },
            { key: "ca2", label: "CA2", value: (subject: any) => subject.ca2 ?? "—" },
            { key: "ca3", label: "CA3", value: (subject: any) => subject.ca3 ?? "—" },
            { key: "ca4", label: "CA4", value: (subject: any) => subject.ca4 ?? "—" },
            { key: "project", label: "Project", value: (subject: any) => subject.project ?? "—" },
            { key: "totalCA", label: "CA Average", value: (subject: any) => Math.round(subject.totalCA || 0) },
            { key: "exam", label: "Exam", value: (subject: any) => subject.exam ?? "—" },
            { key: "finalScore", label: "Final total", value: (subject: any) => Math.round(subject.finalScore || 0) },
            { key: "grade", label: "Grade", value: (subject: any) => subject.grade || "—" },
          ].filter((column) => isSelectedColumn(column.key));
        }
        const tableData = pdfSubjects.map((subject) => [
          subject.name,
          ...pdfColumns.map((column) => column.value(subject)),
        ]);

        autoTable(doc, {
          startY: 65,
          head: [["Subject", ...pdfColumns.map((column) => column.label)]],
          body: tableData,
          styles: { fontSize: 8, cellPadding: 2 },
          headStyles: { fillColor: [pc.r, pc.g, pc.b], textColor: 255 },
        });

        const summaryY = (doc as any).lastAutoTable.finalY + 10;
        if (showOverallSummary) {
          doc.setFontSize(11);
          doc.setFont("helvetica", "bold");
          doc.text(
            `Overall Average: ${reportDataForPDF.overall.average == null ? "—" : `${reportDataForPDF.overall.average}%`}`,
            14,
            summaryY,
          );
          doc.text(`Grade: ${reportDataForPDF.overall.grade}`, 80, summaryY);
          doc.text(`Division: ${reportDataForPDF.overall.division}`, 140, summaryY);
        }

        if (reportDataForPDF.school.report_footer_text) {
          doc.setFontSize(8);
          doc.setFont("helvetica", "italic");
          doc.setTextColor(90, 90, 90);
          doc.text(reportDataForPDF.school.report_footer_text, 105, 287, {
            align: "center",
          });
        }

        doc.save(
          `Report_${reportDataForPDF.student.first_name}_${reportDataForPDF.student.last_name}_T${reportDataForPDF.term}.pdf`,
        );
      } catch (err) {
        logger.error("Error generating report:", err);
        toast.error(err instanceof Error ? err.message : "Failed to generate report PDF");
      }
    },
    [school, currentTerm, academicYear, toast, assessmentColumns, showOverallSummary],
  );

  return (
    <PageErrorBoundary>
      <div className="space-y-6 pb-24 md:pb-6">
        <PageHeader
          title="Individual Report Cards"
          subtitle={`Term ${currentTerm}, ${academicYear} Academic Cycle`}
          variant="premium"
          actions={
            <Button
              variant="primary"
              size="sm"
              onClick={handleBulkPrint}
              icon={<MaterialIcon icon="print" />}
              disabled={filteredStudents.length === 0}
            >
              Bulk Print ({filteredStudents.length})
            </Button>
          }
        />

        <div className="dashboard-soft-grid">
          <div className="dashboard-kpi-card">
            <div className="text-xs font-black uppercase tracking-[0.24em] text-[var(--t3)]">Students</div>
            <div className="text-3xl font-extrabold text-[var(--t1)] mt-2">{filteredStudents.length}</div>
            <div className="text-sm text-[var(--t3)] mt-2">Available for reporting</div>
          </div>
          <div className="dashboard-kpi-card">
            <div className="text-xs font-black uppercase tracking-[0.24em] text-[var(--t3)]">Classes</div>
            <div className="text-3xl font-extrabold text-[var(--t1)] mt-2">{classes.length}</div>
            <div className="text-sm text-[var(--t3)] mt-2">Selectable report groups</div>
          </div>
          <div className="dashboard-kpi-card">
            <div className="text-xs font-black uppercase tracking-[0.24em] text-[var(--t3)]">Current term</div>
            <div className="text-3xl font-extrabold text-[var(--t1)] mt-2">{currentTerm}</div>
            <div className="text-sm text-[var(--t3)] mt-2">{academicYear} academic cycle</div>
          </div>
          <div className="dashboard-kpi-card">
            <div className="text-xs font-black uppercase tracking-[0.24em] text-[var(--t3)]">Report status</div>
            <div className="text-3xl font-extrabold text-[var(--t1)] mt-2">{selectedStudentId ? "Ready" : "Idle"}</div>
            <div className="text-sm text-[var(--t3)] mt-2">Select a learner to preview</div>
          </div>
        </div>

        <Card className="dashboard-toolbar mb-6">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="flex-1">
              <input
                type="text"
                placeholder="Search students..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="input"
              />
            </div>
            <select
              aria-label="Class"
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="input sm:w-48"
            >
              <option value="">All Classes</option>
              {classes.length > 0 ? (
                classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))
              ) : (
                <option disabled>No classes</option>
              )}
            </select>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-semibold text-[var(--t1)]">Report columns</h2>
              <p className="text-sm text-[var(--t3)]">
                Turn individual assessment and result columns on or off. Choose any combination for this report.
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setAssessmentColumns(null)}
              disabled={!reportData}
            >
              Show all columns
            </Button>
          </div>
          {assessmentOptions.length > 0 ? (
            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-3" role="group" aria-label="Choose report columns">
              {assessmentOptions.map(({ key, label }) => (
                <label key={key} className="inline-flex cursor-pointer items-center gap-2 text-sm text-[var(--t2)]">
                  <input
                    type="checkbox"
                    checked={isAssessmentColumnVisible(key)}
                    onChange={(event) => {
                      setAssessmentColumns((current) => {
                        const selected = new Set(current ?? assessmentOptions.map((option) => option.key));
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
          ) : (
            <p className="mt-3 text-xs text-[var(--t3)]">
              Select a student to load the assessment columns used by their school.
            </p>
          )}
        </Card>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="p-6">
            <h2 className="text-lg font-semibold text-[var(--t1)] mb-4">Select Student</h2>
            {studentsLoading ? (
              <div className="space-y-3">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-[var(--surface-container)] rounded-full" />
                    <div className="flex-1">
                      <div className="w-32 h-4 bg-[var(--border)] rounded mb-2" />
                      <div className="w-20 h-3 bg-[var(--border)] rounded" />
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredStudents.length === 0 ? (
              <EmptyState
                icon="group"
                title="No students found"
                description="Try adjusting your search or filter criteria"
                owlyQuestion="How do I find a student's report card?"
              />
            ) : (
              <div className="space-y-2 max-h-[400px] overflow-y-auto">
                {filteredStudents.slice(0, studentListLimit).map((student) => (
                  <div
                    key={student.id}
                    className={`w-full flex items-center gap-3 p-3 rounded-xl transition-all ${
                      selectedStudentId === student.id
                        ? "bg-[var(--surface-container)] border border-[var(--primary)]"
                        : "hover:bg-[var(--surface-container)] border border-transparent"
                    }`}
                  >
                    <button
                      onClick={() => fetchStudentReport(student.id)}
                      className="flex items-center gap-3 flex-1 text-left"
                    >
                      <div className="w-10 h-10 bg-[var(--surface-container)] rounded-full flex items-center justify-center overflow-hidden">
                        {student.photo_url ? (
                          <Image
                            src={mediaUrl(student.photo_url)}
                            alt={`${student.first_name} ${student.last_name}`}
                            width={40}
                            height={40}
                            unoptimized
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <PersonInitials name={`${student.first_name} ${student.last_name}`} size={40} />
                        )}
                      </div>
                      <div className="flex-1">
                        <div className="font-medium text-[var(--t1)]">
                          {student.first_name} {student.last_name}
                        </div>
                        <div className="text-xs text-[var(--t3)]">
                          {student.student_number || student.classes?.name}
                        </div>
                      </div>
                    </button>
                    <button
                      onClick={() => handleGenerateReport(student.id)}
                      className="flex-shrink-0 p-2 text-[var(--primary)] hover:bg-[var(--primary)] hover:text-white rounded-lg transition-colors"
                      title="Generate Report"
                    >
                      <MaterialIcon icon="description" />
                    </button>
                  </div>
                ))}
                {filteredStudents.length > studentListLimit && (
                  <button
                    type="button"
                    onClick={() => setStudentListLimit((n) => n + 50)}
                    className="w-full py-2 text-sm font-medium text-[var(--primary)] hover:bg-[var(--surface-container)] rounded-xl"
                  >
                    Show {Math.min(50, filteredStudents.length - studentListLimit)} more of {filteredStudents.length}
                  </button>
                )}
              </div>
            )}
          </Card>

          <div>
            {loadingReport ? (
              <Card className="p-12 flex items-center justify-center">
                <TableSkeleton rows={3} />
              </Card>
            ) : reportData ? (
              <ReportCard report={reportData} assessmentColumns={assessmentColumns} />
            ) : (
              <Card className="p-12 flex flex-col items-center justify-center text-center">
                <EmptyState
                  icon="description"
                  title="Select a student"
                  description="Choose a student from the list to view their report card"
                />
              </Card>
            )}
          </div>
        </div>
      </div>
    </PageErrorBoundary>
  );
}
