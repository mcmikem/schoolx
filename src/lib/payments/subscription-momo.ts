/**
 * School subscriptions paid by mobile money, into SkoolMate's own MTN and
 * Airtel merchant accounts. `subscription_payments` is the only record; a
 * payment activates nothing until the provider confirms it here.
 */
import { randomUUID } from "crypto";
import {
  applyCompletedPayment,
  BillingError,
  createPendingSubscriptionPayment,
  type PaymentIntent,
} from "@/lib/billing/service";
import { MobileMoneyProviderError } from "@/lib/payments/mobile-money";
import {
  createParentMobileMoneyProviderClient,
  withRequestedCharge,
  type ParentMobileMoneyProvider,
  type ProviderEnvironment,
} from "@/lib/payments/provider-client";
import { subscriptionPaymentMethods } from "@/lib/payments/availability";
import { sendPaymentReceipt } from "@/lib/subscription";
import { logger } from "@/lib/logger";

type Admin = Parameters<typeof applyCompletedPayment>[0];
type Quote = Parameters<typeof createPendingSubscriptionPayment>[1]["quote"];

/** A second tap within this window waits for the first prompt instead of charging again. */
const REUSE_WINDOW_MS = 5 * 60_000;

function platformAccount(provider: ParentMobileMoneyProvider) {
  if (!subscriptionPaymentMethods()[provider]) return null;
  const env = process.env;
  const environment: ProviderEnvironment =
    (provider === "mtn" ? env.MTN_MOMO_ENVIRONMENT : env.AIRTEL_MONEY_ENVIRONMENT) === "production"
      ? "production"
      : "sandbox";
  const secrets =
    provider === "mtn"
      ? {
          subscriptionKey: env.MTN_MOMO_COLLECTION_SUBSCRIPTION_KEY || "",
          userId: (environment === "production" ? env.MTN_MOMO_USER_ID : env.MTN_MOMO_API_USER) || "",
          credentialToken: (environment === "production" ? env.MTN_MOMO_CREDENTIAL_TOKEN : env.MTN_MOMO_API_KEY) || "",
        }
      : { clientId: env.AIRTEL_MONEY_CLIENT_ID || "", clientSecret: env.AIRTEL_MONEY_CLIENT_SECRET || "" };
  return {
    environment,
    // MTN's sandbox only accepts EUR.
    currency: provider === "mtn" && environment === "sandbox" ? "EUR" : "UGX",
    client: createParentMobileMoneyProviderClient(provider, environment, secrets),
  };
}

export async function startSubscriptionMomo(
  admin: Admin,
  params: {
    schoolId: string;
    provider: ParentMobileMoneyProvider;
    phone: string;
    quote: Quote;
    intent: PaymentIntent;
    createdById: string | null;
  },
): Promise<{ reference: string; status: "pending" | "unknown"; reused: boolean }> {
  const account = platformAccount(params.provider);
  if (!account) {
    throw new BillingError(`${params.provider === "mtn" ? "MTN" : "Airtel"} payments are not set up yet.`, 503);
  }

  const { data: waiting, error } = await admin
    .from("subscription_payments")
    .select("transaction_id")
    .eq("school_id", params.schoolId)
    .eq("provider", params.provider)
    .eq("payment_status", "pending")
    .eq("amount", params.quote.totalDue)
    .gte("created_at", new Date(Date.now() - REUSE_WINDOW_MS).toISOString())
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (waiting) return { reference: waiting.transaction_id, status: "pending", reused: true };

  // Recorded before the phone is prompted, so money can never arrive unrecorded.
  const reference = randomUUID();
  await createPendingSubscriptionPayment(admin, {
    schoolId: params.schoolId,
    provider: params.provider,
    quote: params.quote,
    intent: params.intent,
    transactionId: reference,
    createdById: params.createdById,
    phone_number: params.phone,
  });

  try {
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://skoolmate.omuto.org";
    await account.client.requestPayment({
      amount: params.quote.totalDue,
      phone: params.phone,
      reference,
      description: "SkoolMate subscription",
      // MTN rejects a callback host it has not registered, which a sandbox has not.
      callbackUrl:
        account.environment === "production"
          ? new URL("/api/payment/webhook/mobile-money/", appUrl).toString()
          : undefined,
    });
  } catch (error) {
    if (error instanceof MobileMoneyProviderError && error.outcome === "unknown") {
      return { reference, status: "unknown", reused: false };
    }
    await admin
      .from("subscription_payments")
      .update({ payment_status: "failed" })
      .eq("transaction_id", reference)
      .eq("payment_status", "pending");
    logger.error("Subscription mobile-money request failed", error);
    throw new BillingError("The network did not accept the request. Check the number and try again.", 502);
  }
  return { reference, status: "pending", reused: false };
}

export type MomoSettlement = "completed" | "failed" | "pending" | "not_found";

/** Ask the provider about a payment and apply it. Safe to call repeatedly. */
export async function settleSubscriptionMomo(
  admin: Admin,
  reference: string,
  onlySchoolId?: string,
): Promise<MomoSettlement> {
  const { data: payment, error } = await admin
    .from("subscription_payments")
    .select("school_id, plan, amount, provider, payment_status")
    .eq("transaction_id", reference)
    .in("provider", ["mtn", "airtel"])
    .maybeSingle();
  if (error) throw error;
  if (!payment || (onlySchoolId && payment.school_id !== onlySchoolId)) return "not_found";
  if (payment.payment_status === "completed") return "completed";
  if (payment.payment_status === "failed" || payment.payment_status === "refunded") return "failed";
  if (payment.payment_status !== "pending") return "pending";

  const provider = payment.provider as ParentMobileMoneyProvider;
  const account = platformAccount(provider);
  if (!account) return "pending";

  let verified;
  try {
    verified = withRequestedCharge(provider, await account.client.getPaymentStatus(reference), {
      amount: Number(payment.amount),
      currency: account.currency,
    });
  } catch (error) {
    logger.warn("Subscription payment status check failed", error);
    return "pending";
  }

  if (verified.status === "failed") {
    await admin
      .from("subscription_payments")
      .update({ payment_status: "failed" })
      .eq("transaction_id", reference)
      .eq("payment_status", "pending");
    return "failed";
  }
  if (verified.status !== "completed") return "pending";

  if (
    Number(verified.amount) !== Number(payment.amount) ||
    verified.currency?.toUpperCase() !== account.currency ||
    (verified.externalReference && verified.externalReference !== reference)
  ) {
    // Money may have moved, so leave it pending for a person to look at.
    logger.error(`Subscription payment ${reference} does not match what the provider reports`);
    return "pending";
  }

  const applied = await applyCompletedPayment(admin, reference, { provider });
  if (!applied.applied) return applied.reason === "already applied" ? "completed" : "pending";

  try {
    await sendPaymentReceipt(payment.school_id, {
      amount: Number(payment.amount),
      currency: "UGX",
      date: new Date().toISOString(),
      plan: payment.plan,
      provider,
      transactionId: reference,
    });
  } catch (error) {
    logger.error("Error sending receipt (non-critical):", error);
  }
  return "completed";
}
