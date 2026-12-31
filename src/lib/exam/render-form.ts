/**
 * Renders a parsed paper as a standalone, mobile-first, offline-capable form.
 *
 * This is the sellable artefact. It deliberately emits a single self-contained
 * HTML file: no build step, no CDN, no framework, no network at answer time. A
 * school can open it on a phone, a tablet or a printed browser in a room with
 * no signal, and it behaves the same.
 *
 * Two principles run through it:
 *
 * 1. Never present a doubtful parse as fact. Low-confidence questions are
 *    visibly flagged. A teacher who does not notice the flag will still be
 *    misled, so the flag is loud and it is on the question, not in a footer.
 *
 * 2. Never auto-mark what a machine cannot judge. Machine-markable questions
 *    say so. Everything else says it needs a teacher. The marking script marks
 *    only the former and refuses the rest rather than guessing.
 */

import {
  type ExamPaper,
  type ExamQuestion,
  needsHuman,
  needsReview,
  REVIEW_THRESHOLD,
  reconcile,
  strategyFor,
} from "./exam-model";
import { displayQuestionSubTaskLabel } from "./student-practice";

export interface RenderOptions {
  /** Emit the self-marking script. Off by default so a paper can be handed out unmarked. */
  includeMarking?: boolean;
  /** Warn when the parsed marks do not add up to the printed total. */
  strictReconciliation?: boolean;
}

