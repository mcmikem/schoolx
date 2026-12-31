/**
 * A letter on A4: letterhead from the school's own details, the body, and a
 * signature block: a line to sign on, or the head teacher's signature image on
 * it when the caller passes one.
 *
 * The same markup and CSS feed the on-screen preview and the print window.
 */

import { brandPalette } from "@/lib/report-brand";
import { DEFAULT_LETTERHEAD, type LetterheadSettings } from "./letterhead";
import { escapeHtml, inlineHtml, markupToHtml } from "./markup";

export interface LetterheadSchool {
  name?: string | null;
  logo_url?: string | null;
  primary_color?: string | null;
  motto?: string | null;
  address?: string | null;
  district?: string | null;
  phone?: string | null;
  email?: string | null;
}

export interface LetterContent {
  /** yyyy-mm-dd, as a date input gives it. */
  date: string;
  /** Who it is addressed to. Optional. */
  recipient: string;
  /** Subject heading. Optional. */
  title: string;
  body: string;
  signatoryName: string;
  signatoryTitle: string;
  /** Signature image to print on the line. Decide who gets one with `signatureFor`. */
  signatureUrl?: string;
}

/** `two_up` is two copies on one sheet, for short circulars. */
export type LetterLayout = "full" | "two_up";

export interface LetterOptions {
  letterhead?: LetterheadSettings;
  layout?: LetterLayout;
}

/** A pre-printed top belongs to the whole sheet, so it cannot be cut in two. */
export function effectiveLayout({ letterhead = DEFAULT_LETTERHEAD, layout = "full" }: LetterOptions): LetterLayout {
  return letterhead.mode === "preprinted" ? "full" : layout;
}

/** Half of A4 is 148.5mm; a little less keeps the pair on one sheet. */
const COPY_HEIGHT_MM = 148;
const COPY_PADDING_MM = 6;
const CSS_PX_PER_MM = 96 / 25.4;

/** Whether a letter this tall (CSS pixels) fits in half a sheet. */
export function fitsHalfPage(heightPx: number): boolean {
  return heightPx <= (COPY_HEIGHT_MM - 2 * COPY_PADDING_MM) * CSS_PX_PER_MM;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "2026-12-31" to "31 December 2026", without going through a time zone. */
export function formatLetterDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const month = match ? MONTHS[Number(match[2]) - 1] : undefined;
  return match && month ? `${Number(match[3])} ${month} ${match[1]}` : "";
}

const clean = (value: string | null | undefined) => (value ?? "").trim();

export function letterheadHtml(school: LetterheadSchool, settings: LetterheadSettings = DEFAULT_LETTERHEAD): string {
  const logo = clean(school.logo_url);
  const motto = settings.showMotto ? clean(school.motto) : "";
  const extra = clean(settings.extraLine);
  const address = clean(school.address);
  const district = clean(school.district);
  // Many addresses already end in the district; do not print it twice.
  const place = [address, district && !address.toLowerCase().includes(district.toLowerCase()) ? district : ""]
    .filter(Boolean)
    .join(", ");
  const phone = clean(school.phone);
  const email = clean(school.email);
  const contact = [phone && `Tel: ${phone}`, email && `Email: ${email}`].filter(Boolean).join("  |  ");

  return `<header class="letterhead">
<div class="crest">${logo ? `<img src="${escapeHtml(logo)}" alt="">` : ""}</div>
<div class="who">
<h1>${escapeHtml(clean(school.name) || "School name")}</h1>
${motto ? `<p class="motto">&ldquo;${escapeHtml(motto.replace(/^["“]+|["”]+$/g, ""))}&rdquo;</p>` : ""}
${place ? `<p>${escapeHtml(place)}</p>` : ""}
${contact ? `<p>${escapeHtml(contact)}</p>` : ""}
${extra ? `<p>${escapeHtml(extra)}</p>` : ""}
</div>
<div class="crest"></div>
</header>`;
}

export function renderLetter(school: LetterheadSchool, letter: LetterContent, options: LetterOptions = {}): string {
  const letterhead = options.letterhead ?? DEFAULT_LETTERHEAD;
  const date = formatLetterDate(letter.date);
  const recipient = clean(letter.recipient);
  const title = clean(letter.title);
  const name = clean(letter.signatoryName);
  const role = clean(letter.signatoryTitle);
  const signature = clean(letter.signatureUrl);

  const article = `<article class="letter">
${letterhead.mode === "app" ? letterheadHtml(school, letterhead) : ""}
${date ? `<p class="date">${date}</p>` : ""}
${recipient ? `<p class="recipient">${recipient.split(/\r?\n/).map(inlineHtml).join("<br>")}</p>` : ""}
${title ? `<h2>${inlineHtml(title)}</h2>` : ""}
<div class="body">
${markupToHtml(letter.body)}
</div>
<div class="signature">
<div class="line">${signature ? `<img src="${escapeHtml(signature)}" alt="">` : ""}</div>
${name ? `<p><strong>${inlineHtml(name)}</strong></p>` : ""}
${role ? `<p>${inlineHtml(role)}</p>` : ""}
</div>
</article>`;

  if (effectiveLayout(options) === "full") return article;
  const copy = `<section class="copy">${article}</section>`;
  return `${copy}\n${copy}`;
}

