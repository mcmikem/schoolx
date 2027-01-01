import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Who may change an administrator's account (roles, password, removal).
 *
 * A headmaster runs the school but must not be able to take over or remove the
 * school administrator, and nobody below super admin touches an admin or super
 * admin. Every hat counts, not just the primary one. The database enforces the
 * same rule for direct writes (guard_admin_accounts).
 */
export async function mayManageAccount(
  admin: SupabaseClient,
  caller: { id: string; role: string },
  target: { id: string; role: string | null },
): Promise<boolean> {
  if (caller.id === target.id || caller.role === "super_admin") return true;

  const { data, error } = await admin.from("user_roles").select("user_id, role").in("user_id", [caller.id, target.id]);
  if (error) throw error;

  const hats = (id: string, primary: string | null) => [
    primary,
    ...(data ?? []).filter((row) => row.user_id === id).map((row) => String(row.role)),
  ];
  const targetRoles = hats(target.id, target.role);
  const callerRoles = hats(caller.id, caller.role);

  if (callerRoles.includes("super_admin")) return true;
  if (targetRoles.includes("super_admin") || targetRoles.includes("admin")) return false;
  if (targetRoles.includes("school_admin")) return callerRoles.some((r) => r === "school_admin" || r === "admin");
  return true;
}
