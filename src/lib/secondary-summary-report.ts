import { brandPalette } from "@/lib/report-brand";

// Lower-secondary (S1–S4) end-of-term summary report, one A4 page per learner.
// Activity scores (0–3) make up 20% of each subject and the exam 80%.

export interface SummarySubjectInput {
  name: string;
  a1: number | null;
  a2: number | null;
  /** Exam mark as a percentage, before the 80% weighting. */
  examPercent: number | null;
  /** Project work as a percentage. Reported beside the 20/80 total, not inside it. */
  project?: number | null;
  comment?: string;
  teacher?: string;
}

export interface SummaryReportInput {
  school: {
    name: string;
    phone: string;
    email: string;
    logoUrl: string;
    address?: string;
    motto?: string;
    /** Hex colour for the bands; anything unusable falls back to navy. */
    color?: string;
    /** A scanned school stamp, printed across the head teacher's signature. */
    stampUrl?: string;
  };
  term: number;
  year: string;
  student: { name: string; admissionNo: string; className: string; photoUrl: string; status: string; result: string };
  subjects: SummarySubjectInput[];
  classTeacher: { name: string; comment: string; signatureUrl: string };
  headTeacher: { name: string; comment: string; signatureUrl: string };
  termEnds: string | null;
  nextTermBegins: string | null;
  /** Ready-made <svg> markup, or empty for no code. */
  qrSvg: string;
}

const BANDS = [
  { min: 81, grade: "A", descriptor: "Exceptional" },
  { min: 61, grade: "B", descriptor: "Outstanding" },
  { min: 41, grade: "C", descriptor: "Satisfactory" },
  { min: 21, grade: "D", descriptor: "Basic" },
  { min: 0, grade: "E", descriptor: "Elementary" },
];

export function summaryBand(score: number) {
  return BANDS.find((band) => score >= band.min) ?? BANDS[BANDS.length - 1];
}

/** S1–S4, also written "Senior 1". A-level (S5, S6) uses a different report. */
export function isLowerSecondaryClass(className: string | null | undefined): boolean {
  return /^\s*(?:s|senior)\s*\.?\s*[1-4](?!\d)/i.test(className || "");
}

export function scoreSubject(subject: SummarySubjectInput) {
  const activities = [subject.a1, subject.a2].filter((v): v is number => v !== null);
  const formative = activities.length
    ? Math.round((activities.reduce((sum, v) => sum + v, 0) / activities.length / 3) * 20)
    : null;
  const exam = subject.examPercent === null ? null : Math.round(subject.examPercent * 0.8);
  // No exam yet means the subject is unfinished, not failed: a total built from
  // the activity score alone (out of 20) would print as an E and drag the
  // average down.
  const total = exam === null ? null : (formative ?? 0) + exam;
  return { formative, exam, total };
}

/** Mean subject total as printed: untaken and not-yet-marked subjects are left out. */
export function summaryAverage(subjects: SummarySubjectInput[]): number | null {
  const totals = subjects.map((subject) => scoreSubject(subject).total).filter((t): t is number => t !== null);
  return totals.length ? Math.round(totals.reduce((sum, t) => sum + t, 0) / totals.length) : null;
}

const esc = (value: unknown) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const shown = (value: number | null) => (value === null ? "-" : String(Math.round(value * 10) / 10));

const SILHOUETTE = `<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="#d9d9d9"/><circle cx="50" cy="38" r="20" fill="#9b9b9b"/><path d="M8 100c3-25 20-36 42-36s39 11 42 36z" fill="#9b9b9b"/></svg>`;