/** How far from each edge of the sheet the text starts. */
function pageRules(options: LetterOptions): string {
  if (effectiveLayout(options) === "two_up") {
    return `@page { size: A4; margin: 0; }
  body { font-size: 10pt; line-height: 1.35; }
  .copy { height: ${COPY_HEIGHT_MM}mm; padding: ${COPY_PADDING_MM}mm 16mm; overflow: hidden; break-inside: avoid; }
  .copy + .copy { border-top: .3mm dashed #777; }
  .copy .letterhead { margin-bottom: 3mm; padding-bottom: 2mm; }
  .copy .crest, .copy .crest img { width: 18mm; }
  .copy .crest img { height: 18mm; }
  .copy .who h1 { font-size: 14pt; }
  .letter.letter p, .copy .body ul, .copy .body table { margin-bottom: 1.5mm; }
  .letter.letter .who p, .letter.letter .signature p { margin-bottom: 0; }
  .copy .signature { margin-top: 2mm; }`;
  }
  const { mode, topMarginMm } = options.letterhead ?? DEFAULT_LETTERHEAD;
  // Only the first sheet is pre-printed; later ones are plain paper.
  const first = mode === "preprinted" ? ` @page :first { margin-top: ${topMarginMm}mm; }` : "";
  return `@page { size: A4; margin: 14mm 18mm 16mm; }${first}
  body { font-size: 11.5pt; line-height: 1.45; }`;
}

export function letterStyles(primaryColor: string | null | undefined, options: LetterOptions = {}): string {
  const { ink, wash } = brandPalette(primaryColor);
  return `
  body { padding: 0; }
  .letter p { margin: 0 0 3mm; orphans: 2; widows: 2; overflow-wrap: anywhere; }
  .letterhead { display: flex; align-items: center; gap: 4mm; padding-bottom: 3mm; margin-bottom: 6mm; border-bottom: 1.2mm solid ${ink}; }
  .crest { width: 26mm; flex: none; }
  .crest img { display: block; width: 26mm; height: 26mm; object-fit: contain; }
  .who { flex: 1; min-width: 0; text-align: center; }
  .who h1 { margin: 0 0 1mm; font-size: 18pt; line-height: 1.15; text-transform: uppercase; color: ${ink}; overflow-wrap: anywhere; }
  .letter .who p { margin: 0; font-size: 9.5pt; line-height: 1.4; }
  .letter .who .motto { font-style: italic; color: ${ink}; }
  .letter .date { text-align: right; }
  .letter h2 { margin: 2mm 0 4mm; font-size: 12pt; text-align: center; text-transform: uppercase; text-decoration: underline; break-after: avoid; overflow-wrap: anywhere; }
  .body ul { margin: 0 0 3mm; padding-left: 7mm; }
  .body li { margin-bottom: 1mm; break-inside: avoid; overflow-wrap: anywhere; }
  .body table { width: 100%; margin: 0 0 4mm; table-layout: fixed; }
  .body tr { break-inside: avoid; }
  .body td { border: .3mm solid #555; padding: 1.5mm 2.5mm; vertical-align: top; overflow-wrap: anywhere; }
  .body tr:first-child td { background: ${wash}; }
  .signature { margin-top: 6mm; break-inside: avoid; }
  .signature .line { width: 65mm; height: 14mm; margin-bottom: 2mm; border-bottom: .3mm solid #000; display: flex; align-items: flex-end; }
  .signature .line img { display: block; max-width: 60mm; max-height: 13.5mm; }
  .letter .signature p { margin: 0; }
  @media screen { .blank { background: #fde68a; } }
  ${pageRules(options)}
`;
}

/** A whole document for the preview frame, laid out as a sheet of A4. */
export function letterPreviewDocument(
  school: LetterheadSchool,
  letter: LetterContent,
  options: LetterOptions = {},
): string {
  // The frame has no @page, so the sheet's margins become padding.
  const top = options.letterhead?.mode === "preprinted" ? options.letterhead.topMarginMm : 14;
  const padding = effectiveLayout(options) === "two_up" ? "0" : `${top}mm 18mm 16mm`;
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><style>
  *, *::before, *::after { box-sizing: border-box; }
  html, body { margin: 0; background: #fff; }
  body { font-family: "DM Sans", "Segoe UI", Arial, Helvetica, sans-serif; color: #000; }
  table { border-collapse: collapse; }
  img { max-width: 100%; }
${letterStyles(school.primary_color, options)}
  body { padding: ${padding}; }
</style></head><body>${renderLetter(school, letter, options)}</body></html>`;
}
