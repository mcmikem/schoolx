// Lower-secondary (S1–S4) end-of-term summary report, one A4 page per learner.
// Activity scores (0–3) make up 20% of each subject and the exam 80%.

export interface SummarySubjectInput {
  name: string;
  a1: number | null;
  a2: number | null;
  /** Exam mark as a percentage, before the 80% weighting. */
  examPercent: number | null;
  comment?: string;
  teacher?: string;
}

export interface SummaryReportInput {
  school: { name: string; phone: string; email: string; logoUrl: string };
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

  const body = rows
    .map(({ subject, formative, exam, total }) => {
      if (total === null) {
        return `<tr><td>${esc(subject.name)}</td><td class="n">${shown(subject.a1)}</td><td class="n${subject.a2 === null ? " blank" : ""}">${subject.a2 === null ? "" : shown(subject.a2)}</td><td class="n">${shown(formative)}</td><td class="n">-</td><td class="n">-</td><td class="n">-</td><td>Exam mark pending</td><td>${esc(subject.teacher || "")}</td></tr>`;
      }
      const band = summaryBand(total);
      return `<tr><td>${esc(subject.name)}</td><td class="n">${shown(subject.a1)}</td><td class="n${subject.a2 === null ? " blank" : ""}">${subject.a2 === null ? "" : shown(subject.a2)}</td><td class="n">${shown(formative)}</td><td class="n">${shown(exam)}</td><td class="n">${total}</td><td class="n">${band.grade}</td><td>${esc(subject.comment || `${band.descriptor} Performance`)}</td><td>${esc(subject.teacher || "")}</td></tr>`;
    })
    .join("");

  const remarks = (title: string, person: SummaryReportInput["classTeacher"]) =>
    `<div class="remark"><h3>${title}: ${esc(person.name)}</h3><p>${esc(person.comment)}</p><div class="sign">Signature: ${person.signatureUrl ? `<img src="${esc(person.signatureUrl)}" alt="Signature">` : `<span></span>`}</div></div>`;

  return `<article class="summary-report">
  <div class="rail"></div>
  <header>
    <div class="logo">${school.logoUrl ? `<img src="${esc(school.logoUrl)}" alt="">` : ""}</div>
    <div class="school"><h1>${esc(school.name)}</h1>${school.phone ? `<div>Phone: ${esc(school.phone)}</div>` : ""}${school.email ? `<div>Email: ${esc(school.email)}</div>` : ""}</div>
  </header>
  <h2>TERM ${input.term} SUMMARY REPORT ${esc(input.year)}</h2>
  <section class="learner">
    <div class="photo">${student.photoUrl ? `<img src="${esc(student.photoUrl)}" alt="">` : SILHOUETTE}</div>
    <div>
      <strong class="name">${esc(student.name)}</strong>
      <div><b>ADMNO:</b> ${esc(student.admissionNo || "—")}</div>
      <div><b>SENIOR:</b> ${esc(student.className.replace(/^\s*(?:s|senior)\s*\.?\s*/i, ""))}</div>
      <div class="gap"><b>STATUS:</b> ${esc(student.status || "—")}</div>
      <div><b>RESULT:</b> ${esc(student.result || "—")}</div>
    </div>
  </section>
  <div class="marks">
    ${school.logoUrl ? `<img class="watermark" src="${esc(school.logoUrl)}" alt="">` : ""}
    <table>
      <thead><tr><th class="subject">SUBJECT</th><th>A1</th><th>A2</th><th>FRMTV<br>SCORE<br>(20%)</th><th>EXAM<br>SCORE<br>(80%)</th><th>TOTAL<br>SCORE<br>(100%)</th><th>GRADE</th><th class="comment">TEACHER COMMENT</th><th class="teacher">TEACHER</th></tr></thead>
      <tbody>${body}</tbody>
      <tfoot><tr><td colspan="5">Average Score</td><td class="n">${average ?? "-"}</td><td class="n">${average === null ? "-" : summaryBand(average).grade}</td><td colspan="2"></td></tr></tfoot>
    </table>
  </div>
  <h2>COMMENTS</h2>
  <section class="remarks">${remarks("Class Teacher Remarks", input.classTeacher)}${remarks("Head Teacher Remarks", input.headTeacher)}</section>
  <h2>FEES AND TERM DATES</h2>
  <table class="dates"><tr><th>TERM ENDS</th><th>NEXT TERM BEGINS</th></tr><tr><td>${esc(input.termEnds || "—")}</td><td>${esc(input.nextTermBegins || "—")}</td></tr></table>
  <div class="qr">${input.qrSvg}</div>
</article>`;
}

export const SECONDARY_SUMMARY_STYLES = `
  @page{size:A4 portrait;margin:8mm}
  *{box-sizing:border-box}
  html{print-color-adjust:exact;-webkit-print-color-adjust:exact}
  body{margin:0;font-family:Inter,Arial,sans-serif;font-size:10px;color:#111}
  .summary-report{position:relative;width:194mm;margin:0 auto;padding-left:14mm;min-height:278mm;break-after:page}
  .summary-report:last-child{break-after:auto}
  .rail{position:absolute;left:0;top:0;bottom:0;width:10mm;background:#545454;border-top:28mm solid #c9c9c9}
  header{display:grid;grid-template-columns:26mm 1fr 26mm;align-items:center;min-height:28mm;text-align:center;font-weight:bold}
  .logo img{max-width:22mm;max-height:24mm;object-fit:contain}
  h1{font-size:19px;margin:0 0 14px;color:#545454;text-transform:uppercase}
  h2{margin:8px 0;padding:7px;margin-left:-4mm;background:#545454;color:#fff;font-size:13px;text-align:center;border-radius:0 0 22px 0}
  .learner{display:flex;gap:14px;margin-bottom:8px;font-size:12px;font-weight:bold;line-height:1.9}
  .learner b{color:#545454}
  .learner .name{font-size:14px}
  .learner .gap{margin-top:4px}
  .photo{width:36mm;height:36mm;flex:none}
  .photo img,.photo svg{width:100%;height:100%;object-fit:cover}
  .marks{position:relative}
  .watermark{position:absolute;left:50%;top:50%;width:70mm;transform:translate(-30%,-45%);opacity:.08}
  table{width:100%;border-collapse:collapse;font-weight:bold}
  .marks table{position:relative;font-size:8.5px}
  th,td{border:1px solid #222;padding:4px 3px}
  thead th{background:#d9d9d9;vertical-align:top;text-align:center}
  th.subject{width:19%;text-align:left}th.comment{width:25%;text-align:left}th.teacher{width:9%}
  td.n{text-align:center}
  td.blank{background:#d9d9d9}
  tfoot td{background:#d9d9d9;font-size:10px}
  .remarks{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .remark{border:1.5px solid #111;font-weight:bold;display:flex;flex-direction:column}
  .remark h3{margin:0;padding:6px;background:#d9d9d9;font-size:10.5px}
  .remark p{margin:0;padding:8px 6px;flex:1;min-height:52px;font-size:9px}
  .sign{padding:6px;display:flex;align-items:flex-end;gap:8px}
  .sign span{display:inline-block;width:130px;border-bottom:1px dashed #111}
  .sign img{height:22px}
  .dates{text-align:center}
  .dates th{background:#d9d9d9}
  .qr{margin-top:12px;height:18mm}
  .qr svg{width:18mm;height:18mm}
`;