export function renderPaperForm(paper: ExamPaper, options: RenderOptions = {}): string {
  const { includeMarking = false, strictReconciliation = true } = options;
  const marks = reconcile(paper);
  const review = needsReview(paper);
  const human = needsHuman(paper);

  const hasMarksToReconcile = marks.stated !== null;
  const banner =
    strictReconciliation && hasMarksToReconcile && !marks.agrees ? reconciliationWarning(paper, marks) : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${escapeHtml(paper.title ?? "Exam paper")}</title>
<style>${CSS}</style>
</head>
<body>
<main class="sheet" data-paper-id="${escapeHtml(paper.id)}">
  <header class="head">
    <h1>${escapeHtml(paper.title ?? "Exam paper")}</h1>
    <dl class="meta">
      ${paper.subject ? metaRow("Subject", paper.subject) : ""}
      ${paper.classLevel ? metaRow("Class", paper.classLevel) : ""}
      ${paper.term ? metaRow("Term", paper.term) : ""}
      ${paper.year ? metaRow("Year", String(paper.year)) : ""}
      ${marks.stated !== null ? metaRow("Total marks", String(marks.stated)) : ""}
    </dl>
    ${banner}
  </header>

  ${paper.ocrApplied ? ocrNotice() : ""}
  ${review.length ? reviewNotice(review.length) : ""}

  <ol class="questions">
    ${paper.questions.map((q) => renderQuestion(q, paper)).join("\n")}
  </ol>

  <footer class="foot">
    <p>${human.length} of ${paper.questions.length} questions need a teacher.</p>
    <p class="tiny">Parsed automatically. Check anything flagged before use.</p>
  </footer>
</main>
${includeMarking ? markingScript(paper) : ""}
</body>
</html>`;
}

export interface PrintOptions {
  schoolName?: string;
  /** Defaults to the title read from the paper. */
  title?: string;
  /** Defaults to the class printed on the paper. */
  className?: string;
}

/** Height cap for one question's ruled lines, so it still fits on one A4 page. */
const MAX_PRINT_LINES = 18;
/** Height shared by the figures of one question, for the same reason. */
const FIGURE_HEIGHT_MM = 90;

/**
 * The pupil's paper copy: body markup and CSS for an A4 print window.
 *
 * Deliberately separate from the on-screen form. Paper has no inputs, so every
 * answer gets ruled lines, and nothing meant for the teacher (flags, warnings,
 * marking notes, the key) is carried across.
 */
export function renderPrintablePaper(paper: ExamPaper, options: PrintOptions = {}): { body: string; styles: string } {
  const marks = reconcile(paper);
  const total = marks.stated ?? marks.counted;
  const meta = [
    ["Class", options.className || paper.classLevel],
    ["Subject", paper.subject],
    ["Term", paper.term],
    ["Year", paper.year],
    ["Total marks", total],
  ]
    .filter(([, value]) => value)
    .map(([label, value]) => `<span><strong>${label}:</strong> ${escapeHtml(String(value))}</span>`)
    .join("");

  // PDF page number -> picture number. Full scanned pages go on their own
  // sheets at the end: inside a question they either split it or shrink until
  // unreadable.
  const pictures = new Map<number, { picture: number; src: string }>();
  const questions = paper.questions
    .map((q, index) => printQuestion(q, String(q.number ?? index + 1), pictures))
    .join("\n");
  const sheets = [...pictures.values()]
    .map(
      ({ picture, src }) =>
        `<figure class="sheet"><figcaption>Picture ${picture} (from the original paper)</figcaption><img src="${escapeHtml(src)}" alt="Picture ${picture}"></figure>`,
    )
    .join("\n");

  const body = `<header class="paper-head">
  ${options.schoolName ? `<p class="school">${escapeHtml(options.schoolName)}</p>` : ""}
  <h1>${escapeHtml(options.title || paper.title || "Exam paper")}</h1>
  <p class="meta">${meta}</p>
  <p class="pupil"><span>Name:</span><span>Date:</span></p>
</header>
<main>
${questions}
${sheets}
</main>`;

  return { body, styles: PRINT_CSS };
}

function printQuestion(
  q: ExamQuestion,
  number: string,
  pictures: Map<number, { picture: number; src: string }>,
): string {
  const hasText = q.contentBlocks?.length || q.text || q.tables?.length;
  const marks = q.marks === null ? "" : `[${q.marks} mark${q.marks === 1 ? "" : "s"}]`;

  const crops = q.diagrams.filter((d) => d.imageDataUri && d.imageKind !== "page");
  const height = Math.floor(FIGURE_HEIGHT_MM / Math.max(1, crops.length));
  const figures = crops
    .map((d) => {
      const caption = d.label.replace(/\s+on page \d+$/i, "");
      return `<figure class="figure"><img src="${escapeHtml(d.imageDataUri ?? "")}" alt="${escapeHtml(caption)}" style="max-height:${height}mm"><figcaption>${escapeHtml(caption)}</figcaption></figure>`;
    })
    .join("");

  const wanted = new Set<number>();
  for (const d of q.diagrams) {
    if (!d.imageDataUri || d.imageKind !== "page") continue;
    const found = pictures.get(d.page) ?? { picture: pictures.size + 1, src: d.imageDataUri };
    pictures.set(d.page, found);
    wanted.add(found.picture);
  }
  const references = [...wanted]
    .map((picture) => `<p class="see">Look at Picture ${picture} at the end of this paper.</p>`)
    .join("");

  // Better said on paper than a question nobody can answer.
  const missing = q.diagrams.some((d) => !d.imageDataUri)
    ? `<p class="see">The picture for this question is missing. Ask your teacher.</p>`
    : "";

  const choices = q.choices.length
    ? `<ul class="options">${q.choices
        .map((c) => `<li><strong>${escapeHtml(c.label)}.</strong> ${escapeHtml(c.text)}</li>`)
        .join("")}</ul>`
    : "";

  return `<section class="q">
  <div class="q__head"><strong>${escapeHtml(number)}.</strong><span>${marks}</span></div>
  ${hasText ? renderQuestionContent(q) : ""}
  ${figures}
  ${references}
  ${missing}
  ${choices}
  ${printAnswerSpace(q, Math.max(6, MAX_PRINT_LINES - 2 * crops.length))}
</section>`;
}

function printAnswerSpace(q: ExamQuestion, maxLines: number): string {
  const parts = q.subTasks ?? [];
  if (parts.length) {
    const wanted = Math.min(maxLines, (q.marks ?? 0) * 2 || 5 * parts.length);
    const each = Math.max(2, Math.floor(wanted / parts.length));
    return parts
      .map(
        (part, i) => `<div class="part">
    <p><strong>${escapeHtml(displayQuestionSubTaskLabel(q.number ?? "", q, i))}</strong> ${escapeHtml(part.text)}</p>
    ${ruledLines(each)}
  </div>`,
      )
      .join("");
  }
  if (q.choices.length) return `<p class="answer">Answer: <span></span></p>`;
  const least = q.kind === "long_answer" ? 8 : q.kind === "diagram" ? 10 : 2;
  return ruledLines(Math.min(maxLines, Math.max(least, (q.marks ?? 0) * 2)));
}

function ruledLines(count: number): string {
  return `<div class="lines" aria-hidden="true">${"<div></div>".repeat(count)}</div>`;
}

const PRINT_CSS = `
  body { padding: 0; font-size: 11.5pt; line-height: 1.45; }
  p { margin: 1.5mm 0; }
  .paper-head { text-align: center; border-bottom: 1.5pt solid #000; padding-bottom: 3mm; }
  .paper-head .school { font-size: 15pt; font-weight: 700; text-transform: uppercase; margin: 0; }
  .paper-head h1 { font-size: 13pt; margin: 1mm 0 2mm; }
  .meta span { display: inline-block; margin: 0 3mm; }
  .pupil { display: flex; gap: 8mm; text-align: left; margin-top: 5mm; }
  .pupil span { flex: 1; border-bottom: 0.75pt solid #000; }
  .pupil span:first-child { flex: 3; }
  .q { padding-top: 5mm; break-inside: avoid; page-break-inside: avoid; }
  .part, .options li, .figure, tr { break-inside: avoid; page-break-inside: avoid; }
  .q__head { display: flex; justify-content: space-between; gap: 4mm; break-after: avoid; }
  .q__table { width: 100%; margin: 2mm 0; }
  .q__table th, .q__table td { border: 0.75pt solid #000; padding: 1.5mm 2mm; text-align: left; vertical-align: top; }
  .options { list-style: none; margin: 2mm 0; padding-left: 6mm; }
  .options li { padding: 0.8mm 0; }
  .figure { margin: 3mm 0; text-align: center; }
  .figure img { max-width: 100%; }
  .figure figcaption, .see { font-size: 9.5pt; font-style: italic; }
  .sheet { margin: 0; text-align: center; break-before: page; page-break-before: always; }
  .sheet img { max-width: 100%; max-height: 255mm; }
  .lines div { height: 8mm; border-bottom: 0.75pt solid #777; }
  .answer { display: flex; gap: 2mm; margin-top: 4mm; }
  .answer span { width: 50mm; border-bottom: 0.75pt solid #777; }
`;

function renderQuestion(q: ExamQuestion, paper: ExamPaper): string {
  const doubtful = q.confidence < REVIEW_THRESHOLD;
  const strategy = strategyFor(q);
  const needsTeacher = strategy === "never";

  return `<li class="q${doubtful ? " q--flagged" : ""}" data-qid="${escapeHtml(q.id)}" data-strategy="${strategy}" data-kind="${q.kind}" data-confidence="${q.confidence}">
  <div class="q__head">
    <span class="q__num">${q.number ?? "?"}</span>
    <span class="q__marks">${q.marks !== null ? escapeHtml(String(q.marks)) + " mark" + (q.marks === 1 ? "" : "s") : "—"}</span>
  </div>

  ${doubtful ? flag(q) : ""}

  ${renderQuestionContent(q)}

  ${q.diagrams
    .filter(
      (diagram, index, diagrams) =>
        diagram.imageKind !== "page" ||
        diagrams.findIndex((candidate) => candidate.page === diagram.page && candidate.imageKind === "page") === index,
    )
    .map(
      (d) => `<div class="diagram">
      <span class="diagram__label">${escapeHtml(d.label)}</span>
      ${
        d.imageDataUri
          ? d.imageKind === "page"
            ? `<details class="diagram__source"><summary>View original scanned page ${escapeHtml(String(d.page))} (full page)</summary><img src="${d.imageDataUri}" alt="Original scanned PDF page ${escapeHtml(String(d.page))}"></details>`
            : `<img class="diagram__crop" src="${d.imageDataUri}" alt="Figure cut from page ${escapeHtml(String(d.page))}">`
          : `<div class="diagram__missing">Image not captured — add it from the original paper.</div>`
      }
    </div>`,
    )
    .join("")}

  ${q.choices.length ? renderChoices(q) : ""}

  ${needsTeacher ? (q.subTasks?.length ? renderSubTasks(q) : renderAnswerSpace(q)) : ""}
  ${!needsTeacher && !q.choices.length && (q.kind === "numeric" || q.kind === "short_answer") ? `<input type="text" name="${escapeHtml(q.id)}" data-answer="1" aria-label="Answer to question ${escapeHtml(String(q.number ?? ""))}" placeholder="Write your answer here"></input>` : ""}
  ${
    needsTeacher
      ? `<div class="q__marking q__marking--human">Needs a teacher — write your answer above</div>`
      : `<div class="q__marking q__marking--auto">Marked automatically</div>`
  }
</li>`;
}

function renderQuestionContent(q: ExamQuestion): string {
  if (!q.contentBlocks?.length) {
    return `<p class="q__text">${escapeHtml(q.text) || "<em>No question text was recognised.</em>"}</p>${renderTables(q)}`;
  }
  return q.contentBlocks
    .map((block) =>
      block.type === "text" ? `<p class="q__text">${escapeHtml(block.text)}</p>` : renderTable(q, block.tableIndex),
    )
    .join("");
}

function renderTables(q: ExamQuestion): string {
  return (q.tables ?? []).map((_, tableIndex) => renderTable(q, tableIndex)).join("");
}

function renderTable(q: ExamQuestion, tableIndex: number): string {
  const table = q.tables?.[tableIndex];
  if (!table) return "";
  const rows = table.rows.map((row, rowIndex) => {
    const tag = rowIndex < table.headerRows ? "th" : "td";
    const cells = row.map((cell) => `<${tag}>${escapeHtml(cell)}</${tag}>`).join("");
    return `<tr>${cells}</tr>`;
  });
  const header = rows.slice(0, table.headerRows).join("");
  const body = rows.slice(table.headerRows).join("");
  return `<div class="q__table-wrap"><table class="q__table" aria-label="Question ${escapeHtml(String(q.number ?? ""))} data table ${tableIndex + 1}">${header ? `<thead>${header}</thead>` : ""}<tbody>${body}</tbody></table></div>`;
}

// An essay leaves the pupil somewhere to write. Without a full-width box the
// rendered form reads as a marking report rather than a paper the pupil can
// sit; the marking script's collector already picks textarea values up.
function renderAnswerSpace(q: ExamQuestion): string {
  const tall = q.kind === "long_answer" || q.text.length > 300;
  return `<textarea name="${escapeHtml(q.id)}" data-answer="1" rows="${tall ? 8 : 3}" aria-label="Answer to question ${escapeHtml(String(q.number ?? ""))}" placeholder="Write your answer here"></textarea>`;
}

// Each part of an essay task is its own answer: (a) about mechanisms, (b)
// about strategies. One shared box invites the pupil to answer (a) only; the
// marking plan for these papers scores parts separately.
function renderSubTasks(q: ExamQuestion): string {
  return (q.subTasks ?? [])
    .map(
      (part, i) => `<div class="subtask">
      <div class="subtask__label">${escapeHtml(displayQuestionSubTaskLabel(q.number ?? "", q, i))}</div>
      <p class="subtask__prompt">${escapeHtml(part.text)}</p>
      <textarea name="${escapeHtml(q.id)}::${escapeHtml(part.label)}::${i}" data-answer="1" data-part="${i}" rows="5" aria-label="Answer to part ${escapeHtml(String(q.number ?? ""))} ${escapeHtml(part.label)}" placeholder="Write your answer to ${escapeHtml(String(q.number ?? ""))}${escapeHtml(part.label)} here"></textarea>
    </div>`,
    )
    .join("");
}

function renderChoices(q: ExamQuestion): string {
  return `<div class="choices" role="radiogroup" aria-label="Choose one">
    ${q.choices
      .map(
        (c, i) => `<label class="choice">
      <input type="radio" name="${escapeHtml(q.id)}" value="${escapeHtml(c.label)}" data-index="${i}">
      <span class="choice__label">${escapeHtml(c.label)}</span>
      <span class="choice__text">${escapeHtml(c.text)}</span>
    </label>`,
      )
      .join("\n    ")}
  </div>`;
}

/** The flagged question gets its detail on tap, not a wall of text by default. */
function flag(q: ExamQuestion): string {
  return `<details class="flag">
    <summary>Check this question — it may not have been read correctly</summary>
    <p class="flag__why">Parsed at ${Math.round(q.confidence * 100)}% confidence.${q.marks === null ? " No mark allocation was found." : ""}</p>
    <details class="flag__raw">
      <summary>Text as it was read</summary>
      <pre>${escapeHtml(q.sourceText)}</pre>
    </details>
  </details>`;
}

function metaRow(label: string, value: string): string {
  return `<div class="meta__row"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`;
}

function reconciliationWarning(paper: ExamPaper, marks: ReturnType<typeof reconcile>): string {
  const counted = marks.counted === null ? "an unknown number of" : String(marks.counted);
  return `<div class="alert alert--warn" role="alert">
    <strong>The marks do not add up.</strong>
    The questions account for ${counted}${paper.totalMarks !== null ? `, but the paper says the total is ${paper.totalMarks}` : ""}.
    Something was missed or misread.
  </div>`;
}

function ocrNotice(): string {
  return `<div class="alert alert--info">
    Read from a scan. Spelling and question numbers may be wrong — check before using.
  </div>`;
}

function reviewNotice(count: number): string {
  return `<div class="alert alert--warn" role="status">
    <strong>${count} question${count === 1 ? "" : "s"} need${count === 1 ? "s" : ""} checking.</strong>
    They are marked in the list below.
  </div>`;
}

/**
 * Self-marking.
 *
 * Marks only what the model says is machine-markable, and refuses everything
 * else. It deliberately has no "best guess" branch: a wrong mark handed back to
 * a pupil is worse than an unanswered one, because nobody knows to look.
 */
function markingScript(paper: ExamPaper): string {
  const answerKey = JSON.stringify(
    paper.questions
      .filter((q) => strategyFor(q) !== "never")
      .map((q) => ({ id: q.id, kind: q.kind, marks: q.marks ?? 0, accepted: q.acceptedAnswers })),
  );

  return `<script id="marking-key" type="application/json">${answerKey.replace(/</g, "\\u003c")}</script>
<script>
(function () {
  var key = JSON.parse(document.getElementById("marking-key").textContent);
  var byId = {};
  key.forEach(function (k) { byId[k.id] = k; });

  function normalise(s) {
    return s.toLowerCase().trim().replace(/[.,;!?]+$/, "").replace(/\\s+/g, " ");
  }

  window.markPaper = function () {
    var out = { machineScore: 0, machineMax: 0, unanswered: [], teacher: [] };

    document.querySelectorAll(".q").forEach(function (el) {
      var id = el.getAttribute("data-qid");
      var strategy = el.getAttribute("data-strategy");
      var entry = byId[id];
      var marks = entry ? entry.marks : 0;

      if (strategy === "never" || !entry) {
        out.teacher.push({ id: id, number: el.querySelector(".q__num").textContent.trim(), marks: marks });
        el.classList.add("q--teacher");
        return;
      }

      out.machineMax += marks;
      var earned = 0, answered = false;

      if (strategy === "exact") {
        var picked = el.querySelector("input:checked");
        if (picked) { answered = true; }
      } else if (strategy === "numeric") {
        var box = el.querySelector("textarea, input[type=text]");
        var val = box && box.value.trim();
        if (val !== "") {
          answered = true;
          var num = Number(val);
          var ok = entry.accepted.some(function (a) { return Number(a) === num; });
          earned = ok ? marks : 0;
        }
      }

      if (answered) out.machineScore += earned;
      else out.unanswered.push(id);
      el.classList.add(answered ? "q--answered" : "q--unanswered");
    });

    return out;
  };
})();
</script>`;
}

function escapeHtml(value: string): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const CSS = `
:root { color-scheme: light; --ink:#111; --muted:#5b6472; --line:#e3e7ec; --bg:#fff; --warn:#8a5a00; --warnbg:#fff6e0; --info:#0b5; --infobg:#eef7ff; }
* { box-sizing: border-box; }
body { margin:0; background:#f6f7f9; color:var(--ink); font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif; }
.sheet { max-width:44rem; margin:0 auto; background:var(--bg); padding:1rem 1rem 4rem; min-height:100vh; }
.head h1 { font-size:1.25rem; margin:0 0 .5rem; line-height:1.3; }
.meta { display:flex; flex-wrap:wrap; gap:.35rem 1.25rem; margin:0 0 .75rem; font-size:.8125rem; color:var(--muted); }
.meta__row { display:flex; gap:.4rem; } .meta dt { font-weight:600; } .meta dd { margin:0; }
.alert { border-radius:.5rem; padding:.6rem .75rem; font-size:.8125rem; margin:.5rem 0; }
.alert--warn { background:var(--warnbg); border:1px solid #f0d090; color:var(--warn); }
.alert--info { background:var(--infobg); border:1px solid #c5dcf5; color:var(--info); }
.questions { list-style:none; margin:0; padding:0; }
.q { border-top:1px solid var(--line); padding:1rem 0; }
.q__head { display:flex; justify-content:space-between; align-items:baseline; gap:.5rem; }
.q__num { font-weight:700; }
.q__marks { font-size:.75rem; color:var(--muted); }
.q__text { margin:.4rem 0 .6rem; }
.q__table-wrap { margin:.65rem 0; max-width:100%; overflow-x:auto; -webkit-overflow-scrolling:touch; }
.q__table { border-collapse:collapse; width:100%; font-size:.9rem; }
.q__table th,.q__table td { border:1px solid var(--line); padding:.4rem .5rem; text-align:left; vertical-align:top; }
.q__table th { background:#f4f6f8; font-weight:700; }
.q--flagged { background:#fffdf5; border-left:3px solid #f0c14b; padding-left:.75rem; }
.flag { font-size:.8125rem; margin:.35rem 0; }
.flag summary { cursor:pointer; color:var(--warn); font-weight:600; }
.flag__why { color:var(--muted); margin:.3rem 0; }
.flag__raw pre { white-space:pre-wrap; background:#f4f5f7; padding:.5rem; border-radius:.35rem; font-size:.75rem; overflow-x:auto; }
.choices { display:grid; gap:.4rem; margin:.5rem 0; }
.subtask { margin:.5rem 0; }
.subtask__label { font-weight:700; }
.subtask__prompt { margin:.2rem 0 .3rem; }
.choice { display:flex; gap:.6rem; align-items:flex-start; padding:.55rem .6rem; border:1px solid var(--line); border-radius:.5rem; min-height:44px; }
.choice input { margin-top:.25rem; width:18px; height:18px; flex:none; }
.choice__label { font-weight:600; min-width:1.2rem; }
.diagram { margin:.5rem 0; }
.diagram__label { font-size:.75rem; color:var(--muted); display:block; }
.diagram img { max-width:100%; height:auto; border:1px solid var(--line); border-radius:.35rem; }
.diagram__source summary { min-height:2.75rem; display:flex; align-items:center; cursor:pointer; color:var(--link); font-size:.875rem; }
.diagram__source img { max-height:75vh; object-fit:contain; }
.diagram__missing { border:1px dashed #c9ced6; border-radius:.35rem; padding:.75rem; font-size:.8125rem; color:var(--muted); }
textarea, input[type=text] { width:100%; min-height:44px; padding:.6rem; font:inherit; border:1px solid var(--line); border-radius:.5rem; background:#fff; }
textarea { min-height:5.5rem; resize:vertical; }
.q__marking { display:inline-block; font-size:.6875rem; text-transform:uppercase; letter-spacing:.04em; padding:.15rem .4rem; border-radius:.25rem; margin-top:.6rem; }
.q__marking--auto { background:#e8f5ec; color:#1b5e34; }
.q__marking--human { background:#f1f2f4; color:var(--muted); }
.foot { margin-top:1.5rem; padding-top:.75rem; border-top:1px solid var(--line); font-size:.8125rem; color:var(--muted); }
.tiny { font-size:.75rem; }
@media (max-width:26rem) { .sheet { padding:1rem .85rem 4rem; } }
@media print { body { background:#fff; } .flag summary, .q__marking { display:none; } }
`;
