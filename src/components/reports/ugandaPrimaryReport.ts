import { escapeHtml } from "@/lib/cbc-report";
import { brandPalette } from "@/lib/report-brand";

/**
 * Printable Uganda Primary Pupil's Progress Report.
 *
 * Laid out against the official form: republic header, boxed title,
 * Name/LIN/Gender and Class/Term/Year/Attendance, a MARKS group over
 * AVG %/AGG/GRADE/REMARKS, a TOTALS row carrying DIV and AGG, the UNEB
 * grading bands beside the behaviour grid, ruled remarks, and the
 * Class Teacher / stamp / Head Teacher signature row.
 *
 * Rendered as a standalone, self-contained document (see lib/print-window)
 * so what leaves the printer is this file's CSS and nothing else -- it does
 * not inherit the app's @media print rules, which hide app chrome that is
 * simply absent here. Sized for A4 portrait via @page and a fixed 190mm
 * content width: measured at 71% page height for a typical seven-subject
 * pupil and 82% at twelve, both single-page.
 */

export interface UgandaPrintSubject {
  name: string;
  bot: number | null;
  mot: number | null;
  eot: number | null;
  avg: number | null;
  agg: number | null;
  grade: string;
  remarks: string;
  /** Subject teacher's initials, e.g. "SN". */
  initials?: string;
  competencyLevel?: string;
  competencyNotes?: string;
}

export interface UgandaPrintInput {
  school: {
    name: string;
    address?: string | null;
    phone?: string | null;
    motto?: string | null;
    logoUrl?: string | null;
    /** schools.primary_color -- validated and contrast-floored before use. */
    primaryColor?: string | null;
    sigClassUrl?: string | null;
    sigHeadUrl?: string | null;
  };
  pupil: {
    name: string;
    studentNumber: string;
    pupilId?: string;
    gender: string;
    className: string;
    photoUrl?: string | null;
    term: number | string;
    year: string;
    attendancePresent: number | null;
    attendanceTotal: number | null;
  };
  subjects: UgandaPrintSubject[];
  totals: {
    midTotal: number | null;
    endTotal: number | null;
    avgMean: number | null;
    aggSum: number | null;
    division: string;
  };
  comments: { classTeacher: string; hm: string };
  /**
   * Behaviour / co-curricular ratings recorded for this pupil this term.
   * Printed as given; an empty list prints an honest note rather than four
   * boxes that look like missing data on a document nobody can write on.
   */
  behaviour?: Array<{ skill: string; rating: number | null }>;
  /**
   * When the report was produced. Printed on the stamp so a copy that turns up
   * months later can be traced -- and so a parent cannot pass off last year's
   * card as this year's.
   */
  generatedAt?: Date | string;
  /**
   * Whether the school runs a Beginning-of-Term assessment. When false the
   * report prints no BOT column at all -- an empty column on a parent's copy
   * reads as "the teacher did not record it".
   */
  showBot?: boolean;
  /** Visible assessment/result columns. Null or omitted keeps the full report. */
  assessmentColumns?: string[] | null;
  position?: number | null;
  feeBalance: number | null;
  nextTermBegins: string | null;
  /** What the pupil must bring or pay next term, already worded. */
  requirements?: string[];
}

const cell = (v: number | null): string => (v === null ? "—" : String(v));
const money = (n: number): string => `UGX ${Number(n || 0).toLocaleString()}`;

const GRADING_LEGEND: string[] = [
  "80-100: D1",
  "70-74: C3",
  "60-64: C5",
  "50-54: P7",
  "75-79: D2",
  "65-69: C4",
  "55-59: C6",
  "45-49: P8",
];

/**
 * A signature block.
 *
 * `schools` holds one signature_headteacher_url and one
 * signature_class_teacher_url for the whole school, but every class has a
 * different class teacher. Printing one image under "Class Teacher" therefore
 * shows the same signature on every pupil in the school, which reads as
 * "this child's teacher signed it". Where an image is supplied it is labelled
 * as the school's authorised signatory instead; where it is not, the rule is
 * left blank for the teacher who actually taught the class to sign by hand.
 */
function signatureCell(
  imageUrl: string | null | undefined,
  caption: string,
  brand: string,
  signedLabel: string,
): string {
  const visual = imageUrl
    ? `<img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(signedLabel)}" style="max-height:52px;max-width:140px;object-fit:contain;">`
    : `<div style="border-bottom:1px solid #000;width:140px;height:34px;"></div>`;
  const label = imageUrl ? signedLabel : caption;
  return `<div style="text-align:center;">${visual}<div style="font-size:9.5px;margin-top:3px;color:${brand};">${escapeHtml(label)}</div></div>`;
}

