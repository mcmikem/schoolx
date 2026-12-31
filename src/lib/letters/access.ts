/**
 * Who may write letters on the school's letterhead.
 *
 * Deliberately a list of roles and not a RolePermissions flag, so no existing
 * role gains anything else. `admin` is the school administrator's other name.
 */

import { hasAnyRole } from "@/lib/roles";

export const LETTER_ROLES = ["headmaster", "school_admin", "admin", "secretary", "dean_of_studies"] as const;

/** Counts the primary role and every extra role the person holds. */
export function canWriteLetters(user: { role?: string | null; roles?: readonly string[] | null } | null): boolean {
  return !!user && hasAnyRole([user.role, ...(user.roles ?? [])], LETTER_ROLES);
}

/** Who may put the head teacher's signature image on a letter. */
export const SIGNING_ROLES = ["headmaster", "school_admin", "admin"] as const;

export function canUseSignature(user: { role?: string | null; roles?: readonly string[] | null } | null): boolean {
  return !!user && hasAnyRole([user.role, ...(user.roles ?? [])], SIGNING_ROLES);
}

/**
 * The signature image to print, or "" for an empty line. It takes the right
 * role, an uploaded signature and the writer asking for it.
 *
 * This limits what the screen offers. The image itself sits in a public bucket,
 * so it does not stop someone who has its address from copying it.
 */
export function signatureFor(
  user: Parameters<typeof canUseSignature>[0],
  school: { signature_headteacher_url?: string | null } | null,
  wanted: boolean,
): string {
  return wanted && canUseSignature(user) ? (school?.signature_headteacher_url ?? "") : "";
}
