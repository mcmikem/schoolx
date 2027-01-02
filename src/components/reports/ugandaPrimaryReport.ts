import { escapeHtml } from "@/lib/cbc-report";
import { qrInlineHtml, watermarkHtml, brandPalette } from "@/lib/report-brand";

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
  /** Marks by assessment, used when the school prints its own report layout. */
  marks?: Partial<Record<string, number | null>>;
  competencyLevel?: string;
  competencyNotes?: string;
}

export interface UgandaPrintInput {
  /** A school-defined report: these assessments, in this order, with these extras. */
  template?: { marks: string[]; extras: string[] };
  /** Ready-made <svg> QR code, or empty for none. */
  qrSvg?: string;
  school: {
    name: string;
    address?: string | null;
    phone?: string | null;
    motto?: string | null;
    email?: string | null;
    logoUrl?: string | null;
    /** A scanned school stamp, printed across the head teacher's signature. */
    stampUrl?: string | null;
    classTeacherName?: string | null;
    headTeacherName?: string | null;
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
  classSize?: number | null;
  termEnds?: string | null;
  feeBalance: number | null;
  nextTermBegins: string | null;
  /** Heading under the school name. Defaults to the primary form's. */
  title?: string;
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

/** School colour bands, crest, contacts and the pupil's photo, shared by every card. */
function letterhead(input: UgandaPrintInput, ink: string, wash: string): string {
  const { school, pupil } = input;
  const contact = [school.address, school.phone, school.email].filter(Boolean).join("  |  ");
  const initialsOf = (name: string, words: number) =>
    name
      .split(/\s+/)
      .filter((word) => /^[a-z]/i.test(word))
      .slice(0, words)
      .map((word) => word[0].toUpperCase())
      .join("");
  const crest = school.logoUrl
    ? `<img src="${escapeHtml(school.logoUrl)}" alt="School logo" style="width:88px;height:94px;object-fit:contain;">`
    : `<div aria-hidden="true" style="width:82px;height:82px;border-radius:50%;border:4px double ${ink};display:flex;align-items:center;justify-content:center;font-size:24px;font-weight:bold;color:${ink};">${escapeHtml(initialsOf(school.name || "", 3))}</div>`;
  // No photo is common. Initials look deliberate where an empty box looks broken.
  const photo = pupil.photoUrl
    ? `<img src="${escapeHtml(pupil.photoUrl)}" alt="${escapeHtml(pupil.name)}" style="width:86px;height:108px;object-fit:cover;border:3px solid ${ink};">`
    : `<div style="width:86px;height:108px;border:3px solid ${ink};background:${wash};display:flex;align-items:center;justify-content:center;font-size:28px;font-weight:bold;color:${ink};">${escapeHtml(initialsOf(pupil.name, 2))}</div>`;

  return `<div style="height:9px;background:${ink};"></div>
    <div style="display:flex;align-items:center;gap:14px;padding:10px 0 9px;border-bottom:2px solid ${ink};">
      <div style="width:94px;flex:none;">${crest}</div>
      <div style="flex:1;text-align:center;">
        <div style="font-size:8.5px;font-weight:bold;letter-spacing:2.4px;color:#64748b;">THE REPUBLIC OF UGANDA · MINISTRY OF EDUCATION AND SPORTS</div>
        <div style="font-family:Georgia,'Times New Roman',serif;font-size:29px;font-weight:bold;line-height:1.12;color:${ink};margin:4px 0 3px;text-transform:uppercase;">${escapeHtml(school.name || "SCHOOL NAME")}</div>
        ${contact ? `<div style="font-size:10px;color:#334155;">${escapeHtml(contact)}</div>` : ""}
        ${school.motto ? `<div style="font-family:Georgia,serif;font-size:11.5px;font-style:italic;color:${ink};margin-top:3px;">“${escapeHtml(school.motto)}”</div>` : ""}
      </div>
      <div style="width:94px;flex:none;display:flex;justify-content:flex-end;">${photo}</div>
    </div>`;
}

/** A solid band in the school colour. */
function banner(text: string, ink: string): string {
  return `<div style="background:${ink};color:#fff;text-align:center;font-size:13px;font-weight:bold;letter-spacing:.18em;padding:6px 4px;margin-top:8px;">${text}</div>`;
}

/**
 * A remark beside its signature. The stamp, when the school has scanned one,
 * lies across the signature as it does on a card stamped by hand.
 */
function remarkBlock(
  label: string,
  text: string,
  signer: string,
  signatureUrl: string | null | undefined,
  caption: string,
  ink: string,
  stampUrl?: string | null,
): string {
  const signature = signatureUrl
    ? `<img src="${escapeHtml(signatureUrl)}" alt="${escapeHtml(caption)}" style="max-height:46px;max-width:150px;object-fit:contain;">`
    : "";
  const stamp = stampUrl
    ? `<img src="${escapeHtml(stampUrl)}" alt="School stamp" style="position:absolute;right:-6px;bottom:-14px;width:104px;height:104px;object-fit:contain;mix-blend-mode:multiply;">`
    : "";
  return `<div style="page-break-inside:avoid;display:flex;gap:14px;align-items:stretch;margin-top:9px;border-bottom:1px solid #cbd5e1;padding-bottom:6px;">
    <div style="flex:1;border-left:4px solid ${ink};padding-left:9px;">
      <p style="font-size:10px;font-weight:bold;letter-spacing:.07em;margin:0 0 4px;color:${ink};">${label}:</p>
      <p style="font-family:Georgia,serif;font-size:12.5px;font-style:italic;margin:0;min-height:32px;">${escapeHtml(text)}</p>
    </div>
    <div style="width:185px;position:relative;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;min-height:62px;">
      ${signature}
      <div style="width:160px;border-top:1px solid #334155;font-size:9.5px;text-align:center;padding-top:2px;color:${ink};">${escapeHtml(signer ? `${signer} · ${caption}` : caption)}</div>
      ${stamp}
    </div>
  </div>`;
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
  table.marks th,table.marks td{padding:6px 6px;}
  table.marks thead th{background:var(--band);color:#fff;border-color:#fff;}
  /* Long subject lists still fit one page. */
  .dense th,.dense td{padding:3px 6px;}
  .dense table.marks th,.dense table.marks td{padding:3px 6px;}
  .dense h2.section{margin-top:8px;}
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
  const template = input.template;
  const shows = (extra: string) => !template || template.extras.includes(extra);
  const markKeys = template ? template.marks : [...(showBot ? ["bot"] : []), "mot", "eot"].filter(isSelected);
  const extraFor: Record<string, string> = { avg: "average", agg: "aggregate", grade: "grade", remarks: "remarks" };
  const summaryKeys = ["avg", "agg", "grade", "remarks"].filter((key) => isSelected(key) && shows(extraFor[key]));
  // No initials anywhere means no column: an empty one reads as unsigned work.
  if (shows("initials") && subjects.some((subject) => subject.initials)) summaryKeys.push("initials");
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
  const divisionValue = totals.division
    .trim()
    .replace(/^not applicable$/i, "")
    .replace(/^div(ision)?\b\.?:?\s*/i, "");
  const divisionCell = `<span style="white-space:nowrap;">${
    /^([IVX]+|[1-9]|U)$/i.test(divisionValue) ? `DIV ${escapeHtml(divisionValue)}` : escapeHtml(divisionValue || "—")
  }</span>`;

  const td = (content: string, extra = "", colspan?: number): string =>
    `<td${colspan ? ` colspan="${colspan}"` : ""} style="${extra}">${content}</td>`;

  const subjectRows = subjects
    .map((s, index) => {
      const markValues: Partial<Record<string, number | null>> = template
        ? (s.marks ?? {})
        : { bot: s.bot, mot: s.mot, eot: s.eot };
      const markCells = markKeys.map((key) => td(cell(markValues[key] ?? null), "text-align:center;")).join("");
      const summaryCells = summaryKeys
        .map((key) => {
          if (key === "avg") return td(cell(s.avg), "text-align:center;");
          if (key === "agg") return td(cell(s.agg), "text-align:center;font-weight:bold;");
          if (key === "grade") return td(escapeHtml(s.grade), "text-align:center;font-weight:bold;width:8%;");
          if (key === "initials") return td(escapeHtml(s.initials ?? ""), "text-align:center;width:6%;");
          return td(escapeHtml(s.remarks), "text-align:left;");
        })
        .join("");
      const stripe = index % 2 ? ` style="background:${brand.wash};"` : "";
      return `<tr${stripe}>${td(escapeHtml(s.name), "text-align:left;width:24%;font-weight:bold;")}${markCells}${summaryCells}</tr>`;
    })
    .join("");
  const markLabel: Record<string, string> = {
    bot: "BOT",
    mot: "MOT",
    eot: "EOT",
    mid_term: "MOT",
    holiday_package: "HPG",
    ca: "CA",
  };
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
      if (template) {
        const key = markKeys.find((mark) => markLabel[mark] === label);
        if (key) {
          const values = subjects.map((s) => s.marks?.[key]).filter((value): value is number => value != null);
          const total = values.length ? values.reduce((sum, value) => sum + value, 0) : null;
          return td(cell(total), "text-align:center;font-weight:bold;");
        }
      }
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

  const identity = (label: string, value: string): string =>
    `<div style="border-bottom:1px solid #cbd5e1;padding:2px 0 3px;"><span style="color:#64748b;">${escapeHtml(label)}:</span> <span style="font-weight:bold;">${escapeHtml(value)}</span></div>`;

  const watermark = school.logoUrl
    ? `<img src="${escapeHtml(school.logoUrl)}" alt="" aria-hidden="true" style="position:absolute;top:66%;left:50%;transform:translate(-50%,-50%);width:330px;height:330px;object-fit:contain;opacity:.05;">`
    : "";

  const heading = (label: string): string =>
    `<h2 class="section" style="color:${brand.ink};border-bottom:2px solid ${brand.ink};padding-bottom:2px;">${label}</h2>`;

  // The four things a parent looks for first, before any table.
  const results: Array<[string, string]> = [];
  if (shows("average")) results.push(["AVERAGE", totals.avgMean === null ? "—" : `${totals.avgMean}%`]);
  if (shows("aggregate")) {
    results.push(["AGGREGATE", cell(totals.aggSum)], ["DIVISION", divisionValue || "—"]);
  }
  if (input.position) {
    results.push([
      "POSITION IN CLASS",
      input.classSize ? `${input.position} of ${input.classSize}` : String(input.position),
    ]);
  }
  const resultStrip = `<div style="display:flex;margin-top:9px;border:2px solid ${brand.ink};">${results
    .map(
      ([label, value], index) =>
        `<div style="flex:1;text-align:center;padding:5px 2px;background:${brand.wash};${index ? `border-left:1px solid ${brand.ink};` : ""}"><div style="font-size:8.5px;letter-spacing:.12em;color:#475569;">${label}</div><div style="font-family:Georgia,serif;font-size:21px;font-weight:bold;color:${brand.ink};">${escapeHtml(value)}</div></div>`,
    )
    .join("")}</div>`;

  // A bar per subject: a parent sees the strong and weak ones without reading.
  const measured = subjects.filter((subject) => subject.avg !== null);
  // Only when there is room: a long subject list needs the page for its marks.
  const chart =
    measured.length && subjects.length <= 5
      ? `${heading("PERFORMANCE AT A GLANCE")}
      <div style="page-break-inside:avoid;">${measured
        .map(
          (subject) =>
            `<div style="display:flex;align-items:center;gap:8px;margin-top:4px;font-size:10px;"><div style="width:130px;">${escapeHtml(subject.name)}</div><div style="flex:1;height:10px;background:${brand.wash};"><div style="height:10px;width:${Math.max(0, Math.min(100, Number(subject.avg)))}%;background:${brand.ink};"></div></div><div style="width:34px;text-align:right;font-weight:bold;">${cell(subject.avg)}%</div></div>`,
        )
        .join("")}</div>`
      : "";

  const footer = [
    input.termEnds ? `Term Ends: <strong>${escapeHtml(input.termEnds)}</strong>` : "",
    nextTermBegins ? `Next Term Begins: <strong>${escapeHtml(nextTermBegins)}</strong>` : "",
    `Fees Balance: <strong>${feeBalance === null ? "Not recorded" : feeBalance > 0 ? money(feeBalance) : "Cleared"}</strong>`,
  ].filter(Boolean);

  return `<div class="uganda-report${subjects.length > 7 ? " dense" : ""}" style="position:relative;">
    <div aria-hidden="true" style="position:absolute;inset:0;overflow:hidden;pointer-events:none;">${watermark}</div>
    <div style="position:relative;">
    ${letterhead(input, brand.ink, brand.wash)}
    ${banner(input.title ? escapeHtml(input.title) : "PRIMARY PUPIL'S PROGRESS REPORT", brand.ink)}

    <div style="display:grid;grid-template-columns:1.6fr 1fr 1fr;gap:2px 14px;font-size:11px;margin-top:8px;">
      ${identity("Name", pupil.name)}
      ${identity("Class", pupil.className)}
      ${identity("Term", String(pupil.term))}
      ${identity("LIN", pupil.studentNumber)}
      ${identity("Gender", pupil.gender)}
      ${identity("Year", pupil.year)}
      ${
        pupil.attendancePresent !== null && pupil.attendanceTotal !== null
          ? identity("Attendance", `${pupil.attendancePresent} / ${pupil.attendanceTotal} days`)
          : ""
      }
    </div>

    ${resultStrip}

    ${heading("ACADEMIC PERFORMANCE")}
    <table class="marks">
      <thead style="--band:${brand.ink};">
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
        <tr style="border-top:2px solid ${brand.ink};">
          ${td("TOTALS", "font-weight:bold;text-align:center;", leadColspan)}
          ${totalsCells}
        </tr>
      </tbody>
    </table>

    ${chart}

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

    ${remarkBlock("Class Teacher's Remarks", comments.classTeacher, school.classTeacherName ?? "", school.sigClassUrl, school.sigClassUrl && !school.classTeacherName ? "Authorised signatory" : "Class Teacher", brand.ink)}
    <div class="signatures">
    ${remarkBlock("Head Teacher's Remarks", comments.hm, school.headTeacherName ?? "", school.sigHeadUrl, "Head Teacher", brand.ink, school.stampUrl)}
    </div>

    <div style="display:flex;justify-content:space-between;gap:12px;margin-top:11px;font-size:11.5px;background:${brand.wash};padding:6px 9px;">
      ${footer.map((entry) => `<div>${entry}</div>`).join("")}
    </div>
    ${
      input.requirements?.length
        ? `<div style="page-break-inside:avoid;margin-top:6px;font-size:11px;"><span style="font-weight:bold;color:${brand.ink};">Requirements next term:</span> ${input.requirements.map(escapeHtml).join(" · ")}</div>`
        : ""
    }
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:5px;padding-top:3px;border-top:4px solid ${brand.ink};font-size:8px;letter-spacing:.1em;color:#64748b;">
      <span>NOT VALID WITHOUT THE SCHOOL STAMP</span>
      <span>${stampDate ? `ISSUED ${escapeHtml(stampDate)}` : ""}</span>
      ${qrInlineHtml(input.qrSvg)}
    </div>
    </div>
  </div>`;
}

export function generateNurseryReportBody(input: UgandaPrintInput): string {
  const { school, pupil, subjects, comments, behaviour } = input;
  const brand = brandPalette(school.primaryColor);
  const level = (value?: string): [number, string] => {
    const l = (value || "").trim().toLowerCase();
    if (l === "secure" || l === "mastered" || l === "achieved") return [3, "Secure (3)"];
    if (l === "developing" || l === "demonstrates") return [2, "Developing (2)"];
    if (l === "emerging" || l === "beginning" || l === "fair") return [1, "Emerging (1)"];
    return [0, "Not assessed"];
  };
  // Three marks a parent can read at a glance, with the word beside them.
  const marks = (filled: number) =>
    [1, 2, 3]
      .map(
        (step) =>
          `<span style="display:inline-block;width:13px;height:13px;border-radius:50%;border:2px solid ${brand.ink};margin-right:3px;vertical-align:-2px;background:${step <= filled ? brand.ink : "#fff"};"></span>`,
      )
      .join("");
  const cellStyle = "padding:9px 8px;border-bottom:1px solid #cbd5e1;border-left:0;border-right:0;border-top:0;";
  const subjectRows = subjects
    .map((s, index) => {
      const [filled, label] = level(s.competencyLevel);
      return (
        `<tr style="background:${index % 2 ? brand.wash : "#fff"};"><td style="${cellStyle}font-weight:bold;font-size:12px;width:26%;">${escapeHtml(s.name)}</td>` +
        `<td style="${cellStyle}width:24%;white-space:nowrap;">${marks(filled)} <span style="font-size:10px;margin-left:3px;">${label}</span></td>` +
        `<td style="${cellStyle}font-family:Georgia,serif;font-style:italic;font-size:11.5px;">${escapeHtml(s.competencyNotes || "")}</td></tr>`
      );
    })
    .join("");
  const rated = (behaviour || []).filter((b) => b.rating != null);
  const heading = (label: string) =>
    `<h2 class="section" style="color:${brand.ink};border-bottom:2px solid ${brand.ink};padding-bottom:2px;">${label}</h2>`;
  const facts: Array<[string, string]> = [
    ["Name", pupil.name],
    ["Class", pupil.className],
    ["Gender", pupil.gender],
    ["Term", `${pupil.term}, ${pupil.year}`],
  ];
  if (pupil.studentNumber) facts.push(["Admission no.", pupil.studentNumber]);
  if (pupil.attendancePresent !== null && pupil.attendanceTotal !== null) {
    facts.push(["Attendance", `${pupil.attendancePresent} / ${pupil.attendanceTotal} days`]);
  }
  const footer = [
    input.termEnds ? `Term Ends: <strong>${escapeHtml(input.termEnds)}</strong>` : "",
    input.nextTermBegins ? `Next Term Begins: <strong>${escapeHtml(input.nextTermBegins)}</strong>` : "",
    input.feeBalance === null
      ? ""
      : `Fees Balance: <strong>${input.feeBalance > 0 ? money(input.feeBalance) : "Cleared"}</strong>`,
  ].filter(Boolean);

  return `
  <div class="nursery-report" style="position:relative;">
    ${watermarkHtml(school.logoUrl)}
    ${letterhead(input, brand.ink, brand.wash)}
    ${banner(input.title ? escapeHtml(input.title) : "NURSERY PROGRESS REPORT", brand.ink)}
    <div style="display:grid;grid-template-columns:1.6fr 1fr 1fr;gap:2px 14px;font-size:11.5px;margin-top:9px;">
      ${facts.map(([label, value]) => `<div style="border-bottom:1px solid #cbd5e1;padding:3px 0;"><span style="color:#64748b;">${label}:</span> <strong>${escapeHtml(value)}</strong></div>`).join("")}
    </div>
    ${heading("LEARNING AREAS")}
    <table><tbody>${subjectRows || `<tr><td style="text-align:center;">No learning areas recorded.</td></tr>`}</tbody></table>
    <p style="font-size:10px;margin:4px 0 0;color:#475569;">Rating key: 1 = Emerging, 2 = Developing, 3 = Secure.</p>
    ${
      rated.length
        ? `${heading("BEHAVIOUR &amp; CO-CURRICULAR (1-5)")}<div style="display:grid;grid-template-columns:1fr 1fr;gap:0 18px;font-size:11.5px;">${rated
            .map(
              (b) =>
                `<div style="display:flex;justify-content:space-between;border-bottom:1px solid #cbd5e1;padding:4px 0;"><span>${escapeHtml(b.skill)}</span><strong>${b.rating}</strong></div>`,
            )
            .join("")}</div>`
        : ""
    }
    ${remarkBlock("Class Teacher's Remarks", comments.classTeacher, school.classTeacherName ?? "", school.sigClassUrl, "Class Teacher", brand.ink)}
    ${remarkBlock("Head Teacher's Remarks", comments.hm, school.headTeacherName ?? "", school.sigHeadUrl, "Head Teacher", brand.ink, school.stampUrl)}
    ${footer.length ? `<div style="display:flex;justify-content:space-between;gap:12px;margin-top:11px;font-size:11.5px;background:${brand.wash};padding:6px 9px;">${footer.map((entry) => `<div>${entry}</div>`).join("")}</div>` : ""}
    ${input.requirements?.length ? `<div style="margin-top:6px;font-size:11px;"><strong style="color:${brand.ink};">Requirements next term:</strong> ${input.requirements.map(escapeHtml).join(" · ")}</div>` : ""}
    <div style="margin-top:8px;border-top:4px solid ${brand.ink};padding-top:4px;font-size:8px;letter-spacing:.1em;color:#64748b;display:flex;justify-content:space-between;align-items:center;"><span>NOT VALID WITHOUT THE SCHOOL STAMP</span>${qrInlineHtml(input.qrSvg)}</div>
  </div>`;
}
