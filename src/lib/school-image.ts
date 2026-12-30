/**
 * Logos and signatures are usually cut-outs on a transparent background. JPEG
 * has no transparency, so saving one as JPEG paints the background black and it
 * prints on the report card as a black box. Only a photo that was already a
 * JPEG stays one; everything else is kept as PNG.
 */
export function schoolImageFormat(inputType: string): { type: "image/png" | "image/jpeg"; ext: "png" | "jpg" } {
  return inputType === "image/jpeg" ? { type: "image/jpeg", ext: "jpg" } : { type: "image/png", ext: "png" };
}
