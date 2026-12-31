/** A school's choices about the top of its letters, kept in `school_settings`. */

export const LETTERHEAD_KEY = "letterhead_v1";

export interface LetterheadSettings {
  /** `app` draws the letterhead; `preprinted` leaves room for the printed one. */
  mode: "app" | "preprinted";
  /** Pre-printed paper only: from the top edge of the sheet to the first line. */
  topMarginMm: number;
  showMotto: boolean;
  /** Such as a registration number. */
  extraLine: string;
}

export const DEFAULT_LETTERHEAD: LetterheadSettings = {
  mode: "app",
  topMarginMm: 45,
  showMotto: true,
  extraLine: "",
};

export const MIN_TOP_MM = 15;
export const MAX_TOP_MM = 120;

/** Whatever was stored, turned into settings that are safe to print with. */
export function normalizeLetterhead(input: unknown): LetterheadSettings {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const top = Number(raw.topMarginMm);
  return {
    mode: raw.mode === "preprinted" ? "preprinted" : "app",
    topMarginMm:
      Number.isFinite(top) && top > 0
        ? Math.min(MAX_TOP_MM, Math.max(MIN_TOP_MM, Math.round(top)))
        : DEFAULT_LETTERHEAD.topMarginMm,
    showMotto: raw.showMotto !== false,
    extraLine: typeof raw.extraLine === "string" ? raw.extraLine.slice(0, 120) : "",
  };
}
