import { NextRequest, NextResponse } from "next/server";
import { PLAN_TYPES } from "@/lib/subscription";
import { normalizePlanType } from "@/lib/payments/subscription-client";
import { createSupabaseAdminClient } from "@/lib/payments/utils";
import { subscriptionPaymentMethods } from "@/lib/payments/availability";
import { startSubscriptionMomo } from "@/lib/payments/subscription-momo";
import { BillingError, buildQuote } from "@/lib/billing/service";
import { requireUserWithSchool, assertUserRoleOrDeny, rateLimit } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { normalizeAuthPhone } from "@/lib/validation";
import { errorWithWhatsApp } from "@/lib/support-contact";

const BILLING_ROLES = ["super_admin", "school_admin", "admin", "headmaster", "bursar"];
const VALID_PLAN_TYPES = new Set<string>(PLAN_TYPES);

/** The billing screen only offers what can actually take money. */
export async function GET(request: NextRequest) {
  const auth = await requireUserWithSchool(request);
  if (!auth.ok) return auth.response;
  return NextResponse.json(subscriptionPaymentMethods());
}

export async function POST(request: NextRequest) {
  let plan = "";
  try {
    const { success: rlOk } = rateLimit(request, 10, 600_000);
    if (!rlOk) {
      return NextResponse.json({ error: "Too many payment requests. Try again later." }, { status: 429 });
    }

    const auth = await requireUserWithSchool(request);
    if (!auth.ok) return auth.response;
    const roleCheck = assertUserRoleOrDeny({ userRole: auth.context.user.role, allowedRoles: BILLING_ROLES });
    if (!roleCheck.ok) return roleCheck.response;
    const schoolId = auth.context.schoolId;
    if (!schoolId) return NextResponse.json({ error: "School not found" }, { status: 404 });

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const provider = body.provider;
    plan = normalizePlanType(String(body.plan || ""));
    if (provider !== "mtn" && provider !== "airtel") {
      return NextResponse.json({ error: "Choose MTN or Airtel Money" }, { status: 400 });
    }
    if (!VALID_PLAN_TYPES.has(plan)) return NextResponse.json({ error: "Invalid plan selected" }, { status: 400 });
    const phone = normalizeAuthPhone(String(body.phoneNumber || ""));
    if (!/^2567\d{8}$/.test(phone)) {
      return NextResponse.json({ error: "Enter a valid Ugandan mobile money number" }, { status: 400 });
    }

    const admin = createSupabaseAdminClient();
    // Charge exactly what the billing screen quoted.
    const built = await buildQuote(admin, {
      schoolId,
      action: body.action === "upgrade" ? "upgrade" : "renew",
      plan,
      cycle: body.cycle === "annual" ? "annual" : "term",
      promoCode: typeof body.promoCode === "string" ? body.promoCode : null,
    });
    if (built.quote.totalDue <= 0) {
      return NextResponse.json({ error: "There is nothing to pay for this plan" }, { status: 400 });
    }

    const started = await startSubscriptionMomo(admin, {
      schoolId,
      provider,
      phone,
      quote: built.quote,
      intent: built.intent,
      createdById: auth.context.user.id,
    });

    return NextResponse.json({
      success: true,
      reference: started.reference,
      amount: built.quote.totalDue,
      instructions:
        started.status === "unknown"
          ? "We are checking whether the request reached your phone. Do not pay again yet."
          : `Approve the ${provider === "mtn" ? "MTN MoMo" : "Airtel Money"} prompt on your phone.`,
    });
  } catch (error) {
    if (error instanceof BillingError && error.status < 500) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    logger.error("Mobile money payment error:", error);
    return errorWithWhatsApp(
      error instanceof BillingError ? error.message : "Failed to start the mobile money payment.",
      error instanceof BillingError ? error.status : 500,
      { plan },
    );
  }
}
