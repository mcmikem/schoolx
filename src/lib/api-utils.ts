import * as Sentry from "@sentry/nextjs";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { User } from "@/types";
import { logger } from "@/lib/logger";
import { isDemoReadOnlyMethod, parseDemoSessionCookie } from "@/lib/server/demo-session";
import { canAccess, type RolePermissions, type UserRole } from "@/lib/roles";

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
  request_id?: string;
}

export function apiSuccess<T>(data: T, message?: string, status: number = 200): NextResponse<ApiResponse<T>> {
  return NextResponse.json(
    {
      success: true,
      data,
      message,
    },
    { status },
  );
}

export function apiError(error: string, status: number = 400, requestId?: string): NextResponse<ApiResponse> {
  const generatedRequestId = !requestId && status >= 500 ? newRequestId() : undefined;
  const correlationId = requestId || generatedRequestId;
  if (generatedRequestId) logger.error("[API Error]", { request_id: generatedRequestId, status });
  const safeError =
    status >= 500
      ? "We couldn't complete that request. Please try again. If it continues, contact support with this reference."
      : error;
  const response = NextResponse.json(
    {
      success: false,
      error: safeError,
      ...(correlationId ? { request_id: correlationId } : {}),
    },
    { status },
  );
  if (correlationId) response.headers.set("x-request-id", correlationId);
  return response;
}

function newRequestId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch {
    // Use the fallback below in runtimes without a usable Web Crypto API.
  }
  return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function handleApiError(error: unknown): NextResponse<ApiResponse> {
  const requestId = newRequestId();
  const errorType =
    error instanceof TypeError
      ? "TypeError"
      : error instanceof RangeError
        ? "RangeError"
        : error instanceof SyntaxError
          ? "SyntaxError"
          : error instanceof Error
            ? "Error"
            : "UnknownError";

  // Keep unexpected exception text out of client responses, logs, and Sentry:
  // database/provider errors can contain learner or account data. The request
  // reference and bounded type are enough to correlate operational evidence.
  Sentry.captureMessage("Unhandled API error", {
    level: "error",
    tags: { request_id: requestId, error_type: errorType },
  });
  logger.error("[Server Error]", {
    request_id: requestId,
    error_type: errorType,
    timestamp: new Date().toISOString(),
  });
  return apiError(
    "We couldn't complete that request. Please try again. If it continues, contact support with this reference.",
    500,
    requestId,
  );
}

export function validateRequiredFields(body: Record<string, unknown>, fields: string[]): string | null {
  for (const field of fields) {
    if (body[field] === undefined || body[field] === null || body[field] === "") {
      return `Missing required field: ${field}`;
    }
  }
  return null;
}

// Rate limiting — hybrid approach:
// Primary: Supabase `rate_limit` table (persists across serverless cold starts).
// Fallback: in-memory Map (used when Supabase is unavailable or misconfigured).
// The Supabase table should be created via migration if it doesn't exist yet;
// the in-memory fallback ensures nothing breaks during cold-start races.
const rateLimitMap = new Map<string, { count: number; resetTime: number }>();
let lastCleanup = Date.now();
const CLEANUP_INTERVAL = 60000;
const MAX_MAP_SIZE = 10000;

// Cloudflare sets cf-connecting-ip itself and overwrites what the caller sent.
// The first x-forwarded-for entry is whatever the caller typed, so it is only
// the fallback for hosts that have no such header.
export function clientIp(request: NextRequest): string {
  return (
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

async function rateLimitViaSupabase(
  key: string,
  limit: number,
  windowMs: number,
): Promise<{ success: boolean; remaining: number; resetTime: number } | null> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) return null;

  try {
    const sb = createClient(
      supabaseUrl,
      serviceKey,
      supabaseClientOptions({
        auth: { autoRefreshToken: false, persistSession: false },
      }),
    );

    // Test doubles and older self-hosted clients may not expose the new RPC.
    // Keep the previous table path as a compatibility fallback until the
    // migration is present everywhere.
    if (typeof (sb as unknown as { rpc?: unknown }).rpc !== "function") {
      const windowStart = new Date(Date.now() - windowMs);
      const { count, error } = await sb
        .from("rate_limit_log")
        .select("*", { count: "exact", head: true })
        .eq("key", key)
        .gte("created_at", windowStart.toISOString());
      if (error) return null;
      const hits = count ?? 0;
      if (hits >= limit) return { success: false, remaining: 0, resetTime: Date.now() + windowMs };
      await sb.from("rate_limit_log").insert({ key, created_at: new Date().toISOString() });
      return { success: true, remaining: limit - hits - 1, resetTime: Date.now() + windowMs };
    }

    const { data, error } = await sb.rpc("check_rate_limit", {
      p_key: key,
      p_limit: limit,
      p_window_ms: windowMs,
    });
    if (error || !Array.isArray(data) || !data[0]) return null;
    const result = data[0] as { allowed: boolean; remaining: number; reset_at: string };

    return {
      success: Boolean(result.allowed),
      remaining: Math.max(0, Number(result.remaining) || 0),
      resetTime: result.reset_at ? new Date(result.reset_at).getTime() : Date.now() + windowMs,
    };
  } catch (err) {
    logger.error("[RateLimit] Supabase fallback error:", err);
    return null; // fall back to in-memory
  }
}

