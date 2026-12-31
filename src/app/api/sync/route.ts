import { NextRequest } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  apiSuccess,
  apiError,
  handleApiError,
  withSecurity,
  requireUserWithSchool,
  assertSchoolScopeOrDeny,
  assertUserRoleOrDeny,
  supabaseClientOptions,
} from "@/lib/api-utils";
import type { Database } from "@/lib/supabase";
import { SYNC_VALID_TABLES, SYNC_MAX_ITEMS, isValidSyncData } from "@/lib/server/sync-validation";
import { stripLocalOnlySyncKeys, stripProtectedSyncUpdateKeys } from "@/lib/sync-payload";
import { buildAuditInsertRow } from "@/lib/server/audit-sync";
import { canAccessClass, isClassScopedRole } from "@/lib/server/class-scope";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

interface SyncItem {
  id: string;
  table: string;
  action: "create" | "update" | "delete";
  data: Record<string, unknown>;
}

const SOFT_DELETE_TABLES = new Set(["grades", "fee_payments", "fee_structure", "fee_adjustments"]);
const DIRECT_SCHOOL_TABLES = new Set([
  "students",
  "classes",
  "subjects",
  "fee_structure",
  "fee_adjustments",
  "messages",
  "events",
  "timetable",
  "homework",
  "behavior_logs",
  "student_promotions",
  "student_transfers",
]);
const OWNED_RELATION_TABLES = new Set(["attendance", "grades", "fee_payments"]);
// Offline queues for class-scoped roles may only carry their own teaching
// data. Everything else in SYNC_VALID_TABLES (students, classes, fee_structure,
// messages, …) is management data — and this route writes with the service
// role, so RLS never gets a chance to refuse it.
const SYNC_CLASS_SCOPED_TABLES = new Set(["attendance", "grades"]);
const SYNC_CLASS_SCOPED_ALLOWED_TABLES = new Set(["attendance", "grades", "audit_log"]);
// Money rows: the same roles as the database's can_manage_fees(). This route
// writes with the service role, so the database rules do not apply to it.
const SYNC_FEE_TABLES = new Set(["fee_payments", "fee_structure", "fee_adjustments"]);
const SYNC_FEE_ROLES = new Set(["super_admin", "school_admin", "admin", "headmaster", "bursar", "secretary"]);
const SYNC_ALLOWED_ROLES = [
  "super_admin",
  "school_admin",
  "admin",
  "headmaster",
  "dean_of_studies",
  "teacher",
  "bursar",
  "secretary",
  "dorm_master",
];

