/**
 * Which subscription payment methods can take real money on this server.
 * A provider in test mode "succeeds" without any money moving, so it is never
 * offered to a school unless ALLOW_TEST_PAYMENTS=1 (local testing only).
 */
const testAllowed = () => process.env.ALLOW_TEST_PAYMENTS === "1";

export function subscriptionPaymentMethods() {
  const env = process.env;
  const real = (isLive: boolean) => isLive || testAllowed();
  const mtnLive = env.MTN_MOMO_ENVIRONMENT === "production";
  return {
    mtn:
      real(mtnLive) &&
      Boolean(
        env.MTN_MOMO_COLLECTION_SUBSCRIPTION_KEY &&
          (mtnLive ? env.MTN_MOMO_USER_ID : env.MTN_MOMO_API_USER) &&
          (mtnLive ? env.MTN_MOMO_CREDENTIAL_TOKEN : env.MTN_MOMO_API_KEY),
      ),
    airtel:
      real(env.AIRTEL_MONEY_ENVIRONMENT === "production") &&
      Boolean(env.AIRTEL_MONEY_CLIENT_ID && env.AIRTEL_MONEY_CLIENT_SECRET),
    paypal: real(env.PAYPAL_MODE === "live") && Boolean(env.PAYPAL_CLIENT_ID && env.PAYPAL_CLIENT_SECRET),
  };
}

export const stripeTakesRealMoney = () => testAllowed() || /^[sr]k_live_/.test(process.env.STRIPE_SECRET_KEY || "");