function rateLimitInMemory(
  key: string,
  limit: number,
  windowMs: number,
): { success: boolean; remaining: number; resetTime: number } {
  const now = Date.now();

  if (rateLimitMap.size > MAX_MAP_SIZE || now - lastCleanup > CLEANUP_INTERVAL) {
    for (const [k, v] of rateLimitMap) {
      if (now > v.resetTime) rateLimitMap.delete(k);
    }
    lastCleanup = now;
  }

  if (rateLimitMap.size >= MAX_MAP_SIZE) {
    return { success: false, remaining: 0, resetTime: now + windowMs };
  }

  const record = rateLimitMap.get(key);
  if (!record || now > record.resetTime) {
    rateLimitMap.set(key, { count: 1, resetTime: now + windowMs });
    return { success: true, remaining: limit - 1, resetTime: now + windowMs };
  }

  if (record.count >= limit) {
    return { success: false, remaining: 0, resetTime: record.resetTime };
  }

  record.count++;
  return { success: true, remaining: limit - record.count, resetTime: record.resetTime };
}

export async function rateLimitAsync(
  request: NextRequest,
  limit: number = 100,
  windowMs: number = 60000,
  // Count against something other than the caller's address, e.g. a phone.
  subject?: string,
): Promise<{ success: boolean; remaining: number; resetTime: number }> {
  const key = `rl:${subject ?? clientIp(request)}`;

  const supabaseResult = await rateLimitViaSupabase(key, limit, windowMs);
  if (supabaseResult !== null) return supabaseResult;

  return rateLimitInMemory(key, limit, windowMs);
}

export function rateLimit(
  request: NextRequest,
  limit: number = 100,
  windowMs: number = 60000,
): { success: boolean; remaining: number; resetTime: number } {
  const key = `rate_limit:${clientIp(request)}`;
  const now = Date.now();

  // Periodic cleanup of expired entries to prevent memory leak
  if (rateLimitMap.size > MAX_MAP_SIZE || now - lastCleanup > CLEANUP_INTERVAL) {
    Array.from(rateLimitMap.entries()).forEach(([k, v]) => {
      if (now > v.resetTime) rateLimitMap.delete(k);
    });
    lastCleanup = now;
  }

  // Don't allow new entries if map is too large
  if (rateLimitMap.size >= MAX_MAP_SIZE) {
    return { success: false, remaining: 0, resetTime: now + windowMs };
  }

  const record = rateLimitMap.get(key);

  if (!record || now > record.resetTime) {
    rateLimitMap.set(key, { count: 1, resetTime: now + windowMs });
    return { success: true, remaining: limit - 1, resetTime: now + windowMs };
  }

  if (record.count >= limit) {
    return { success: false, remaining: 0, resetTime: record.resetTime };
  }

  record.count++;
  return {
    success: true,
    remaining: limit - record.count,
    resetTime: record.resetTime,
  };
}

