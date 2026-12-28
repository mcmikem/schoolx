/**
 * The "create super admin" page and API are closed on a production server
 * unless whoever runs it sets ENABLE_SUPER_ADMIN_SETUP=true for the one-off
 * setup. Otherwise the first visitor to a fresh or restored database could
 * make themselves the platform owner.
 */
export function superAdminSetupAllowed(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.ENABLE_SUPER_ADMIN_SETUP === "true";
}
