import { NextRequest } from "next/server";
import {
  apiSuccess,
  apiError,
  requireUserWithSchool,
  assertUserRoleOrDeny,
  createServiceRoleClientOrThrow,
} from "@/lib/api-utils";
import { findUnusedFiles, removeFiles } from "@/lib/storage-cleanup";

const ALLOWED = ["super_admin", "school_admin", "admin", "headmaster"];

export async function POST(request: NextRequest) {
  try {
    const auth = await requireUserWithSchool(request);
    if (!auth.ok) return auth.response;
    const roleCheck = assertUserRoleOrDeny({ userRole: auth.context.user.role, allowedRoles: ALLOWED });
    if (!roleCheck.ok) return roleCheck.response;
    if (!auth.context.schoolId) return apiError("School context required", 403);

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const dryRun = body?.dryRun !== false;
    const schoolId = auth.context.schoolId;

    const admin = createServiceRoleClientOrThrow();

    const orphaned = await findUnusedFiles(admin, schoolId);
    if (!dryRun) await removeFiles(admin, orphaned);

    return apiSuccess(
      { dryRun, orphanedCount: orphaned.length, orphaned: dryRun ? orphaned : undefined },
      dryRun ? "Dry run complete" : "Cleanup complete",
    );
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Cleanup failed", 500);
  }
}
