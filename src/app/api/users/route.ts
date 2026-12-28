import { NextRequest, NextResponse } from "next/server";
import {
  apiSuccess,
  apiError,
  handleApiError,
  validateRequiredFields,
  requireUserWithSchool,
  assertSchoolScopeOrDeny,
  assertUserRoleOrDeny,
  createServiceRoleClientOrThrow,
} from "@/lib/api-utils";
import { createManagedUserAccount, createSupabaseAdminClient } from "@/lib/server/user-provisioning";
import { logger } from "@/lib/logger";
import { PASSWORD_POLICY_MESSAGE } from "@/lib/password-policy";
import { officeLoginLimit, UNCOUNTED_LOGIN_ROLES } from "@/lib/billing/plan-access";

const VALID_ROLES = [
  "school_admin",
  "headmaster",
  "admin",
  "dean_of_studies",
  "bursar",
  "teacher",
  "secretary",
  "dorm_master",
  "parent",
];
const USER_ADMIN_ROLES = ["super_admin", "school_admin", "admin", "headmaster"];
const USER_CREATE_ROLES = ["school_admin", "super_admin", "headmaster"];
const PLATFORM_ONLY_TARGET_ROLES = ["super_admin"];
const HEADMASTER_RESTRICTED_TARGET_ROLES = ["school_admin", "headmaster", "admin"];

interface AddUserRequest {
  schoolId: string;
  fullName: string;
  phone: string;
  password: string;
  role: string;
  email?: string;
}

export async function GET(request: NextRequest) {
  try {
    const config = checkServiceConfig();
    if (!config.ok) return config.response;
    const auth = await requireUserWithSchool(request);
    if (!auth.ok) return auth.response;

    const roleCheck = assertUserRoleOrDeny({
      userRole: auth.context.user.role,
      allowedRoles: USER_ADMIN_ROLES,
    });
    if (!roleCheck.ok) return roleCheck.response;

    const { searchParams } = request.nextUrl;
    const schoolId = searchParams.get("schoolId") || auth.context.schoolId;
    const role = searchParams.get("role");
    const requestedLimit = Number.parseInt(searchParams.get("limit") || "", 10);
    const limit = Number.isFinite(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 50;

    if (auth.context.user.role !== "super_admin") {
      const scope = assertSchoolScopeOrDeny({
        userSchoolId: auth.context.schoolId,
        requestedSchoolId: schoolId,
      });
      if (!scope.ok) return scope.response;
    }

    const supabase = createServiceRoleClientOrThrow();

    let query = supabase
      .from("users")
      .select("id, auth_id, full_name, phone, role, school_id, created_at")
      .eq("school_id", schoolId)
      .limit(limit);

    if (role && VALID_ROLES.includes(role)) {
      query = query.eq("role", role);
    }

    const { data: users, error } = await query;

    if (error) {
      logger.error("Failed to fetch users:", error);
      return apiError(error.message, 500);
    }

    return apiSuccess({ users: users || [] });
  } catch (error) {
    return handleApiError(error);
  }
}

function checkServiceConfig(): { ok: true } | { ok: false; response: NextResponse } {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return {
      ok: false,
      response: apiError(
        "Server configuration error: SUPABASE_SERVICE_ROLE_KEY is missing. Add it to your .env.local file (get it from Supabase Dashboard → Settings → API → service_role key).",
        500,
      ),
    };
  }
  return { ok: true };
}

export async function POST(request: NextRequest) {
  try {
    const config = checkServiceConfig();
    if (!config.ok) return config.response;
    const auth = await requireUserWithSchool(request);
    if (!auth.ok) return auth.response;

    const body: AddUserRequest = await request.json();
    const { schoolId, fullName, phone, password, role, email } = body;

    if (!USER_CREATE_ROLES.includes(auth.context.user.role)) {
      return apiError("Forbidden", 403);
    }

    const scope =
      auth.context.user.role === "super_admin"
        ? typeof schoolId === "string" && schoolId.length > 0
          ? { ok: true as const, schoolId }
          : {
              ok: false as const,
              response: apiError("School ID is required", 400),
            }
        : assertSchoolScopeOrDeny({
            userSchoolId: auth.context.schoolId,
            requestedSchoolId: schoolId,
          });

    if (!scope.ok) return scope.response;

    const validationError = validateRequiredFields(body as unknown as Record<string, unknown>, [
      "schoolId",
      "fullName",
      "phone",
      "password",
      "role",
    ]);
    if (validationError) {
      return apiError(validationError, 400);
    }

    if (auth.context.user.role !== "super_admin" && PLATFORM_ONLY_TARGET_ROLES.includes(role)) {
      return apiError("You cannot assign that role", 403);
    }
    if (!VALID_ROLES.includes(role)) return apiError("Invalid role", 400);
    if (auth.context.user.role === "headmaster" && HEADMASTER_RESTRICTED_TARGET_ROLES.includes(role)) {
      return apiError("You cannot assign that role", 403);
    }

    const supabaseAdmin = createSupabaseAdminClient();

    if (!UNCOUNTED_LOGIN_ROLES.includes(role)) {
      const { data: school } = await supabaseAdmin
        .from("schools")
        .select("subscription_plan, subscription_status, billing_mode, is_tester")
        .eq("id", scope.schoolId)
        .maybeSingle();
      const limit = officeLoginLimit(school);
      if (limit !== null) {
        const { count } = await supabaseAdmin
          .from("users")
          .select("id", { count: "exact", head: true })
          .eq("school_id", scope.schoolId)
          .not("role", "in", `(${UNCOUNTED_LOGIN_ROLES.join(",")})`)
          .neq("is_active", false);
        if ((count ?? 0) >= limit) {
          return apiError(
            `Your plan includes ${limit} office logins and all are in use. Upgrade to add more. Teachers are not counted.`,
            403,
          );
        }
      }
    }

    const account = await createManagedUserAccount({
      supabaseAdmin,
      fullName,
      phone,
      password,
      role,
      schoolId,
      email: email || null,
    });

    return apiSuccess({ userId: account.profileId }, "User added successfully");
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "This phone number already exists") {
        return apiError("This phone number already exists", 400);
      }
      if (error.message === PASSWORD_POLICY_MESSAGE) {
        return apiError(PASSWORD_POLICY_MESSAGE, 400);
      }
      if (error.message === "Invalid phone number") {
        return apiError("Invalid phone number", 400);
      }
      if (error.message === "Name must be at least 2 characters") {
        return apiError("Name must be at least 2 characters", 400);
      }
    }

    return handleApiError(error);
  }
}
