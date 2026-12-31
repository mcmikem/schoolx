/**
 * @jest-environment node
 */
import { NextRequest } from "next/server";

const rpc = jest.fn();
const generateLink = jest.fn();
const record = { id: "otp-1", code: "123456", expires_at: new Date(Date.now() + 60_000).toISOString(), used: false };

jest.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    rpc,
    from: () => {
      const query: Record<string, unknown> = {};
      for (const name of ["select", "eq", "order", "limit"]) query[name] = () => query;
      query.maybeSingle = async () => ({ data: record, error: null });
      return query;
    },
    auth: { admin: { generateLink } },
  }),
}));

import { POST } from "@/app/api/auth/verify-otp/route";
import { clientIp } from "@/lib/api-utils";

const guess = (otp: string) =>
  POST(
    new NextRequest("http://localhost/api/auth/verify-otp/", {
      method: "POST",
      body: JSON.stringify({ phone: "0700000000", otp }),
    }),
  );

beforeEach(() => {
  rpc.mockReset();
  generateLink.mockReset();
  // The shared limiter asks the same client; let it through.
  rpc.mockImplementation(async (name: string) =>
    name === "check_rate_limit"
      ? { data: [{ allowed: true, remaining: 4 }], error: null }
      : { data: true, error: null },
  );
});

it("counts a guess against the code before comparing it", async () => {
  const response = await guess("000000");
  expect(response.status).toBe(401);
  expect(rpc).toHaveBeenCalledWith("claim_otp_attempt", { p_id: "otp-1", p_max: 5 });
});

it("refuses even the right code once the guesses are used up", async () => {
  rpc.mockImplementation(async (name: string) =>
    name === "check_rate_limit"
      ? { data: [{ allowed: true, remaining: 4 }], error: null }
      : { data: false, error: null },
  );
  const response = await guess("123456");
  expect(response.status).toBe(429);
  expect(generateLink).not.toHaveBeenCalled();
});

it("trusts Cloudflare's address over the one the caller sends", () => {
  const request = new NextRequest("http://localhost/", {
    headers: { "x-forwarded-for": "1.2.3.4", "cf-connecting-ip": "9.9.9.9" },
  });
  expect(clientIp(request)).toBe("9.9.9.9");
});
