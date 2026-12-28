import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/payments/utils";
import { settleSubscriptionMomo } from "@/lib/payments/subscription-momo";
import { rateLimit } from "@/lib/api-utils";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

/**
 * MTN and Airtel callbacks for subscription payments. The body is only used to
 * find the payment: its status and amount are always re-read from the provider.
 */
async function handle(request: NextRequest) {
  if (!rateLimit(request, 120, 60_000).success) return NextResponse.json({ received: false }, { status: 429 });

  const payload = (await request.json().catch(() => ({}))) as {
    externalId?: string;
    referenceId?: string;
    transaction?: { id?: string };
    data?: { transaction?: { id?: string } };
  };
  const reference = [
    request.headers.get("x-reference-id"),
    payload.externalId,
    payload.referenceId,
    payload.transaction?.id,
    payload.data?.transaction?.id,
  ].find((value) => typeof value === "string" && value.length > 0);
  if (!reference) return NextResponse.json({ received: false, error: "Missing payment reference" }, { status: 400 });

  try {
    await settleSubscriptionMomo(createSupabaseAdminClient(), reference);
    return NextResponse.json({ received: true });
  } catch (error) {
    logger.error("Mobile money webhook error:", error);
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  return handle(request);
}

export async function PUT(request: NextRequest) {
  return handle(request);
}