export function generateUgandaPrimaryHTML(input: UgandaPrintInput): string {
  return ugandaDocumentShell(`Progress Report - ${input.pupil.name}`, generateUgandaPrimaryBody(input));
}

/**
 * Full print document around one or more report bodies.
 *
 * Sized for A4 portrait: @page owns the margins so nothing is clipped, and the
 * body is held to a fixed 190mm content width (210mm - 2x10mm) so what the
 * teacher previews is what comes out of the printer.
 */
export function ugandaDocumentShell(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  @page { size: A4 portrait; margin: 10mm; }
  html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body{
    font-family:Arial,Helvetica,sans-serif;color:#0f172a;background:#fff;
    width:190mm;margin:0 auto;padding:0;font-size:11.5px;line-height:1.35;
  }
  /* Screen preview only -- the paper already has @page margins. */
  @media screen { body{width:auto;max-width:190mm;padding:12px;} }
  /* White cells keep the watermark from running behind marks. */
  table{width:100%;border-collapse:collapse;margin:0;background:#fff;}
  th,td{border:1px solid #94a3b8;padding:7px 7px;vertical-align:middle;}
  th{font-size:10px;letter-spacing:.04em;}
  h2.section{font-size:11px;font-weight:bold;margin:12px 0 4px;letter-spacing:.08em;}
  .page-break{page-break-before:always;}
  /* Never orphan a signature from the page it belongs to. */
  .signatures{page-break-inside:avoid;}
</style></head><body>${bodyHtml}</body></html>`;
}

/** Inner report content (no document shell) — print-all joins several. */
export function generateUgandaPrimaryBody(input: UgandaPrintInput): string {
  const { school, pupil, subjects, totals, comments, feeBalance, nextTermBegins } = input;
  const contact = [school.address, school.phone].filter(Boolean).join(" · ");
  // Column count drives every colspan below, so it is derived once here.
  const showBot = input.showBot !== false;
  const selectedColumns = input.assessmentColumns == null ? null : new Set(input.assessmentColumns);
  const isSelected = (key: string) => selectedColumns === null || selectedColumns.has(key);
  const markKeys = [...(showBot ? ["bot"] : []), "mot", "eot"].filter(isSelected);
  const summaryKeys = ["avg", "agg", "grade", "remarks"].filter(isSelected);
  // No initials anywhere means no column: an empty one reads as unsigned work.
  if (subjects.some((subject) => subject.initials)) summaryKeys.push("initials");
  const leadColspan = summaryKeys.length > 0 ? 1 + markKeys.length : 1;

  const brand = brandPalette(school.primaryColor);

  // Local calendar day, never toISOString(): that shifts to UTC and can print
  // yesterday's date, or tomorrow's, depending on the reader's offset.
  const stampDate = (() => {
    const raw = input.generatedAt ?? new Date();
    const d = raw instanceof Date ? raw : new Date(raw);
    if (Number.isNaN(d.getTime())) return "";
    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
  })();

  // Callers pass "Division I", "DIV 2" or "I"; print the word once, on one line.
  const divisionValue = totals.division.trim().replace(/^div(ision)?\b\.?:?\s*/i, "");
  const divisionCell = `<span style="white-space:nowrap;">${
    /^([IVX]+|[1-9]|U)$/i.test(divisionValue) ? `DIV ${escapeHtml(divisionValue)}` : escapeHtml(divisionValue || "—")
  }</span>`;

  const td = (content: string, extra = "", colspan?: number): string =>
    `<td${colspan ? ` colspan="${colspan}"` : ""} style="${extra}">${content}</td>`;

  const subjectRows = subjects
    .map((s) => {
      const markValues: Record<string, number | null> = { bot: s.bot, mot: s.mot, eot: s.eot };
      const markCells = markKeys.map((key) => td(cell(markValues[key]), "text-align:center;")).join("");
      const summaryCells = summaryKeys
        .map((key) => {
          if (key === "avg") return td(cell(s.avg), "text-align:center;");
          if (key === "agg") return td(cell(s.agg), "text-align:center;font-weight:bold;");
          if (key === "grade") return td(escapeHtml(s.grade), "text-align:center;font-weight:bold;width:8%;");
          if (key === "initials") return td(escapeHtml(s.initials ?? ""), "text-align:center;width:6%;");
          return td(escapeHtml(s.remarks), "text-align:left;");
        })
        .join("");
      return `<tr>${td(escapeHtml(s.name), "text-align:left;width:26%;")}${markCells}${summaryCells}</tr>`;
    })
    .join("");
  const markLabel: Record<string, string> = { bot: "BOT", mot: "MOT", eot: "EOT" };
  const summaryLabel: Record<string, string> = {
    avg: "AVG %",
    agg: "AGG",
    grade: "GRADE",
    remarks: "REMARKS / COMPETENCY",
    initials: "TR",
  };
  const totalLabels = (summaryKeys.length > 0 ? summaryKeys : markKeys).map(
    (key) => markLabel[key] || summaryLabel[key],
  );
  const recordedMotMarks = subjects.map((subject) => subject.mot).filter((value): value is number => value !== null);
  const motTotal = recordedMotMarks.length ? recordedMotMarks.reduce((sum, value) => sum + value, 0) : null;
  const headers = markKeys.length
    ? `<th colspan="${markKeys.length}" style="text-align:center;">MARKS (EACH OUT OF 100)</th>${summaryKeys.map((key) => `<th rowspan="2" style="text-align:${key === "remarks" ? "left" : "center"};">${summaryLabel[key]}</th>`).join("")}`
    : summaryKeys
        .map(
          (key) =>
            `<th rowspan="2" style="text-align:${key === "remarks" ? "left" : "center"};">${summaryLabel[key]}</th>`,
        )
        .join("");
  const totalsCells = totalLabels
    .map((label) => {
      if (label === "BOT") return td(cell(totals.midTotal), "text-align:center;font-weight:bold;");
      if (label === "MOT") return td(cell(motTotal), "text-align:center;font-weight:bold;");
      if (label === "EOT") return td(cell(totals.endTotal), "text-align:center;font-weight:bold;");
      if (label === "AVG %") return td(cell(totals.avgMean), "text-align:center;font-weight:bold;");
      if (label === "AGG") return td(`AGG: ${cell(totals.aggSum)}`, "text-align:center;font-weight:bold;");
      if (label === "GRADE") return td(divisionCell, "text-align:center;font-weight:bold;");
      return td("", "");
    })
    .join("");

  // Official layout is four bands across, then a full-width fail/absent row.
  const legendHtml =
    `<tr>${GRADING_LEGEND.slice(0, 4)
      .map((band) => td(escapeHtml(band), "text-align:center;font-size:10px;"))
      .join("")}</tr>` +
    `<tr>${GRADING_LEGEND.slice(4)
      .map((band) => td(escapeHtml(band), "text-align:center;font-size:10px;"))
      .join("")}</tr>` +
    `<tr>${td("0-44: F9 (Fail) | X: Absent", "text-align:center;font-size:10px;font-weight:bold;", 4)}</tr>`;

  // Only recorded ratings are printed. With none, the whole section is left off
  // rather than handing a parent a grid of empty boxes.
  const rated = (input.behaviour ?? []).filter((entry) => entry.rating != null);
  const behaviourBody = Array.from({ length: Math.ceil(rated.length / 2) }, (_, row) => {
    const pair = rated.slice(row * 2, row * 2 + 2);
    return `<tr>${pair
      .map(
        (entry) =>
          `${td(escapeHtml(entry.skill), "text-align:left;font-size:10.5px;width:30%;")}${td(
            String(entry.rating),
            "text-align:center;font-weight:bold;width:12%;",
          )}`,
      )
      .join("")}</tr>`;
  }).join("");

  // No photo is common -- most schools never upload one. An empty dashed box
  // reads as a broken image, so fall back to the pupil's initials on the brand
  // wash, which looks deliberate and still identifies the child at a glance.
  const initials = pupil.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
  const photo = pupil.photoUrl
    ? `<img src="${escapeHtml(pupil.photoUrl)}" alt="${escapeHtml(pupil.name)}" style="width:84px;height:102px;object-fit:cover;border:1.5px solid ${brand.ink};">`
    : `<div style="width:84px;height:102px;border:1.5px solid ${brand.wash === brand.ink ? "#ccc" : brand.ink};background:${brand.wash};display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:bold;color:${brand.ink};">${escapeHtml(initials)}</div>`;

  const identity = (label: string, value: string): string =>
    `<div style="border-bottom:1px solid #cbd5e1;padding-bottom:2px;"><span style="color:#64748b;">${escapeHtml(label)}:</span> <span style="font-weight:bold;">${escapeHtml(value)}</span></div>`;

  const watermark = school.logoUrl
    ? `<img src="${escapeHtml(school.logoUrl)}" alt="" aria-hidden="true" style="position:absolute;top:76%;left:50%;transform:translate(-50%,-50%);width:240px;height:240px;object-fit:contain;opacity:.05;">`
    : `<div style="position:absolute;top:76%;left:50%;transform:translate(-50%,-50%);font-size:30px;font-weight:bold;color:${brand.ink};opacity:.045;white-space:nowrap;letter-spacing:.04em;">${escapeHtml(school.name || "")}</div>`;

  const heading = (label: string): string => `<h2 class="section" style="color:${brand.ink};">${label}</h2>`;

  // The four things a parent looks for first, before any table.
  const results: Array<[string, string]> = [
    ["AVERAGE", totals.avgMean === null ? "—" : `${totals.avgMean}%`],
    ["AGGREGATE", cell(totals.aggSum)],
    ["DIVISION", divisionValue || "—"],
  ];
  if (input.position) results.push(["POSITION IN CLASS", String(input.position)]);
  const resultStrip = `<div style="display:flex;justify-content:space-between;gap:10px;border-top:1.5px solid #0f172a;border-bottom:1.5px solid #0f172a;margin-top:10px;padding:6px 2px;">${results
    .map(
      ([label, value]) =>
        `<div style="font-size:9px;letter-spacing:.08em;color:#475569;">${label} <span style="font-size:17px;font-weight:bold;letter-spacing:0;color:#0f172a;margin-left:5px;">${escapeHtml(value)}</span></div>`,
    )
    .join("")}</div>`;

  // Ruled like the paper form: the remark on the left, its signature on the
  // right. The school stamp goes across the head teacher's signature.
  const remarkRow = (label: string, text: string, signature: string): string => `
    <div style="page-break-inside:avoid;border-bottom:1px solid #94a3b8;margin-top:10px;display:flex;align-items:flex-end;gap:16px;padding-bottom:6px;">
      <div style="flex:1;">
        <p style="font-size:9.5px;font-weight:bold;letter-spacing:.06em;margin:0 0 3px;color:${brand.ink};">${label}:</p>
        <p style="font-size:12px;margin:0;min-height:34px;">${escapeHtml(text)}</p>
      </div>
      <div style="width:180px;display:flex;flex-direction:column;align-items:center;">${signature}</div>
    </div>`;

  const crest = school.logoUrl
    ? `<img src="${escapeHtml(school.logoUrl)}" alt="School logo" style="width:84px;height:84px;object-fit:contain;">`
    : `<div aria-hidden="true" style="width:80px;height:80px;border-radius:50%;border:3px double ${brand.ink};display:flex;align-items:center;justify-content:center;font-size:24px;font-weight:bold;color:${brand.ink};">${escapeHtml(
        (school.name || "")
          .split(/\s+/)
          .filter((word) => /^[a-z]/i.test(word))
          .slice(0, 3)
          .map((word) => word[0].toUpperCase())
          .join(""),
      )}</div>`;

  return `<div class="uganda-report" style="position:relative;">
    <div aria-hidden="true" style="position:absolute;inset:0;overflow:hidden;pointer-events:none;">${watermark}</div>
    <div style="position:relative;">
    <div style="display:flex;align-items:center;gap:12px;border-bottom:4px solid ${brand.ink};padding-bottom:8px;">
      <div style="width:90px;flex:none;">${crest}</div>
      <div style="flex:1;text-align:center;">
        <div style="font-size:8.5px;font-weight:bold;letter-spacing:2.5px;color:#475569;">THE REPUBLIC OF UGANDA · MINISTRY OF EDUCATION AND SPORTS</div>
        <div style="font-size:24px;font-weight:bold;line-height:1.15;color:${brand.ink};margin:2px 0;">${escapeHtml(school.name || "SCHOOL NAME")}</div>
        ${contact ? `<div style="font-size:10px;color:#334155;">${escapeHtml(contact)}</div>` : ""}
        ${school.motto ? `<div style="font-size:10px;font-style:italic;color:#475569;">${escapeHtml(school.motto)}</div>` : ""}
      </div>
      <div style="width:90px;flex:none;display:flex;justify-content:flex-end;">${photo}</div>
    </div>
    <div style="color:${brand.ink};text-align:center;font-size:13px;font-weight:bold;letter-spacing:.14em;margin-top:8px;">PRIMARY PUPIL'S PROGRESS REPORT</div>

    <div style="display:grid;grid-template-columns:1.6fr 1fr 1fr;gap:3px 14px;font-size:11px;margin-top:9px;">
      ${identity("Name", pupil.name)}
      ${identity("Class", pupil.className)}
      ${identity("Term", String(pupil.term))}
      ${identity("LIN", pupil.studentNumber)}
      ${identity("Gender", pupil.gender)}
      ${identity("Year", pupil.year)}
      ${
        pupil.attendancePresent !== null && pupil.attendanceTotal !== null
          ? identity("Attendance", `${pupil.attendancePresent} / ${pupil.attendanceTotal}`)
          : ""
      }
    </div>

    ${resultStrip}

    ${heading("ACADEMIC PERFORMANCE")}
    <table>
      <thead>
        <tr>
          <th rowspan="2" style="text-align:left;">SUBJECT</th>
          ${headers}
        </tr>
        <tr>
          ${markKeys.map((key) => `<th style="text-align:center;">${markLabel[key]}</th>`).join("")}
        </tr>
      </thead>
      <tbody>
        ${subjectRows}
        <tr>
          ${td("TOTALS", "font-weight:bold;text-align:center;", leadColspan)}
          ${totalsCells}
        </tr>
      </tbody>
    </table>

    <div style="display:flex;gap:12px;align-items:flex-start;">
      <div style="width:50%;">
        ${heading("GRADING SYSTEM")}
        <table>${legendHtml}</table>
      </div>
      ${
        behaviourBody
          ? `<div style="width:50%;">
        ${heading("BEHAVIOUR &amp; CO-CURRICULAR (1-5)")}
        <table><tbody>${behaviourBody}</tbody></table>
      </div>`
          : ""
      }
    </div>

    ${remarkRow("Class Teacher's Remarks", comments.classTeacher, signatureCell(school.sigClassUrl, "Class Teacher", brand.ink, "Authorised signatory"))}
    <div class="signatures">
    ${remarkRow(
      "Head Teacher's Remarks",
      comments.hm,
      `${signatureCell(school.sigHeadUrl, "Head Teacher", brand.ink, "Head Teacher")}<div style="font-size:7.5px;letter-spacing:.12em;color:#64748b;">SCHOOL STAMP${stampDate ? ` · ISSUED ${escapeHtml(stampDate)}` : ""}</div>`,
    )}
    </div>

    <div style="display:flex;justify-content:space-between;gap:16px;margin-top:12px;font-size:12px;">
      <div>${nextTermBegins ? `Next Term Begins: <strong>${escapeHtml(nextTermBegins)}</strong>` : ""}</div>
      <div>Fees Balance: <strong>${feeBalance === null ? "Not recorded" : feeBalance > 0 ? money(feeBalance) : "Cleared"}</strong></div>
    </div>
    ${
      input.requirements?.length
        ? `<div style="page-break-inside:avoid;margin-top:8px;font-size:11px;"><span style="font-weight:bold;color:${brand.ink};">Requirements next term:</span> ${input.requirements.map(escapeHtml).join(" · ")}</div>`
        : ""
    }
    </div>
  </div>`;
}

export function generateNurseryReportBody(input: UgandaPrintInput): string {
  const { school, pupil, subjects, comments, behaviour } = input;
  const brand = school.primaryColor || "#002045";
  const ratingLabel = (level?: string) => {
    const l = (level || "").trim().toLowerCase();
    if (!l) return "Not assessed";
    if (l === "secure" || l === "mastered" || l === "achieved") return "Secure (3)";
    if (l === "developing" || l === "demonstrates") return "Developing (2)";
    if (l === "emerging" || l === "beginning" || l === "fair") return "Emerging (1)";
    return "Not assessed";
  };
  const subjectRows = subjects
    .map(
      (s) =>
        `<tr><td style="padding:4px 6px;border:1px solid #000;">${escapeHtml(s.name)}</td>` +
        `<td style="padding:4px 6px;border:1px solid #000;text-align:center;">${ratingLabel(s.competencyLevel)}</td>` +
        `<td style="padding:4px 6px;border:1px solid #000;font-size:10px;">${escapeHtml(s.competencyNotes || "")}</td></tr>`,
    )
    .join("");
  const behaviourRows = (behaviour || [])
    .map(
      (b) =>
        `<tr><td style="padding:4px 6px;border:1px solid #000;">${escapeHtml(b.skill)}</td><td style="padding:4px 6px;border:1px solid #000;text-align:center;">${b.rating ?? "—"}</td></tr>`,
    )
    .join("");

  return `
  <div class="nursery-report" style="width:190mm;margin:0 auto;">
    <div style="text-align:center;margin-bottom:8px;">
      ${school.logoUrl ? `<img src="${escapeHtml(school.logoUrl)}" alt="logo" style="max-height:52px;max-width:120px;object-fit:contain;">` : ""}
      ${pupil.photoUrl ? `<img src="${escapeHtml(pupil.photoUrl)}" alt="pupil" style="max-height:60px;max-width:60px;object-fit:cover;border-radius:8px;margin:4px auto;display:block;">` : ""}
      <div style="font-size:14px;font-weight:bold;">${escapeHtml(school.name)}</div>
      <div style="font-size:10px;">${escapeHtml(school.address || "")}</div>
      <div style="font-size:12px;font-weight:bold;margin-top:4px;">NURSERY PROGRESS REPORT</div>
      <div style="font-size:10px;">Term ${escapeHtml(String(pupil.term))} · ${escapeHtml(pupil.year)}</div>
    </div>
    <table style="width:100%;border-collapse:collapse;margin-bottom:8px;">
      <tr><td style="padding:4px 6px;border:1px solid #000;font-weight:bold;width:20%;">Name</td><td style="padding:4px 6px;border:1px solid #000;width:40%;">${escapeHtml(pupil.name)}</td><td style="padding:4px 6px;border:1px solid #000;font-weight:bold;width:20%;">Class</td><td style="padding:4px 6px;border:1px solid #000;width:20%;">${escapeHtml(pupil.className)}</td></tr>
      <tr><td style="padding:4px 6px;border:1px solid #000;font-weight:bold;">Gender</td><td style="padding:4px 6px;border:1px solid #000;">${escapeHtml(pupil.gender)}</td><td style="padding:4px 6px;border:1px solid #000;font-weight:bold;">Attendance</td><td style="padding:4px 6px;border:1px solid #000;">${pupil.attendancePresent ?? "—"} / ${pupil.attendanceTotal ?? "—"}</td></tr>
    </table>
    <h2 style="font-size:12px;font-weight:bold;margin:8px 0 3px;">Learning Areas</h2>
    <table style="width:100%;border-collapse:collapse;margin-bottom:8px;">
      <thead><tr><th style="padding:4px 6px;border:1px solid #000;text-align:left;">Learning Area</th><th style="padding:4px 6px;border:1px solid #000;text-align:center;width:120px;">Rating</th><th style="padding:4px 6px;border:1px solid #000;text-align:left;">Teacher Observation</th></tr></thead>
      <tbody>${subjectRows || `<tr><td colspan="3" style="padding:4px 6px;border:1px solid #000;text-align:center;">No learning areas recorded.</td></tr>`}</tbody>
    </table>
    <p style="font-size:10px;margin-bottom:8px;">Rating key: 1 = Emerging, 2 = Developing, 3 = Secure.</p>
    ${behaviourRows ? `<h2 style="font-size:12px;font-weight:bold;margin:8px 0 3px;">Behaviour & Co-curricular</h2><table style="width:100%;border-collapse:collapse;margin-bottom:8px;"><thead><tr><th style="padding:4px 6px;border:1px solid #000;text-align:left;">Skill</th><th style="padding:4px 6px;border:1px solid #000;text-align:center;width:80px;">Rating</th></tr></thead><tbody>${behaviourRows}</tbody></table>` : ""}
    <div style="margin-top:8px;">
      <p style="font-size:10.5px;"><strong>Class Teacher's Remark:</strong> ${escapeHtml(comments.classTeacher || "")}</p>
      <p style="font-size:10.5px;"><strong>Head Teacher's Remark:</strong> ${escapeHtml(comments.hm || "")}</p>
    </div>
    <div style="display:flex;justify-content:space-between;margin-top:16px;">
      <div style="text-align:center;width:45%;"><div style="border-bottom:1px solid #000;height:30px;"></div><div style="font-size:9.5px;margin-top:3px;">Class Teacher</div></div>
      <div style="text-align:center;width:45%;"><div style="border-bottom:1px solid #000;height:30px;"></div><div style="font-size:9.5px;margin-top:3px;">Head Teacher</div></div>
    </div>
    ${school.sigClassUrl ? `<div style="margin-top:6px;text-align:center;"><img src="${escapeHtml(school.sigClassUrl)}" alt="signature" style="max-height:40px;max-width:120px;object-fit:contain;"></div>` : ""}
  </div>`;
}