export function withRateLimit(
  handler: (request: NextRequest) => Promise<NextResponse>,
  limit: number = 100,
  windowMs: number = 60000,
): (request: NextRequest) => Promise<NextResponse> {
  return async (request: NextRequest): Promise<NextResponse> => {
    const { success, remaining, resetTime } = await rateLimitAsync(request, limit, windowMs);

    if (!success) {
      return NextResponse.json(
        {
          success: false,
          error: "Rate limit exceeded. Please try again later.",
        },
        {
          status: 429,
          headers: {
            "X-RateLimit-Limit": limit.toString(),
            "X-RateLimit-Remaining": "0",
            "X-RateLimit-Reset": Math.ceil(resetTime / 1000).toString(),
          },
        },
      );
    }

    const response = await handler(request);
    response.headers.set("X-RateLimit-Limit", limit.toString());
    response.headers.set("X-RateLimit-Remaining", remaining.toString());
    response.headers.set("X-RateLimit-Reset", Math.ceil(resetTime / 1000).toString());
    return response;
  };
}

// CSRF Protection — session-backed for API routes.
// The proxy (src/proxy.ts) issues a csrf-token cookie on GET requests.
// For non-GET API requests we accept either:
// 1) a same-origin browser request (`Origin` / `Sec-Fetch-Site`), or
// 2) an explicit x-csrf-token header matching the csrf-token cookie.
// This protects cookie-authenticated APIs without forcing every existing
// same-origin fetch call to manually copy the token header.
export function validateCSRFToken(request: NextRequest): boolean {
  const cookie = request.cookies.get("csrf-token")?.value;
  const origin = request.headers.get("origin");
  const secFetchSite = request.headers.get("sec-fetch-site");
  const requestOrigin = request.nextUrl.origin;

  if (origin && origin === requestOrigin) {
    return true;
  }

  if (secFetchSite && ["same-origin", "same-site"].includes(secFetchSite)) {
    return true;
  }

  if (!cookie) {
    return false;
  }

  const token = request.headers.get("x-csrf-token");
  return token === cookie;
}

function requireSameOriginWriteOrDeny(request: NextRequest): { ok: true } | { ok: false; response: NextResponse } {
  if (request.method === "GET" || request.method === "HEAD" || request.method === "OPTIONS") {
    return { ok: true };
  }

  // Bearer-token (non-cookie) clients are not vulnerable to CSRF.
  const authHeader = request.headers.get("authorization");
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    return { ok: true };
  }

  if (!validateCSRFToken(request)) {
    return {
      ok: false,
      response: NextResponse.json({ success: false, error: "Invalid CSRF token" }, { status: 403 }),
    };
  }

  return { ok: true };
}

export function withCSRFProtection(handler: (request: NextRequest) => Promise<NextResponse>) {
  return async (request: NextRequest): Promise<NextResponse> => {
    if (request.method !== "GET" && !validateCSRFToken(request)) {
      return NextResponse.json({ success: false, error: "Invalid CSRF token" }, { status: 403 });
    }
    return handler(request);
  };
}

// Combined middleware
export function withSecurity(
  handler: (request: NextRequest) => Promise<NextResponse>,
  options: {
    rateLimit?: { limit: number; windowMs: number };
    csrf?: boolean;
  } = {},
) {
  let securedHandler = handler;

  if (options.csrf) {
    securedHandler = withCSRFProtection(securedHandler);
  }

  if (options.rateLimit) {
    securedHandler = withRateLimit(securedHandler, options.rateLimit.limit, options.rateLimit.windowMs);
  }

  return securedHandler;
}

/**
 * A demo session has no Supabase session, so getUser() cannot resolve it and
 * every API route answers 401. The proxy already trusts the demo cookie, so
 * the API layer has to trust it too -- otherwise the pages that fetch through
 * an API route (the attendance report, for one) show errors in demo mode while
 * working fine for a signed-in user.
 *
 * Only reachable in development: DEMO_MODE_ENABLED requires
 * NODE_ENV === "development" and the dev routes flag.
 */
const DEMO_KEY = "skoolmate_demo_v1";
function readDemoIdentity(request: NextRequest) {
  const enabled = process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_ENABLE_DEV_TEST_ROUTES === "true";
  return parseDemoSessionCookie(request.cookies.get(DEMO_KEY)?.value, enabled);
}

export interface AuthenticatedUserContext {
  authUserId: string;
}

