/**
 * Waits on screen for a mobile money subscription payment. The provider's
 * callback settles it too, so giving up here loses nothing.
 */
export async function waitForMomoPayment(
  reference: string,
  provider: "mtn" | "airtel",
  { everyMs = 5000, attempts = 36 }: { everyMs?: number; attempts?: number } = {},
): Promise<"completed" | "failed" | "pending"> {
  for (let i = 0; i < attempts; i++) {
    await new Promise((resolve) => setTimeout(resolve, everyMs));
    try {
      const response = await fetch("/api/payment/verify/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference, provider }),
      });
      const result = await response.json();
      if (result.status === "completed" || result.status === "failed") return result.status;
    } catch {
      // A dropped connection says nothing about the payment.
    }
  }
  return "pending";
}
