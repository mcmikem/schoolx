// ============================================================================
// 🔒 LOCKED DOWN — ROUTING MIDDLEWARE (DO NOT MODIFY WITHOUT APPROVAL)
// ============================================================================
// This file IS the middleware. Next.js 16 + Turbopack picks up src/proxy.ts.
// Deleting or badly defining it breaks ALL routing (every page returns 404).
//
// Last audited: 2026-05-12 | Bugs fixed: 3
// Known pitfalls:
//   - Do NOT create src/middleware.ts — it conflicts with src/proxy.ts
//   - All public paths must be in alwaysPublicPaths (login, register, auth/callback, etc.)
//   - Demo session validation must check DEMO_ALLOWED_ROLES allowlist
//   - Security headers (CSP) must allow local Supabase in dev mode
//   - CSRF tokens must be issued on every response (rotated on mutation requests)
//
// To modify: Run full test suite (lint + typecheck + regression + e2e)
// ============================================================================
import { logger } from "@/lib/logger";
import {
  getRequiredModuleForPath,
  getModuleDefinition,
  toLegacyModuleKey,
  isModuleInFeatureStage,
  isModuleInCoreBySize,
} from "@/lib/modules/catalog";
import { createMiddlewareClient } from "@/utils/supabase/middleware";
import { type NextRequest, NextResponse } from "next/server";
import { parseDemoSessionCookie } from "@/lib/server/demo-session";
import { needsDocumentsPack, planNeededFor } from "@/lib/billing/plan-access";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const isValidHttpUrl = (value: string) => {
  if (!value || value.includes("your-supabase-url")) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
};

const isValidAnonKey = (key: string) => {
  if (!key) return false;
  const sbPublishable = key.startsWith("sb_publishable_") && key.length > 20;
  const eyJ = key.startsWith("eyJ") && key.length > 50;
  return sbPublishable || eyJ;
};

const hasUsableSupabaseConfig = isValidHttpUrl(supabaseUrl) && isValidAnonKey(supabaseAnonKey);
const DEMO_KEY = "skoolmate_demo_v1";
const DEMO_MODE_ENABLED = process.env.NEXT_PUBLIC_ENABLE_DEV_TEST_ROUTES === "true";

function hasValidDemoSession(request: NextRequest) {
  return Boolean(parseDemoSessionCookie(request.cookies.get(DEMO_KEY)?.value, DEMO_MODE_ENABLED));
}

const alwaysPublicPaths = [
  "/login",
  "/register",
  "/demo-login",
  "/demo-student",
  // Static runtime assets (pdf.js / Tesseract workers, wasm, trained data).
  // Content-free binaries with no data in them; gates here would just break
  // loading them from inside an authenticated page.
  "/vendor",
  "/privacy",
  "/features",
  "/pricing",
  "/about",
  "/contact",
  "/terms",
  "/blog",
  "/demo",
  "/faq",
  "/design-demo",
  "/case-studies",
  "/auth/callback",
  "/forgot-password",
  "/reset-password",
  "/api/auth",
  "/api/demo-login",
  "/api/register",
  "/api/setup",
  "/api/schools",
  "/api/storage",
  "/api/health",
  "/api/payment/webhook",
  "/api/payment/paypal/webhook",
  "/api/payment/webhook/mobile-money",
  "/api/sms",
  "/api/schoolpay",
  "/_next",
  "/downloads",
  "/sw.js",
  "/manifest.json",
  "/offline.html",
  "/favicon.ico",
  "/resources/brochure",
  "/api/contact",
  "/api/marketers",
  "/api/client-error",
];

const SETUP_PATHS = ["/setup", "/setup-admin"];

const PUBLIC_FILE_PATTERN = /\.(?:svg|png|jpg|jpeg|webp|gif|ico|css|js|map|txt|xml|json|woff|woff2|ttf|eot|html)$/i;

function matchesPathPrefix(pathname: string, basePath: string) {
  return pathname === basePath || pathname.startsWith(`${basePath}/`);
}

