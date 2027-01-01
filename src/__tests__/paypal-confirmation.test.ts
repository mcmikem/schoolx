/**
 * @jest-environment node
 */
import { NextRequest } from "next/server";

const applyCompletedPayment = jest.fn();
const capturePayPalOrder = jest.fn();
const createAdmin = jest.fn(() => ({ admin: true }));

class BillingError extends Error {
  status = 404;
}

jest.mock("@/lib/billing/service", () => ({ applyCompletedPayment, BillingError }));
jest.mock("@/lib/payments/paypal", () => ({ capturePayPalOrder, verifyPayPalWebhook: async () => true }));
jest.mock("@/lib/payments/utils", () => ({ createSupabaseAdminClient: createAdmin, updatePaymentStatus: jest.fn() }));
jest.mock("@/lib/subscription", () => ({ sendPaymentReceipt: jest.fn() }));
jest.mock("@supabase/supabase-js", () => ({ createClient: () => ({}) }));

process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
process.env.PAYPAL_WEBHOOK_ID = "hook";

beforeEach(() => {
  applyCompletedPayment.mockReset();
  capturePayPalOrder.mockReset();
});

it("settles a notified payment through the ledger", async () => {
  applyCompletedPayment.mockResolvedValue({ applied: true, result: { school: { id: "s1" }, payment: {} } });
  const { POST } = await import("@/app/api/payment/paypal/webhook/route");
  const headers = Object.fromEntries(["id", "time", "sig"].map((k) => [`paypal-transmission-${k}`, "x"]));
  const response = await POST(
    new Request("http://localhost/api/payment/paypal/webhook/", {
      method: "POST",
      headers: { ...headers, "paypal-cert-url": "x", "paypal-auth-algo": "x" },
      body: JSON.stringify({ event_type: "PAYMENT.CAPTURE.COMPLETED", resource: { invoice_id: "TX-1" } }),
    }),
  );
  expect(response.status).toBe(200);
  expect(applyCompletedPayment).toHaveBeenCalledWith({ admin: true }, "TX-1", { provider: "paypal" });
});

it("does not take the plan from the address when there is no ledger row", async () => {
  capturePayPalOrder.mockResolvedValue({
    result: { status: "COMPLETED", purchase_units: [{ custom_id: "s1", invoice_id: "TX-2" }] },
  });
  applyCompletedPayment.mockRejectedValue(new BillingError("unknown"));
  const { GET } = await import("@/app/api/payment/capture/route");
  const response = await GET(new NextRequest("http://localhost/api/payment/capture/?token=T&plan=enterprise"));
  expect(response.headers.get("location")).toContain("error=capture_error");
});
