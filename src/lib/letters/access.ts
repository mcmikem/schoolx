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
