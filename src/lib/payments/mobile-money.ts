import { logger } from "@/lib/logger";
import { randomUUID } from "crypto";
import { APP_NAME } from "@/lib/app-name";
import {
  cacheProviderToken,
  providerTokenCacheKey,
  readCachedProviderToken,
} from "@/lib/payments/provider-token-cache";

export class MobileMoneyProviderError extends Error {
  readonly outcome: "rejected" | "unknown";

  constructor(message: string, outcome: "rejected" | "unknown") {
    super(message);
    this.name = "MobileMoneyProviderError";
    this.outcome = outcome;
  }
}

// ─── MTN MoMo REST API ────────────────────────────────────────────────────────
// Docs: https://momodeveloper.mtn.com/api-documentation
const MOMO_SANDBOX_BASE_URL = "https://sandbox.momodeveloper.mtn.com";
// MTN's Uganda production platform migrated from proxy.momoapi.mtn.com in
// October 2026. The old host and API User/API Key pair are no longer valid on
// the new platform.
const MOMO_PROD_BASE_URL = "https://momoapi.momo.africa";

export interface MtnMomoCredentials {
  subscriptionKey: string;
  userId: string;
  credentialToken: string;
  environment: "sandbox" | "production";
  targetEnvironment?: string;
}

function getBaseUrl(environment: string): string {
  return environment === "sandbox" ? MOMO_SANDBOX_BASE_URL : MOMO_PROD_BASE_URL;
}

interface MomoTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
}

interface MomoPaymentStatusResponse {
  financialTransactionId?: string;
  externalId: string;
  amount: string;
  currency: string;
  payer: { partyIdType: string; partyId: string };
  payerMessage?: string;
  payeeNote?: string;
  status: "PENDING" | "SUCCESSFUL" | "FAILED";
  reason?: { code?: string; message?: string };
}

export class MtnMomoClient {
  private subscriptionKey: string;
  private apiUser: string;
  private apiKey: string;
  private environment: "sandbox" | "production";
  private targetEnvironment: string;

  constructor(credentials?: MtnMomoCredentials) {
    this.environment =
      credentials?.environment ??
      ((process.env.MTN_MOMO_ENVIRONMENT || "sandbox").toLowerCase() === "production" ? "production" : "sandbox");
    this.targetEnvironment =
      credentials?.targetEnvironment ||
      (this.environment === "sandbox" ? "sandbox" : process.env.MTN_MOMO_TARGET_ENVIRONMENT || "mtnuganda");
    this.subscriptionKey = credentials?.subscriptionKey || process.env.MTN_MOMO_COLLECTION_SUBSCRIPTION_KEY || "";
    // Production on the migrated MTN API requires User ID + Credential Token.
    // Keep the old variables only for the sandbox and old subscriptions that
    // have not yet moved to the production API.
    this.apiUser =
      credentials?.userId ||
      (this.environment === "production" ? process.env.MTN_MOMO_USER_ID || "" : process.env.MTN_MOMO_API_USER || "");
    this.apiKey =
      credentials?.credentialToken ||
      (this.environment === "production"
        ? process.env.MTN_MOMO_CREDENTIAL_TOKEN || ""
        : process.env.MTN_MOMO_API_KEY || "");
  }

  private assertConfigured(): void {
    if (!this.subscriptionKey || !this.apiUser || !this.apiKey) {
      throw new Error(
        "MTN MoMo payments are not configured. Add the collection subscription key and the credentials for the selected MTN environment.",
      );
    }
  }

  async getAccessToken(): Promise<string> {
    this.assertConfigured();

    const cacheKey = providerTokenCacheKey("mtn-momo", [
      this.environment,
      this.targetEnvironment,
      this.subscriptionKey,
      this.apiUser,
      this.apiKey,
    ]);
    const cached = readCachedProviderToken(cacheKey);
    if (cached) return cached;

    const credentials = Buffer.from(`${this.apiUser}:${this.apiKey}`).toString("base64");
    const url = `${getBaseUrl(this.environment)}/collection/token/`;

    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Basic ${credentials}`,
        "Ocp-Apim-Subscription-Key": this.subscriptionKey,
        "X-Target-Environment": this.targetEnvironment,
      },
    });

    if (!response.ok) {
      logger.error("MTN MoMo token request failed", { status: response.status });
      throw new Error(
        `MTN MoMo connection failed (${response.status}). Check the merchant credentials and environment.`,
      );
    }

    const data = (await response.json()) as MomoTokenResponse;
    cacheProviderToken(cacheKey, data.access_token, data.expires_in);
    return data.access_token;
  }

  /**
   * Initiate a Request-to-Pay (USSD push to customer phone).
   * Returns the referenceId (UUID) used to track the payment.
   */
  async requestToPay(params: {
    amount: number;
    phone: string; // MSISDN format, e.g. "256701234567"
    externalId: string;
    payerMessage?: string;
    payeeNote?: string;
    callbackUrl?: string;
    referenceId?: string;
  }): Promise<string> {
    this.assertConfigured();

    const referenceId = params.referenceId || randomUUID();
    const token = await this.getAccessToken();
    const url = `${getBaseUrl(this.environment)}/collection/v1_0/requesttopay`;

    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      "X-Reference-Id": referenceId,
      "X-Target-Environment": this.targetEnvironment,
      "Ocp-Apim-Subscription-Key": this.subscriptionKey,
      "Content-Type": "application/json",
    };

    const callbackUrl = params.callbackUrl || process.env.MTN_MOMO_CALLBACK_URL;
    if (callbackUrl) {
      headers["X-Callback-Url"] = callbackUrl;
    }

    const body = {
      amount: String(params.amount),
      // The sandbox rejects UGX.
      currency: this.environment === "sandbox" ? "EUR" : "UGX",
      externalId: params.externalId || referenceId,
      payer: {
        partyIdType: "MSISDN",
        partyId: params.phone,
      },
      payerMessage: params.payerMessage || `${APP_NAME} Subscription`,
      payeeNote: params.payeeNote || `${APP_NAME} Subscription Payment`,
    };

    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });
    } catch {
      throw new MobileMoneyProviderError(
        "MTN did not return a response. The payment status is being checked.",
        "unknown",
      );
    }

    if (response.status !== 202) {
      // A response from MTN means the request was rejected; the caller may
      // safely mark the intent failed. Network exceptions are handled as an
      // unknown outcome because MTN may have accepted the request.
      logger.error("MTN MoMo request-to-pay was rejected", { status: response.status });
      throw new MobileMoneyProviderError(
        `MTN MoMo did not accept the payment request (${response.status}).`,
        "rejected",
      );
    }

    return referenceId;
  }

  async getPaymentStatus(referenceId: string): Promise<MomoPaymentStatusResponse> {
    this.assertConfigured();

    const token = await this.getAccessToken();
    const url = `${getBaseUrl(this.environment)}/collection/v1_0/requesttopay/${referenceId}`;

    const response = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        "X-Target-Environment": this.targetEnvironment,
        "Ocp-Apim-Subscription-Key": this.subscriptionKey,
      },
    });

    if (!response.ok) {
      logger.error("MTN MoMo status check failed", { status: response.status });
      throw new Error(`MTN MoMo status check failed (${response.status}).`);
    }

    return (await response.json()) as MomoPaymentStatusResponse;
  }
}