export function buildSecondarySummaryMarkup(input: SummaryReportInput): string {
  const { school, student } = input;
  // A subject with no marks at all is one the learner does not take. One with
  // activity marks but no exam is still listed, shown as pending.
  const rows = input.subjects
    .map((subject) => ({ subject, ...scoreSubject(subject) }))
    .filter((row) => row.total !== null || row.formative !== null);
  const average = summaryAverage(input.subjects);
  // UCE needs a project score, so show it whenever one has been recorded.
  const anyProject = rows.some((row) => row.subject.project != null);
  const projectCell = (value: number | null | undefined) =>
    anyProject ? `<td class="n">${shown(value ?? null)}</td>` : "";

  const body = rows
    .map(({ subject, formative, exam, total }) => {
      if (total === null) {
        return `<tr><td>${esc(subject.name)}</td><td class="n">${shown(subject.a1)}</td><td class="n${subject.a2 === null ? " blank" : ""}">${subject.a2 === null ? "" : shown(subject.a2)}</td><td class="n">${shown(formative)}</td><td class="n">-</td><td class="n">-</td><td class="n">-</td>${projectCell(subject.project)}<td>Exam mark pending</td><td>${esc(subject.teacher || "")}</td></tr>`;
      }
      const band = summaryBand(total);
      return `<tr><td>${esc(subject.name)}</td><td class="n">${shown(subject.a1)}</td><td class="n${subject.a2 === null ? " blank" : ""}">${subject.a2 === null ? "" : shown(subject.a2)}</td><td class="n">${shown(formative)}</td><td class="n">${shown(exam)}</td><td class="n">${total}</td><td class="n">${band.grade}</td>${projectCell(subject.project)}<td>${esc(subject.comment || `${band.descriptor} Performance`)}</td><td>${esc(subject.teacher || "")}</td></tr>`;
    })
    .join("");

  const remarks = (title: string, person: SummaryReportInput["classTeacher"], stampUrl?: string) =>
    `<div class="remark"><h3>${title}: ${esc(person.name)}</h3><p>${esc(person.comment)}</p><div class="sign">Signature: ${person.signatureUrl ? `<img src="${esc(person.signatureUrl)}" alt="Signature">` : `<span></span>`}${stampUrl ? `<img class="stamp" src="${esc(stampUrl)}" alt="School stamp">` : ""}</div></div>`;
  const brand = brandPalette(school.color);

  return `<article class="summary-report${rows.length > 8 ? " dense" : ""}" style="--ink:${brand.ink};--wash:${brand.wash};">
  <div class="rail"></div>
  <header>
    <div class="logo">${school.logoUrl ? `<img src="${esc(school.logoUrl)}" alt="">` : ""}</div>
    <div class="school"><h1>${esc(school.name)}</h1><div>${[school.address, school.phone ? `Phone: ${school.phone}` : "", school.email].filter(Boolean).map(esc).join("  |  ")}</div>${school.motto ? `<div class="motto">“${esc(school.motto)}”</div>` : ""}</div>
  </header>
  <h2>TERM ${input.term} SUMMARY REPORT ${esc(input.year)}</h2>
  <section class="learner">
    <div class="photo">${student.photoUrl ? `<img src="${esc(student.photoUrl)}" alt="">` : SILHOUETTE}</div>
    <div>
      <strong class="name">${esc(student.name)}</strong>
      <div><b>ADMNO:</b> ${esc(student.admissionNo || "—")}</div>
      <div><b>SENIOR:</b> ${esc(student.className.replace(/^\s*(?:s|senior)\s*\.?\s*/i, ""))}</div>
      ${student.status ? `<div class="gap"><b>STATUS:</b> ${esc(student.status)}</div>` : ""}
      ${student.result ? `<div><b>RESULT:</b> ${esc(student.result)}</div>` : ""}
    </div>
  </section>
  <div class="marks">
    ${school.logoUrl ? `<img class="watermark" src="${esc(school.logoUrl)}" alt="">` : ""}
    <table>
      <thead><tr><th class="subject">SUBJECT</th><th>A1</th><th>A2</th><th>FRMTV<br>SCORE<br>(20%)</th><th>EXAM<br>SCORE<br>(80%)</th><th>TOTAL<br>SCORE<br>(100%)</th><th>GRADE</th>${anyProject ? "<th>PROJECT<br>(%)</th>" : ""}<th class="comment">TEACHER COMMENT</th><th class="teacher">TEACHER</th></tr></thead>
      <tbody>${body}</tbody>
      <tfoot><tr><td colspan="5">Average Score</td><td class="n">${average ?? "-"}</td><td class="n">${average === null ? "-" : summaryBand(average).grade}</td><td colspan="${anyProject ? 3 : 2}"></td></tr></tfoot>
    </table>
  </div>
  <h2>COMMENTS</h2>
  <section class="remarks">${remarks("Class Teacher Remarks", input.classTeacher)}${remarks("Head Teacher Remarks", input.headTeacher, school.stampUrl)}</section>
  <h2>FEES AND TERM DATES</h2>
  <table class="dates"><tr><th>TERM ENDS</th><th>NEXT TERM BEGINS</th></tr><tr><td>${esc(input.termEnds || "—")}</td><td>${esc(input.nextTermBegins || "—")}</td></tr></table>
  <div class="foot"><div class="qr">${input.qrSvg}</div><div>NOT VALID WITHOUT THE SCHOOL STAMP</div></div>
</article>`;
}

