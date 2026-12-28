import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/payments/utils";
import { settleSubscriptionMomo } from "@/lib/payments/subscription-momo";
import { requireUserWithSchool, assertUserRoleOrDeny } from "@/lib/api-utils";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

const BILLING_ROLES = ["super_admin", "school_admin", "admin", "headmaster", "bursar"];

export async function POST(request: NextRequest) {
  try {
    const auth = await requireUserWithSchool(request);
    if (!auth.ok) return auth.response;

    const roleCheck = assertUserRoleOrDeny({
      userRole: auth.context.user.role,
      allowedRoles: BILLING_ROLES,
    });
    if (!roleCheck.ok) return roleCheck.response;

    const body = await request.json();
    const { reference, provider } = body as {
      reference: string;
      provider: "paypal" | "mtn" | "airtel";
    };

    if (!reference || !provider) {
      return NextResponse.json({ error: "Missing required fields: reference, provider" }, { status: 400 });
    }

    if (provider === "mtn" || provider === "airtel") {
      // An empty school must not widen the lookup to every school.
      if (!auth.context.schoolId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      const status = await settleSubscriptionMomo(createSupabaseAdminClient(), reference, auth.context.schoolId);
      if (status === "not_found") return NextResponse.json({ error: "Payment not found" }, { status: 404 });
      return NextResponse.json({ success: status !== "failed", status });
    }

    return NextResponse.json({ error: "Verification not supported for this provider" }, { status: 400 });
  } catch (error) {
    logger.error("Payment verification error:", error);
    return NextResponse.json({ error: "Failed to verify payment" }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  try {
    const auth = await requireUserWithSchool(request);
    if (!auth.ok) return auth.response;

    const roleCheck = assertUserRoleOrDeny({
      userRole: auth.context.user.role,
      allowedRoles: BILLING_ROLES,
    });
    if (!roleCheck.ok) return roleCheck.response;

    const searchParams = request.nextUrl.searchParams;
    const reference = searchParams.get("reference");

    if (!reference) {
      return NextResponse.json({ error: "Missing reference parameter" }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();

    const { data: payment, error } = await supabase
      .from("subscription_payments")
      .select("*")
      .eq("school_id", auth.context.schoolId)
      .eq("transaction_id", reference)
      .maybeSingle();

    if (error || !payment) {
      return NextResponse.json({ error: "Payment not found" }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      payment: {
        id: payment.id,
        plan: payment.plan,
        amount: payment.amount,
        currency: payment.currency,
        provider: payment.provider,
        status: payment.payment_status,
        paidAt: payment.paid_at,
        createdAt: payment.created_at,
      },
    });
  } catch (error) {
    logger.error("Get payment error:", error);
    return NextResponse.json({ error: "Failed to get payment details" }, { status: 500 });
  }
}