/**
 * Whether the request carries a Supabase session cookie.
 *
 * The name is NOT always `sb-<project>-auth-token`. @supabase/ssr splits a
 * session across numbered chunks once it outgrows one cookie, producing
 * `sb-<project>-auth-token.0`, `.1` and so on. Matching only `endsWith(
 * "-auth-token")` therefore reported genuinely signed-in users as having no
 * session, and the fail-open guard below then redirected a valid login straight
 * back to /login?reason=session_expired.
 *
 * That is why it looked intermittent: a small session fits one cookie and
 * matches, a larger one is chunked and does not. And it never showed up in
 * development, because the dev bypass below short-circuits this check entirely.
 */
function hasAuthSessionCookie(request: NextRequest): boolean {
  const cookies = request.cookies.getAll();
  for (let i = 0; i < cookies.length; i++) {
    const name = cookies[i].name;
    if (!name.startsWith("sb-")) continue;
    // Single cookie, or any numbered chunk of a split one.
    if (name.endsWith("-auth-token") || /^sb-[^:]+-auth-token\.\d+$/.test(name)) {
      return true;
    }
  }
  return false;
}

function applySecurityHeaders(response: NextResponse) {
  response.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  response.headers.set("X-XSS-Protection", "0");
  const isProduction = process.env.NODE_ENV === "production";
  const imgSrc = isProduction ? "img-src 'self' data: blob: https:" : "img-src 'self' data: blob: https: http:";
  const scriptSrc = isProduction
    ? "script-src 'self' 'unsafe-inline' https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/ https://www.googletagmanager.com blob:"
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/ https://www.googletagmanager.com blob:";

  // Build connect-src dynamically to include local Supabase in development
  const connectSrcParts = [
    "'self'",
    "https://*.supabase.co",
    "wss://*.supabase.co",
    "https://*.supabase.in",
    "wss://*.supabase.in",
    "https://api.resend.com",
    "https://api.africastalking.com",
    "https://graph.facebook.com",
    "https://*.google.com",
    "https://*.gstatic.com",
    "https://*.ingest.sentry.io",
  ];
  if (!isProduction) {
    connectSrcParts.push("http://127.0.0.1:*", "http://localhost:*", "ws://127.0.0.1:*", "ws://localhost:*");
  }
  const connectSrc = `connect-src ${connectSrcParts.join(" ")}`;

  // Media (the short onboarding clips) is served from Supabase storage.
  const mediaSrcParts = ["'self'", "blob:", "https://*.supabase.co", "https://*.supabase.in"];
  const mediaSrc = `media-src ${mediaSrcParts.join(" ")}`;

  const cspDirectives = [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    imgSrc,
    connectSrc,
    "frame-src https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/",
    "worker-src 'self' blob:",
    mediaSrc,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  if (isProduction) {
    cspDirectives.push("upgrade-insecure-requests");
  }

  response.headers.set("Content-Security-Policy", cspDirectives.join("; "));
}

function setCSRFToken(response: NextResponse) {
  const array = new Uint8Array(32);
  crypto.getRandomValues(array);
  const token = Array.from(array, (byte) => byte.toString(16).padStart(2, "0")).join("");
  response.headers.set("x-csrf-token", token);
  response.cookies.set("csrf-token", token, {
    httpOnly: false,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24,
  });
}

function isMutationRequest(request: NextRequest): boolean {
  return !["GET", "HEAD", "OPTIONS"].includes(request.method);
}

function ensureCSRFToken(request: NextRequest, response: NextResponse): void {
  if (isMutationRequest(request)) {
    setCSRFToken(response);
  } else if (!request.cookies.get("csrf-token")) {
    setCSRFToken(response);
  }
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const normalizedPath = pathname.endsWith("/") && pathname.length > 1 ? pathname.slice(0, -1) : pathname;

  // Backward compatibility for stale cached clients that still use the old
  // "payments" fee tab URL. "payment-plans" is a live fees tab ("Paying in
  // Bits") and must not be bounced to billing.
  if (normalizedPath === "/dashboard/fees") {
    const tab = request.nextUrl.searchParams.get("tab");
    if (tab === "payments") {
      return NextResponse.redirect(new URL("/dashboard/billing", request.url));
    }
  }

  if (PUBLIC_FILE_PATTERN.test(pathname)) {
    return NextResponse.next({ request });
  }

  // The PWA's start_url. A live server cookie can resolve straight to the
  // remembered dashboard page. If that cookie expired while the Supabase
  // browser session remains valid in local storage, serve the small /start
  // bootstrap page so it can restore auth without flashing the login form.
  // Offline the service worker maps /start/ to the cached dashboard shell.
  if (normalizedPath === "/start") {
    const signedIn = hasAuthSessionCookie(request) || hasValidDemoSession(request);
    const lastPath = request.cookies.get("skoolmate_last_dashboard_path")?.value;
    // Only accept a path inside the authenticated dashboard. The cookie is a
    // convenience for the PWA launch target, never a general redirect URL.
    const safeLastPath =
      lastPath && /^\/dashboard(?:\/[a-zA-Z0-9._~-]+)*\/?$/.test(lastPath) ? lastPath : "/dashboard/";
    // A Supabase browser session can still be valid in local storage after its
    // initial server cookie expires. In that case let the lightweight /start
    // page restore the session before deciding whether login is needed; send a
    // login redirect here and the signed-in user sees the login form flash.
    const response = signedIn
      ? NextResponse.redirect(new URL(safeLastPath, request.url))
      : NextResponse.next({ request });
    applySecurityHeaders(response);
    ensureCSRFToken(request, response);
    return response;
  }

  const isPublicPath = pathname === "/" || alwaysPublicPaths.some((path) => matchesPathPrefix(pathname, path));

  const isSetupPath = SETUP_PATHS.some((path) => matchesPathPrefix(pathname, path));

  if (isPublicPath) {
    const response = NextResponse.next({ request });
    applySecurityHeaders(response);
    ensureCSRFToken(request, response);
    return response;
  }

  if (isSetupPath) {
    if (!supabaseUrl || !supabaseAnonKey) {
      return NextResponse.next({ request });
    }
    try {
      const checkClientResult = createMiddlewareClient(request, {
        supabaseUrl,
        supabaseKey: supabaseAnonKey,
      });
      if (!checkClientResult) {
        return NextResponse.next({ request });
      }
      const checkClient = checkClientResult.supabase;
      const { count, error } = await checkClient.from("schools").select("*", { count: "exact", head: true });
      if (error) {
        return NextResponse.next({ request });
      }
      if (count && count > 0) {
        const loginUrl = new URL("/login", request.url);
        loginUrl.searchParams.set("redirect", pathname);
        return NextResponse.redirect(loginUrl);
      }
    } catch {
      return NextResponse.next({ request });
    }
    const response = NextResponse.next({ request });
    applySecurityHeaders(response);
    return response;
  }

  if (hasValidDemoSession(request) && pathname.startsWith("/dashboard")) {
    const response = NextResponse.next({ request });
    applySecurityHeaders(response);
    return response;
  }

  // In local development, browser auth can live client-side while middleware
  // still sees stale/missing cookies. Avoid login bounce loops by letting
  // protected app shells hydrate on the client.
  if (
    process.env.NODE_ENV !== "production" &&
    (pathname.startsWith("/dashboard") ||
      pathname.startsWith("/super-admin") ||
      pathname.startsWith("/parent-portal") ||
      pathname.startsWith("/student-portal"))
  ) {
    const response = NextResponse.next({ request });
    applySecurityHeaders(response);
    ensureCSRFToken(request, response);
    return response;
  }

  if (process.env.NODE_ENV === "production" && !hasUsableSupabaseConfig) {
    if (!pathname.startsWith("/setup")) {
      return NextResponse.redirect(new URL("/setup", request.url));
    }
    return NextResponse.next({ request });
  }

  if (!hasUsableSupabaseConfig) {
    if (
      normalizedPath === "/login" ||
      normalizedPath === "/register" ||
      normalizedPath === "/" ||
      normalizedPath.startsWith("/setup")
    ) {
      const response = NextResponse.next({ request });
      applySecurityHeaders(response);
      return response;
    }

    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", normalizedPath);
    const response = NextResponse.redirect(loginUrl);
    applySecurityHeaders(response);
    return response;
  }

  const middlewareClient = createMiddlewareClient(request, {
    supabaseUrl,
    supabaseKey: supabaseAnonKey,
  });

  if (!middlewareClient) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }

  const { supabase, supabaseResponse } = middlewareClient;

  applySecurityHeaders(supabaseResponse);

  ensureCSRFToken(request, supabaseResponse);

  // No Supabase session cookie and no demo session => there is nothing to
  // verify. getUser() would have to round-trip to the (US-hosted) auth server
  // only to return "no session", and on a cold lambda that single call was the
  // largest slice of time-to-content on a logged-out page load. Short-circuit
  // it and answer from the cookie alone.
  if (!hasAuthSessionCookie(request)) {
    if (pathname.startsWith("/api/")) {
      supabaseResponse.headers.set("x-auth-status", "no-session-cookie");
      return supabaseResponse;
    }
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", pathname);
    loginUrl.searchParams.set("reason", "session_expired");
    return NextResponse.redirect(loginUrl);
  }

  const {
    data: { user: authUser },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError && userError.name !== "AuthSessionMissingError") {
    logger.error("Auth user error:", userError);
  }

  // If getUser() failed, the JWT might be expired but the refresh token
  // is still valid. Try refreshing before redirecting to login — this
  // prevents kicking users out on slow networks where token refresh is delayed.
  // Skip the extra round-trip when no auth cookie is present (logged-out
  // requests would otherwise pay for a doomed refresh on every hit).
  let verifiedUser = authUser;
  if (!verifiedUser && hasAuthSessionCookie(request)) {
    try {
      const { data: refreshData } = await supabase.auth.refreshSession();
      verifiedUser = refreshData.user;
    } catch {
      // Refresh failed — no valid session. Will redirect to login below.
    }
  }

  if (!verifiedUser) {
    // API routes handle their own auth. Let them through so they can return
    // proper JSON errors instead of getting redirected to the login HTML page.
    if (pathname.startsWith("/api/")) {
      supabaseResponse.headers.set("x-auth-status", "no-verified-user");
      return supabaseResponse;
    }

    // In some production edge cases, token validation can fail transiently
    // while auth cookies are still present. Failing open for app shells avoids
    // redirect loops; client auth guards still enforce access.
    if (
      hasAuthSessionCookie(request) &&
      (pathname.startsWith("/dashboard") ||
        pathname.startsWith("/super-admin") ||
        pathname.startsWith("/parent-portal") ||
        pathname.startsWith("/student-portal"))
    ) {
      supabaseResponse.headers.set("x-auth-status", "cookie-present-user-unverified");
      return supabaseResponse;
    }

    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", pathname);
    // Distinguish session expiry from other redirects so the login page can
    // show a helpful message instead of silently presenting the form.
    loginUrl.searchParams.set("reason", "session_expired");
    return NextResponse.redirect(loginUrl);
  }

  const { data: user } = await supabase
    .from("users")
    .select("is_active, role, school_id")
    .eq("auth_id", verifiedUser.id)
    .single();

  if (user && !user.is_active) {
    await supabase.auth.signOut();
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Account is inactive" }, { status: 403 });
    }
    const inactiveUrl = new URL("/login", request.url);
    inactiveUrl.searchParams.set("reason", "inactive");
    return NextResponse.redirect(inactiveUrl);
  }

  // API routes enforce their own auth/scope checks. Skip the schools +
  // entitlement module gate here so every API call doesn't pay for 1-2 extra
  // DB round-trips in middleware; pages still get the full gate below.
  if (pathname.startsWith("/api/")) {
    return supabaseResponse;
  }

  // Enforce module access: modular mode checks entitlements, full_suite checks feature_stage.
  const requiredModule = getRequiredModuleForPath(pathname);
  // Plan limits also cover screens that belong to no module, so ask about both.
  const limitedScreen = planNeededFor({ subscription_plan: "starter", subscription_status: "active" }, pathname);
  if ((requiredModule || limitedScreen) && user?.school_id) {
    try {
      const { data: schoolBilling, error: billingError } = await supabase
        .from("schools")
        .select("billing_mode, feature_stage, is_tester, school_size_band, subscription_plan, subscription_status")
        .eq("id", user.school_id)
        .maybeSingle();

      // If the schema is not available yet, fail open to avoid outages.
      const missingSchema = billingError && ["42P01", "42703"].includes((billingError as { code?: string }).code || "");

      const neededPlan = planNeededFor(schoolBilling, pathname);
      if (neededPlan) {
        const planUrl = new URL("/dashboard/no-access", request.url);
        planUrl.searchParams.set("reason", "plan");
        planUrl.searchParams.set("plan", neededPlan);
        return NextResponse.redirect(planUrl);
      }

      if (requiredModule && !missingSchema && schoolBilling && schoolBilling.is_tester !== true) {
        const moduleDef = getModuleDefinition(requiredModule);
        const freeAtThisSize =
          schoolBilling.billing_mode === "modular" &&
          isModuleInCoreBySize(schoolBilling.school_size_band, requiredModule);
        // Documents depends on the plan, not the feature stage: a paying Starter
        // school needs the pack, Growth and above have it.
        const documents = requiredModule === "documents";
        const includedDocuments = documents && !needsDocumentsPack(schoolBilling);
        if ((moduleDef && !moduleDef.is_billable) || freeAtThisSize || includedDocuments) {
          // Free or included — always accessible, skip entitlement check
        } else if (schoolBilling.billing_mode === "modular" || documents) {
          // Check both new unified key and legacy key for backward compat
          const legacyKey = toLegacyModuleKey(requiredModule);
          const moduleKeys = legacyKey ? [requiredModule, legacyKey] : [requiredModule];

          const { data: entitlement, error: entitlementError } = await supabase
            .from("school_module_entitlements")
            .select("status, ends_at")
            .eq("school_id", user.school_id)
            .in("module_key", moduleKeys)
            .maybeSingle();

          const entitlementMissingSchema =
            entitlementError && ["42P01", "42703"].includes((entitlementError as { code?: string }).code || "");

          if (!entitlementMissingSchema) {
            const isActiveState = entitlement?.status === "active" || entitlement?.status === "trial";
            const hasValidEndDate = !entitlement?.ends_at || new Date(entitlement.ends_at).getTime() > Date.now();

            if (!isActiveState || !hasValidEndDate) {
              // Letter writers often cannot open billing, so say why instead.
              if (documents) {
                const lockedUrl = new URL("/dashboard/no-access", request.url);
                lockedUrl.searchParams.set("reason", "feature");
                lockedUrl.searchParams.set("module", requiredModule);
                return NextResponse.redirect(lockedUrl);
              }
              const upgradeUrl = new URL("/dashboard/settings", request.url);
              upgradeUrl.searchParams.set("tab", "subscription");
              upgradeUrl.searchParams.set("module", requiredModule);
              upgradeUrl.searchParams.set("reason", "module_locked");
              return NextResponse.redirect(upgradeUrl);
            }
          }
        } else {
          // Full suite mode — check feature_stage
          const stage = (schoolBilling.feature_stage || "core") as import("@/lib/modules/catalog").FeatureStage;
          if (!isModuleInFeatureStage(stage, requiredModule)) {
            const upgradeUrl = new URL("/dashboard/no-access", request.url);
            upgradeUrl.searchParams.set("reason", "feature");
            upgradeUrl.searchParams.set("from", pathname);
            upgradeUrl.searchParams.set("module", requiredModule);
            return NextResponse.redirect(upgradeUrl);
          }
        }
      }
    } catch {
      // Ignore transient errors in module checks to avoid blocking valid sessions.
    }
  }

  return supabaseResponse;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