export const SECONDARY_SUMMARY_STYLES = `
  @page{size:A4 portrait;margin:8mm}
  *{box-sizing:border-box}
  html{print-color-adjust:exact;-webkit-print-color-adjust:exact}
  body{margin:0;font-family:Inter,Arial,sans-serif;font-size:10px;color:#111}
  .summary-report{position:relative;width:194mm;margin:0 auto;padding-left:11mm;min-height:278mm;display:flex;flex-direction:column;break-after:page}
  .summary-report:last-child{break-after:auto}
  .rail{position:absolute;left:0;top:0;bottom:0;width:7mm;background:var(--ink)}
  header{display:grid;grid-template-columns:28mm 1fr 28mm;align-items:center;min-height:30mm;text-align:center;border-bottom:2px solid var(--ink);padding-bottom:6px}
  .logo img{max-width:25mm;max-height:28mm;object-fit:contain}
  h1{font-family:Georgia,'Times New Roman',serif;font-size:27px;margin:0 0 5px;color:var(--ink);text-transform:uppercase}
  .motto{font-family:Georgia,serif;font-style:italic;font-size:11.5px;color:var(--ink);margin-top:3px}
  h2{margin:10px 0 8px;padding:7px;background:var(--ink);color:#fff;font-size:12.5px;letter-spacing:.16em;text-align:center}
  .learner{display:flex;gap:16px;margin-bottom:9px;font-size:12px;line-height:1.9}
  .learner b{color:var(--ink)}
  .learner .name{font-family:Georgia,serif;font-size:19px;color:var(--ink)}
  .learner .gap{margin-top:4px}
  .photo{width:28mm;height:35mm;flex:none;border:3px solid var(--ink)}
  .photo img,.photo svg{display:block;width:100%;height:100%;object-fit:cover}
  .marks{position:relative}
  .watermark{position:absolute;left:50%;top:50%;width:80mm;transform:translate(-50%,-50%);opacity:.06}
  table{width:100%;border-collapse:collapse}
  .marks table{position:relative;font-size:9.5px}
  th,td{border:1px solid #94a3b8;padding:6px 4px}
  thead th{background:var(--ink);color:#fff;border-color:#fff;vertical-align:middle;text-align:center;font-size:8.5px}
  th.subject{width:19%;text-align:left}th.comment{width:23%;text-align:left}th.teacher{width:9%}
  .marks tbody tr:nth-child(even){background:var(--wash)}
  .marks tbody td:first-child{font-weight:bold}
  td.n{text-align:center}
  td.blank{background:#e2e8f0}
  tfoot td{background:var(--wash);border-top:2px solid var(--ink);font-size:11px;font-weight:bold}
  .remarks{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .remark{border-top:3px solid var(--ink);display:flex;flex-direction:column}
  .remark h3{margin:0;padding:6px;background:var(--wash);color:var(--ink);font-size:10.5px}
  .remark p{margin:0;padding:9px 6px;flex:1;min-height:52px;font-family:Georgia,serif;font-style:italic;font-size:11.5px}
  .sign{position:relative;padding:6px;min-height:48px;display:flex;align-items:flex-end;gap:8px;border-bottom:1px solid #94a3b8}
  .sign span{display:inline-block;width:130px;border-bottom:1px dashed #111}
  .sign img{max-height:36px;max-width:130px}
  .sign img.stamp{position:absolute;right:2px;bottom:-18px;width:27mm;height:27mm;max-height:none;max-width:none;mix-blend-mode:multiply}
  .dates{text-align:center;font-size:11px}
  .dates th{background:var(--wash);color:var(--ink)}
  .foot{margin-top:auto;display:flex;align-items:flex-end;justify-content:space-between;border-bottom:4px solid var(--ink);padding:10px 0 5px;font-size:8px;letter-spacing:.1em;color:#64748b}
  .qr{height:18mm}
  .qr svg,.qr img{width:18mm;height:18mm}
  .dense .marks table{font-size:8.5px}
  .dense th,.dense td{padding:3px}
  .dense h2{margin:6px 0 5px;padding:5px}
  .dense .remark p{min-height:36px;padding:6px}
`;