export async function resolveSchoolOwnership(params: {
  supabase: SupabaseClient<Database>;
  table: string;
  action: SyncItem["action"];
  data: Record<string, unknown>;
  schoolId: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const { supabase, table, action, data, schoolId } = params;

  if (DIRECT_SCHOOL_TABLES.has(table)) {
    if (action === "create") {
      return data.school_id === schoolId
        ? { ok: true }
        : { ok: false, error: `Forbidden: school scope mismatch for ${table}` };
    }

    const recordId = data.id;
    if (typeof recordId !== "string" || recordId.length === 0) {
      return { ok: false, error: `Missing id for ${action} on ${table}` };
    }

    const { data: existing, error } = await supabase.from(table).select("school_id").eq("id", recordId).maybeSingle();

    const existingRecord = existing as { school_id?: string | null } | null;
    const existingSchoolId = existingRecord?.school_id;

    if (error || !existingSchoolId || existingSchoolId !== schoolId) {
      return { ok: false, error: `Forbidden: school scope mismatch for ${table}` };
    }

    return { ok: true };
  }

  if (table === "audit_log") {
    // Append-only: replaying an audit event may only ever add a row. Updates and
    // deletes would let a client rewrite history.
    if (action !== "create") {
      return { ok: false, error: "Forbidden: audit_log is append-only" };
    }
    return data.school_id === schoolId
      ? { ok: true }
      : { ok: false, error: `Forbidden: school scope mismatch for ${table}` };
  }

  if (table === "attendance") {
    if (action === "create") {
      const classId = data.class_id;
      const studentId = data.student_id;
      let hasVerifiedOwner = false;

      if (typeof classId === "string") {
        const { data: classRow, error } = await supabase
          .from("classes")
          .select("school_id")
          .eq("id", classId)
          .maybeSingle();
        const classSchoolId = (classRow as { school_id?: string | null } | null)?.school_id;
        if (error || classSchoolId !== schoolId) {
          return { ok: false, error: "Forbidden: attendance class is outside school scope" };
        }
        hasVerifiedOwner = true;
      }

      if (typeof studentId === "string") {
        const { data: studentRow, error } = await supabase
          .from("students")
          .select("school_id")
          .eq("id", studentId)
          .maybeSingle();
        const studentSchoolId = (studentRow as { school_id?: string | null } | null)?.school_id;
        if (error || studentSchoolId !== schoolId) {
          return { ok: false, error: "Forbidden: attendance student is outside school scope" };
        }
        hasVerifiedOwner = true;
      }

      return hasVerifiedOwner
        ? { ok: true }
        : { ok: false, error: "Forbidden: attendance record is outside school scope" };
    }

    const recordId = data.id;
    if (typeof recordId !== "string" || recordId.length === 0) {
      return { ok: false, error: `Missing id for ${action} on attendance` };
    }

    const { data: existing } = await supabase
      .from("attendance")
      .select("student_id, class_id")
      .eq("id", recordId)
      .maybeSingle();

    if (!existing) {
      return { ok: false, error: "Forbidden: attendance record not found in school scope" };
    }

    return resolveSchoolOwnership({
      supabase,
      table: "attendance",
      action: "create",
      data: existing as Record<string, unknown>,
      schoolId,
    });
  }

  if (table === "grades") {
    if (action === "create") {
      const classId = data.class_id;
      const studentId = data.student_id;
      let hasVerifiedOwner = false;

      if (typeof classId === "string") {
        const { data: classRow, error } = await supabase
          .from("classes")
          .select("school_id")
          .eq("id", classId)
          .maybeSingle();
        const classSchoolId = (classRow as { school_id?: string | null } | null)?.school_id;
        if (error || classSchoolId !== schoolId) {
          return { ok: false, error: "Forbidden: grade class is outside school scope" };
        }
        hasVerifiedOwner = true;
      }

      if (typeof studentId === "string") {
        const { data: studentRow, error } = await supabase
          .from("students")
          .select("school_id")
          .eq("id", studentId)
          .maybeSingle();
        const studentSchoolId = (studentRow as { school_id?: string | null } | null)?.school_id;
        if (error || studentSchoolId !== schoolId) {
          return { ok: false, error: "Forbidden: grade student is outside school scope" };
        }
        hasVerifiedOwner = true;
      }

      return hasVerifiedOwner ? { ok: true } : { ok: false, error: "Forbidden: grade record is outside school scope" };
    }

    const recordId = data.id;
    if (typeof recordId !== "string" || recordId.length === 0) {
      return { ok: false, error: `Missing id for ${action} on grades` };
    }

    const { data: existing } = await supabase
      .from("grades")
      .select("student_id, class_id")
      .eq("id", recordId)
      .maybeSingle();

    if (!existing) {
      return { ok: false, error: "Forbidden: grade record not found in school scope" };
    }

    return resolveSchoolOwnership({
      supabase,
      table: "grades",
      action: "create",
      data: existing as Record<string, unknown>,
      schoolId,
    });
  }

  if (table === "fee_payments") {
    if (action === "create") {
      const studentId = data.student_id;
      if (typeof studentId !== "string") {
        return { ok: false, error: "Missing student_id for fee_payments create" };
      }

      const { data: studentRow } = await supabase
        .from("students")
        .select("school_id")
        .eq("id", studentId)
        .maybeSingle();

      const studentSchoolId = (studentRow as { school_id?: string | null } | null)?.school_id;

      return studentSchoolId === schoolId
        ? { ok: true }
        : { ok: false, error: "Forbidden: fee payment is outside school scope" };
    }

    const recordId = data.id;
    if (typeof recordId !== "string" || recordId.length === 0) {
      return { ok: false, error: `Missing id for ${action} on fee_payments` };
    }

    const { data: existing } = await supabase
      .from("fee_payments")
      .select("student_id")
      .eq("id", recordId)
      .maybeSingle();

    if (!existing) {
      return { ok: false, error: "Forbidden: fee payment not found in school scope" };
    }

    return resolveSchoolOwnership({
      supabase,
      table: "fee_payments",
      action: "create",
      data: existing as Record<string, unknown>,
      schoolId,
    });
  }

  return { ok: false, error: `Unsupported sync table: ${table}` };
}

async function handleSyncPost(request: NextRequest) {
  try {
    const body = await request.json();
    const items: SyncItem[] = body.items;
    const schoolId = body.schoolId as unknown;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return apiError("No sync items provided", 400);
    }

    if (items.length > SYNC_MAX_ITEMS) {
      return apiError("Too many items in a single sync request (max 100)", 400);
    }

    const auth = await requireUserWithSchool(request);
    if (!auth.ok) return auth.response;

    const roleCheck = assertUserRoleOrDeny({
      userRole: auth.context.user.role,
      allowedRoles: SYNC_ALLOWED_ROLES,
    });
    if (!roleCheck.ok) return roleCheck.response;

    const scope = assertSchoolScopeOrDeny({
      userSchoolId: auth.context.schoolId,
      requestedSchoolId: schoolId,
    });
    if (!scope.ok) return scope.response;

    // Use service role to support background sync for offline clients, but enforce tenancy checks below.
    const key = supabaseServiceKey;
    if (!key) return apiError("Server configuration error: SUPABASE_SERVICE_ROLE_KEY not set", 500);

    const supabase: SupabaseClient<Database> = createClient(
      supabaseUrl,
      key,
      supabaseClientOptions({
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }),
    );

    // Identity for any replayed audit row. Taken from the profile row that
    // requireUserWithSchool loaded, not from anything the client sent.
    const authProfile = auth.context.user as unknown as {
      id?: string;
      full_name?: string | null;
    };
    const authIdentity = {
      userId: typeof authProfile?.id === "string" ? authProfile.id : null,
      userName:
        typeof authProfile?.full_name === "string" && authProfile.full_name.length > 0 ? authProfile.full_name : null,
    };

    let successCount = 0;
    let failedCount = 0;
    const errors: string[] = [];

    for (const item of items) {
      try {
        if (!SYNC_VALID_TABLES.includes(item.table)) {
          failedCount++;
          errors.push(`Invalid table: ${item.table}`);
          continue;
        }

        if (!isValidSyncData(item.data)) {
          failedCount++;
          errors.push(`Invalid data for item ${item.id}`);
          continue;
        }

        const callerRole = auth.context.user.role;
        const callerId = auth.context.user.id;

        if (isClassScopedRole(callerRole) && !SYNC_CLASS_SCOPED_ALLOWED_TABLES.has(item.table)) {
          failedCount++;
          errors.push(`Not permitted for your role: ${item.table}`);
          continue;
        }

        if (isClassScopedRole(callerRole) && SYNC_CLASS_SCOPED_TABLES.has(item.table)) {
          const rowClass = item.data?.class_id;
          const allowed = await canAccessClass(
            supabase,
            callerRole,
            callerId,
            typeof rowClass === "string" ? rowClass : null,
          );
          if (!allowed) {
            failedCount++;
            errors.push(`You can only sync ${item.table} for classes you teach`);
            continue;
          }
        }

        if (SYNC_FEE_TABLES.has(item.table) && !SYNC_FEE_ROLES.has(callerRole)) {
          failedCount++;
          errors.push(`Not permitted for your role: ${item.table}`);
          continue;
        }

        // Basic tenancy enforcement: require school_id to match on all scoped tables.
        const ownership = await resolveSchoolOwnership({
          supabase,
          table: item.table,
          action: item.action,
          data: item.data,
          schoolId: scope.schoolId,
        });
        if (!ownership.ok) {
          failedCount++;
          errors.push(ownership.error);
          continue;
        }

        switch (item.action) {
          case "create": {
            if (item.table === "audit_log") {
              // Never insert the client's payload verbatim: this route runs on
              // the service role, so identity is rebuilt from the verified
              // session before the row is written.
              const auditRow = buildAuditInsertRow({
                data: item.data,
                schoolId: scope.schoolId,
                userId: authIdentity.userId,
                userName: authIdentity.userName,
              });
              if (!auditRow.ok) {
                failedCount++;
                errors.push(auditRow.error);
                break;
              }
              const auditQuery = supabase.from("audit_log");
              const { error } = auditRow.row.id
                ? await auditQuery.upsert(auditRow.row as never, { onConflict: "id", ignoreDuplicates: true })
                : await auditQuery.insert(auditRow.row as never);
              if (error) {
                failedCount++;
                errors.push("Create failed for audit_log");
              } else {
                successCount++;
              }
              break;
            }

            // Queued rows are stamped with local-only keys (updated_at, isDemo,
            // …) that most tables do not have. Sending them made PostgREST
            // reject the write with PGRST204, and the row retried until it was
            // parked. Client-generated ids make an upsert the safe replay: if
            // the first attempt committed but its response was lost, this
            // targets the same row instead of duplicating it.
            const createData = stripLocalOnlySyncKeys(item.data);
            const createQuery = supabase.from(item.table as any);
            const { error } = createData.id
              ? await createQuery.upsert(createData as never, { onConflict: "id" })
              : await createQuery.insert(createData as never);
            if (error) {
              failedCount++;
              errors.push(`Create failed for ${item.table}`);
            } else {
              successCount++;
            }
            break;
          }

          case "update": {
            const recordId = item.data.id as string;
            if (!recordId) {
              failedCount++;
              errors.push(`Missing id for update on ${item.table}`);
              continue;
            }
            const { id, ...updateData } = stripProtectedSyncUpdateKeys(item.data);
            if (Object.keys(updateData).length === 0) {
              failedCount++;
              errors.push(`No mutable fields supplied for ${item.table}`);
              continue;
            }
            const query = supabase
              .from(item.table as any)
              .update(updateData as never)
              .eq("id", recordId);
            const { error } = await query;
            if (error) {
              failedCount++;
              errors.push(`Update failed for ${item.table}`);
            } else {
              successCount++;
            }
            break;
          }

          case "delete": {
            const deleteId = item.data.id as string;
            if (!deleteId) {
              failedCount++;
              errors.push(`Missing id for delete on ${item.table}`);
              continue;
            }
            const query = supabase.from(item.table as any);
            const { error } = SOFT_DELETE_TABLES.has(item.table)
              ? await query.update({ deleted_at: new Date().toISOString() } as never).eq("id", deleteId)
              : await query.delete().eq("id", deleteId);
            if (error) {
              failedCount++;
              errors.push(`Delete failed for ${item.table}`);
            } else {
              successCount++;
            }
            break;
          }

          default:
            failedCount++;
            errors.push(`Unknown action: ${item.action}`);
        }
      } catch (err) {
        failedCount++;
        errors.push(`Unexpected error processing item ${item.id}`);
      }
    }

    return apiSuccess({
      success: successCount,
      failed: failedCount,
      errors: errors.length > 0 ? errors : undefined,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export const POST = withSecurity(handleSyncPost, {
  rateLimit: { limit: 10, windowMs: 60000 },
});
