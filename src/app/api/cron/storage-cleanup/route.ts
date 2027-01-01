import { NextRequest, NextResponse } from "next/server";
import { createServiceRoleClientOrThrow, handleApiError, requireCronSecretOrDeny } from "@/lib/api-utils";
import { findUnusedFiles, removeFiles } from "@/lib/storage-cleanup";
import { logger } from "@/lib/logger";

export async function GET(request: NextRequest) {
  const cron = requireCronSecretOrDeny(request);
  if (!cron.ok) return cron.response;

  try {
    const admin = createServiceRoleClientOrThrow();
    const { data: schools, error } = await admin.from("schools").select("id");
    if (error) throw new Error("Could not read schools");

    let deleted = 0;
    for (const school of (schools || []) as { id: string }[]) {
      const unused = await findUnusedFiles(admin, school.id);
      await removeFiles(admin, unused);
      deleted += unused.length;
    }

    logger.info(`[cron] storage cleanup deleted ${deleted} files`);
    return NextResponse.json({ ok: true, deleted });
  } catch (error) {
    return handleApiError(error);
  }
}