export async function requireAuthenticatedUser(
  request: NextRequest,
): Promise<{ ok: true; context: AuthenticatedUserContext } | { ok: false; response: NextResponse }> {
  const csrfCheck = requireSameOriginWriteOrDeny(request);
  if (!csrfCheck.ok) return csrfCheck;

  // A demo session is not a Supabase session, so getUser() cannot resolve it.
  // It is read-only and pinned to the fixed demo tenant by parseDemoSessionCookie.
  const demo = readDemoIdentity(request);
  if (demo) {
    if (!isDemoReadOnlyMethod(request.method)) {
      return {
        ok: false,
        response: NextResponse.json({ success: false, error: "Demo mode is read-only" }, { status: 403 }),
      };
    }
    return { ok: true, context: { authUserId: demo.userId } };
  }

  // Bearer token auth (for standalone scanner clients that cannot rely on
  // cookies, e.g. old iPad WebViews). The token comes from /api/auth/signin.
  // Accept the token from the Authorization header OR from the JSON body
  // (body.token / body.accessToken) as a fallback for clients that cannot
  // set custom headers reliably.
  let bearerToken = "";
  const authHeader = request.headers.get("authorization");
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    bearerToken = authHeader.slice(7).trim();
  }
  if (!bearerToken) {
    try {
      const cloned = request.clone();
      const body = await cloned.json().catch(() => ({}));
      bearerToken = String(body?.token || body?.accessToken || body?.access_token || "").trim();
    } catch (e) {
      bearerToken = "";
    }
  }
  if (bearerToken) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
    const sb = createClient(url, key, { auth: { persistSession: false } });
    const { data, error } = await sb.auth.getUser(bearerToken);
    if (!error && data?.user?.id) {
      return { ok: true, context: { authUserId: data.user.id } };
    }
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();

  if (error || !data.user) {
    return {
      ok: false,
      response: NextResponse.json({ success: false, error: "Authentication required" }, { status: 401 }),
    };
  }

  return {
    ok: true,
    context: {
      authUserId: data.user.id,
    },
  };
}

export interface UserWithSchoolContext extends AuthenticatedUserContext {
  user: User;
  schoolId: string | null;
  isDemo?: boolean;
}

type ServiceRoleClient = ReturnType<typeof createClient>;

export async function requireUserWithSchool(
  request: NextRequest,
): Promise<{ ok: true; context: UserWithSchoolContext } | { ok: false; response: NextResponse }> {
  const auth = await requireAuthenticatedUser(request);
  if (!auth.ok) return auth;

  // A demo user has no row in users -- there is no auth user to attach one
  // to. The identity comes from the demo cookie, so build the context from
  // that rather than failing with "User profile not found" and leaving the
  // page broken for whoever is previewing the app.
  const demoIdentity = readDemoIdentity(request);
  if (demoIdentity && auth.context.authUserId === demoIdentity.userId) {
    return {
      ok: true,
      context: {
        authUserId: demoIdentity.userId,
        user: {
          id: demoIdentity.userId,
          auth_id: demoIdentity.userId,
          school_id: demoIdentity.schoolId,
          full_name: demoIdentity.name,
          role: demoIdentity.role,
          is_active: true,
        } as User,
        schoolId: demoIdentity.schoolId,
        isDemo: true,
      },
    };
  }

  const supabase = await createSupabaseServerClient();
  const { data: userRow, error } = await supabase
    .from("users")
    .select("*")
    .eq("auth_id", auth.context.authUserId)
    .maybeSingle();

  if (error || !userRow) {
    return {
      ok: false,
      response: NextResponse.json({ success: false, error: "User profile not found" }, { status: 403 }),
    };
  }

  return {
    ok: true,
    context: {
      authUserId: auth.context.authUserId,
      user: userRow as User,
      schoolId: ((userRow as Record<string, unknown>).school_id as string | null) ?? null,
    },
  };
}

export function assertSchoolScopeOrDeny(params: {
  userSchoolId: string | null;
  requestedSchoolId: unknown;
}): { ok: true; schoolId: string } | { ok: false; response: NextResponse } {
  const { userSchoolId, requestedSchoolId } = params;

  if (!userSchoolId) {
    return {
      ok: false,
      response: NextResponse.json({ success: false, error: "School context required" }, { status: 403 }),
    };
  }

  if (typeof requestedSchoolId !== "string" || requestedSchoolId.length === 0) {
    return {
      ok: false,
      response: NextResponse.json({ success: false, error: "School ID is required" }, { status: 400 }),
    };
  }

  if (requestedSchoolId !== userSchoolId) {
    return {
      ok: false,
      response: NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 }),
    };
  }

  return { ok: true, schoolId: requestedSchoolId };
}

