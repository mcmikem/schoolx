/**
 * The plain-text marks a letter body may use, turned into HTML.
 *
 *   blank line   new paragraph
 *   - item       bullet list
 *   **words**    bold
 *   | a | b |    table row
 *
 * Everything typed or pasted is escaped before any mark is applied, so the only
 * tags in the output are the ones written here.
 */

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** A blank left in a template for the writer to fill in, such as [opening date]. */
const BLANK = /\[[^[\]\n]{1,60}\]/g;

export function findBlanks(text: string): string[] {
  return Array.from(new Set(text.match(BLANK) ?? []));
}

/** Escape one run of text, then apply bold and mark unfilled blanks. */
export function inlineHtml(text: string): string {
  return escapeHtml(text)
    .replace(/\*\*([^\s*](?:.*?[^\s*])??)\*\*/g, "<strong>$1</strong>")
    .replace(BLANK, '<span class="blank">$&</span>');
}

type LineKind = "text" | "bullet" | "row";

const BULLET = /^-\s+/;
const ROW = /^\|.*\|$/;
/** The |---|---| line some people paste in from elsewhere. It carries no text. */
const ROW_DIVIDER = /^\|[\s:|-]*-[\s:|-]*\|$/;

function kindOf(line: string): LineKind {
  if (BULLET.test(line)) return "bullet";
  if (ROW.test(line)) return "row";
  return "text";
}

function blockHtml(kind: LineKind, lines: string[]): string {
  if (kind === "bullet") {
    return `<ul>${lines.map((line) => `<li>${inlineHtml(line.replace(BULLET, ""))}</li>`).join("")}</ul>`;
  }
  if (kind === "row") {
    const rows = lines
      .filter((line) => !ROW_DIVIDER.test(line))
      .map(
        (line) =>
          `<tr>${line
            .slice(1, -1)
            .split("|")
            .map((cell) => `<td>${inlineHtml(cell.trim())}</td>`)
            .join("")}</tr>`,
      );
    return `<table><tbody>${rows.join("")}</tbody></table>`;
  }
  return `<p>${lines.map(inlineHtml).join("<br>")}</p>`;
}

export function markupToHtml(source: string): string {
  const blocks: string[] = [];
  let kind: LineKind = "text";
  let lines: string[] = [];

  const flush = () => {
    if (lines.length) blocks.push(blockHtml(kind, lines));
    lines = [];
  };

  for (const raw of source.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    if (!line) {
      flush();
      continue;
    }
    const next = kindOf(line);
    if (next !== kind) flush();
    kind = next;
    lines.push(line);
  }
  flush();

  return blocks.join("\n");
}
