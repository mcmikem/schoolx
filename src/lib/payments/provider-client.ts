import {
  AirtelMoneyClient,
  type AirtelMoneyCredentials,
  type VerifiedMobileMoneyStatus,
} from "@/lib/payments/airtel-money";
import { MtnMomoClient, type MtnMomoCredentials } from "@/lib/payments/mobile-money";

export type ParentMobileMoneyProvider = "mtn" | "airtel";
export type ProviderEnvironment = "sandbox" | "production";

export type MtnProviderSecrets = {
  subscriptionKey: string;
  userId: string;
  credentialToken: string;
};

export type AirtelProviderSecrets = {
  clientId: string;
  clientSecret: string;
};

export type ProviderSecrets = MtnProviderSecrets | AirtelProviderSecrets;

export interface ProviderPaymentStatus extends VerifiedMobileMoneyStatus {}

/**
 * Airtel's status reply can carry only an id and a status. The id is one we
 * made for an amount we set, so a missing figure means the one we asked for.
 * MTN always reports both, and nothing is assumed for it.
 */
export function withRequestedCharge(
  provider: ParentMobileMoneyProvider,
  verified: ProviderPaymentStatus,
  requested: { amount: number; currency: string },
): ProviderPaymentStatus {
  if (provider !== "airtel") return verified;
  return {
    ...verified,
    amount: verified.amount ?? requested.amount,
    currency: verified.currency ?? requested.currency,
  };
}

export interface ParentMobileMoneyProviderClient {
  testConnection(): Promise<void>;
  requestPayment(params: {
    amount: number;
    phone: string;
    reference: string;
    description: string;
    callbackUrl?: string;
  }): Promise<string>;
  getPaymentStatus(reference: string): Promise<ProviderPaymentStatus>;
}

export function createParentMobileMoneyProviderClient(
  provider: ParentMobileMoneyProvider,
  environment: ProviderEnvironment,
  secrets: ProviderSecrets,
): ParentMobileMoneyProviderClient {
  if (provider === "mtn") {
    const credentials: MtnMomoCredentials = {
      ...(secrets as MtnProviderSecrets),
      environment,
      targetEnvironment: environment === "sandbox" ? "sandbox" : "mtnuganda",
    };
    const client = new MtnMomoClient(credentials);
    return {
      async testConnection() {
        await client.getAccessToken();
      },
      async requestPayment(params) {
        return client.requestToPay({
          amount: params.amount,
          phone: params.phone,
          externalId: params.reference,
          referenceId: params.reference,
          payerMessage: "SkoolMate school payment",
          payeeNote: params.description,
          callbackUrl: params.callbackUrl,
        });
      },
      async getPaymentStatus(reference) {
        const response = await client.getPaymentStatus(reference);
        return {
          status: response.status === "SUCCESSFUL" ? "completed" : response.status === "FAILED" ? "failed" : "pending",
          amount: Number(response.amount),
          currency: response.currency,
          providerTransactionId: response.financialTransactionId || reference,
          externalReference: response.externalId,
          failureCode: response.reason?.code || response.reason?.message,
        };
      },
    };
  }

  const credentials: AirtelMoneyCredentials = {
    ...(secrets as AirtelProviderSecrets),
    environment,
  };
  const client = new AirtelMoneyClient(credentials);
  return {
    async testConnection() {
      await client.getAccessToken();
    },
    async requestPayment(params) {
      const result = await client.requestPayment(params);
      return result.providerTransactionId;
    },
    getPaymentStatus(reference) {
      return client.getPaymentStatus(reference);
    },
  };
}

export function requiredProviderSecretFields(provider: ParentMobileMoneyProvider): string[] {
  return provider === "mtn" ? ["subscriptionKey", "userId", "credentialToken"] : ["clientId", "clientSecret"];
}
