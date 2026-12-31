/**
 * A letter on A4: letterhead from the school's own details, the body, and a
 * signature block: a line to sign on, or the head teacher's signature image on
 * it when the caller passes one.
 *
 * The same markup and CSS feed the on-screen preview and the print window.
 */

import { brandPalette } from "@/lib/report-brand";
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

export function letterheadHtml(school: LetterheadSchool): string {
  const logo = clean(school.logo_url);
  const motto = clean(school.motto);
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
</div>
<div class="crest"></div>
</header>`;
}

export function renderLetter(school: LetterheadSchool, letter: LetterContent): string {
  const date = formatLetterDate(letter.date);
  const recipient = clean(letter.recipient);
  const title = clean(letter.title);
  const name = clean(letter.signatoryName);
  const role = clean(letter.signatoryTitle);
  const signature = clean(letter.signatureUrl);

  return `<article class="letter">
${letterheadHtml(school)}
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
}

export function letterStyles(primaryColor: string | null | undefined): string {
  const { ink, wash } = brandPalette(primaryColor);
  return `
  @page { size: A4; margin: 14mm 18mm 16mm; }
  body { padding: 0; font-size: 11.5pt; line-height: 1.45; }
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
`;
}

/** A whole document for the preview frame, laid out as a sheet of A4. */
export function letterPreviewDocument(school: LetterheadSchool, letter: LetterContent): string {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><style>
  *, *::before, *::after { box-sizing: border-box; }
  html, body { margin: 0; background: #fff; }
  body { font-family: "DM Sans", "Segoe UI", Arial, Helvetica, sans-serif; color: #000; }
  table { border-collapse: collapse; }
${letterStyles(school.primary_color)}
  body { padding: 14mm 18mm 16mm; }
</style></head><body>${renderLetter(school, letter)}</body></html>`;
}
