/** @jest-environment node */
import { settleSubscriptionMomo } from "@/lib/payments/subscription-momo";
import { withRequestedCharge } from "@/lib/payments/provider-client";

const applyCompletedPayment = jest.fn().mockResolvedValue({ applied: true });
const getPaymentStatus = jest.fn();

jest.mock("@/lib/billing/service", () => ({
  applyCompletedPayment: (...args: unknown[]) => applyCompletedPayment(...args),
}));
jest.mock("@/lib/subscription", () => ({ sendPaymentReceipt: jest.fn() }));
jest.mock("@/lib/payments/provider-client", () => ({
  ...jest.requireActual("@/lib/payments/provider-client"),
  createParentMobileMoneyProviderClient: () => ({ getPaymentStatus }),
}));

function ledger(row: Record<string, unknown> | null) {
  const query: any = {
    select: () => query,
    eq: () => query,
    in: () => query,
    update: () => query,
    maybeSingle: async () => ({ data: row, error: null }),
  };
  return { from: () => query } as any;
}

const row = { school_id: "a", plan: "premium", amount: 156800, provider: "mtn", payment_status: "pending" };
const paid = { status: "completed", amount: 156800, currency: "UGX", externalReference: "ref" };

beforeAll(() => {
  Object.assign(process.env, {
    MTN_MOMO_COLLECTION_SUBSCRIPTION_KEY: "k",
    MTN_MOMO_USER_ID: "u",
    MTN_MOMO_CREDENTIAL_TOKEN: "t",
    MTN_MOMO_ENVIRONMENT: "production",
  });
});
beforeEach(() => applyCompletedPayment.mockClear());

it.each([
  ["less money", { ...paid, amount: 500 }],
  ["no amount", { ...paid, amount: undefined }],
  ["another currency", { ...paid, currency: "EUR" }],
  ["another payment", { ...paid, externalReference: "other" }],
])("does not activate when MTN reports %s", async (_name, verified) => {
  getPaymentStatus.mockResolvedValue(verified);
  expect(await settleSubscriptionMomo(ledger(row), "ref")).toBe("pending");
  expect(applyCompletedPayment).not.toHaveBeenCalled();
});

it("activates on a matching confirmation", async () => {
  getPaymentStatus.mockResolvedValue(paid);
  expect(await settleSubscriptionMomo(ledger(row), "ref")).toBe("completed");
  expect(applyCompletedPayment).toHaveBeenCalledTimes(1);
});

it("does not reveal or settle another school's payment", async () => {
  expect(await settleSubscriptionMomo(ledger(row), "ref", "b")).toBe("not_found");
});

it("fills a missing Airtel amount but never overrides a reported one", () => {
  const asked = { amount: 2000, currency: "UGX" };
  expect(withRequestedCharge("airtel", { status: "completed" }, asked)).toMatchObject(asked);
  expect(withRequestedCharge("airtel", { status: "completed", amount: 5 }, asked).amount).toBe(5);
  expect(withRequestedCharge("mtn", { status: "completed" }, asked).amount).toBeUndefined();
});
