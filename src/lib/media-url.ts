/**
 * Pupil photos, staff photos and signatures are loaded through `/api/media/`,
 * which reads the file with the viewer's own login. Rows keep whatever URL was
 * stored at upload time; call `mediaUrl` where the image is displayed or
 * printed, never on a value that will be saved back.
 */

export const PHOTO_BUCKET = "student-photos";
export const SIGNATURE_BUCKET = "school-signatures";
/** Where signatures were uploaded before they had a bucket of their own. */
export const LEGACY_SIGNATURE_BUCKET = "school-logos";

const SIGNATURE_NAME =
  /^(?:signature-[0-9a-f-]{36}-(?:headteacher|class_teacher)|[0-9a-f-]{36}-signature_(?:headteacher|class_teacher))\.[a-z0-9]+$/i;

const STORAGE_URL = /\/storage\/v1\/object\/(?:public|sign)\/([^/?#]+)\/([^?#]+)(?:\?([^#]*))?/;

export function isSignatureName(name: string): boolean {
  return SIGNATURE_NAME.test(name);
}

/**
 * The URL to put in `src`. Anything that is not a stored photo or signature
 * (logos, data: and blob: previews, other sites) is returned unchanged.
 */
export function mediaUrl(stored: string | null | undefined): string {
  if (!stored) return "";
  const match = STORAGE_URL.exec(stored);
  if (!match) return stored;
  const [, bucket, rawPath, query] = match;

  let path: string;
  try {
    path = decodeURIComponent(rawPath);
  } catch {
    return stored;
  }

  let target: string;
  if (bucket === PHOTO_BUCKET || bucket === SIGNATURE_BUCKET) target = bucket;
  else if (bucket === LEGACY_SIGNATURE_BUCKET && isSignatureName(path)) target = SIGNATURE_BUCKET;
  else return stored;

  const params = new URLSearchParams({ file: `${target}/${path}` });
  const version = new URLSearchParams(query).get("v");
  if (version) params.set("v", version);

  // Absolute, so it still resolves inside print windows and saved documents.
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return `${origin}/api/media/?${params.toString()}`;
}