export function assertUserRoleOrDeny(params: {
  userRole: string;
  allowedRoles: string[];
}): { ok: true } | { ok: false; response: NextResponse } {
  const { userRole, allowedRoles } = params;

  if (!allowedRoles.includes(userRole)) {
    return {
      ok: false,
      response: NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 }),
    };
  }

  return { ok: true };
}

export function assertUserPermissionOrDeny(params: {
  userRole: string;
  permission: keyof RolePermissions;
}): { ok: true } | { ok: false; response: NextResponse } {
  const allowed = hasUserPermission(params);
  if (!allowed) {
    return {
      ok: false,
      response: NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 }),
    };
  }

  return { ok: true };
}

export function hasUserPermission(params: { userRole: string; permission: keyof RolePermissions }): boolean {
  const { userRole, permission } = params;
  return canAccess(userRole as UserRole, permission);
}

export function hasApiAccess(params: {
  userRole: string;
  permission?: keyof RolePermissions;
  allowedRoles?: string[];
}): boolean {
  const { userRole, permission, allowedRoles } = params;

  if (permission && !hasUserPermission({ userRole, permission })) {
    return false;
  }

  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(userRole)) {
    return false;
  }

  return true;
}

export function assertApiAccessOrDeny(params: {
  userRole: string;
  permission?: keyof RolePermissions;
  allowedRoles?: string[];
}): { ok: true } | { ok: false; response: NextResponse } {
  if (!hasApiAccess(params)) {
    return {
      ok: false,
      response: NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 }),
    };
  }

  return { ok: true };
}

export function requireDevelopmentRouteOrDeny():
  | {
      ok: true;
    }
  | {
      ok: false;
      response: NextResponse;
    } {
  const isDevelopment = process.env.NODE_ENV === "development";
  const isExplicitlyEnabled = process.env.ENABLE_DEV_TEST_ROUTES === "true";

  if (!isDevelopment || !isExplicitlyEnabled) {
    return {
      ok: false,
      response: NextResponse.json({ success: false, error: "Not found" }, { status: 404 }),
    };
  }

  return { ok: true };
}

export function requireCronSecretOrDeny(request: NextRequest): { ok: true } | { ok: false; response: NextResponse } {
  const expected = process.env.CRON_SECRET;
  if (!expected) {
    return {
      ok: false,
      response: NextResponse.json({ success: false, error: "Server configuration error" }, { status: 500 }),
    };
  }

  // Vercel Cron authenticates with `Authorization: Bearer ${CRON_SECRET}`;
  // our own internal callers (e.g. /api/term-end) send `x-cron-secret`.
  const authorization = request.headers.get("authorization") || "";
  const bearer = authorization.replace(/^bearer\s+/i, "");
  const provided = request.headers.get("x-cron-secret") || bearer || "";

  if (provided !== expected) {
    return {
      ok: false,
      response: NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 }),
    };
  }

  return { ok: true };
}

import { createFetchWithTimeout, supabaseClientOptions, SUPABASE_DEFAULT_TIMEOUT_MS } from "@/lib/supabase-client";
export { createFetchWithTimeout, supabaseClientOptions, SUPABASE_DEFAULT_TIMEOUT_MS };

export function createServiceRoleClientOrThrow() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseServiceKey) {
    throw new Error("Service role client is not configured");
  }

  return createClient(supabaseUrl, supabaseServiceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    global: {
      fetch: createFetchWithTimeout(30000),
    },
  });
}

export async function requireExistingSchoolOrDeny(params: {
  supabase: any;
  schoolId: unknown;
}): Promise<{ ok: true; schoolId: string; school: Record<string, unknown> } | { ok: false; response: NextResponse }> {
  const { supabase, schoolId } = params;

  if (typeof schoolId !== "string" || schoolId.length === 0) {
    return {
      ok: false,
      response: NextResponse.json({ success: false, error: "School ID is required" }, { status: 400 }),
    };
  }

  const { data: school, error } = await supabase
    .from("schools")
    .select("id, name, school_code, subscription_status")
    .eq("id", schoolId)
    .maybeSingle();

  if (error || !school) {
    return {
      ok: false,
      response: NextResponse.json({ success: false, error: "School not found" }, { status: 404 }),
    };
  }

  return {
    ok: true,
    schoolId,
    school: school as Record<string, unknown>,
  };
}
