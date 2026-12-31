// ============================================================================
// 🔒 LOCKED DOWN — OTP VERIFY API (DO NOT MODIFY WITHOUT APPROVAL)
// ============================================================================
// Verifies OTP code and generates magic link token for session establishment.
//
// Last audited: 2026-05-12 | Known pitfalls:
//   - Returns { token, email } — client must use verifyOtp({ email, token, type: "magiclink" })
//   - Uses generateLink (NOT signInWithOtp) to create session without password
//   - Token extracted from action_link URL via regex
//   - Marks OTP as used after verification
//
// To modify: Run full test suite (lint + typecheck + regression + e2e)
// ============================================================================
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { logger } from "@/lib/logger";
import { rateLimitAsync, supabaseClientOptions } from "@/lib/api-utils";
import { normalizeAuthPhone } from "@/lib/validation";
import { buildPhoneLookupCandidates } from "@/lib/auth-phone";

const MAX_CODE_GUESSES = 5;

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

export async function POST(request: NextRequest) {
  try {
    const rateCheck = await rateLimitAsync(request, 5, 5 * 60 * 1000);
    if (!rateCheck.success) {
      return NextResponse.json(
        { error: "Too many attempts. Request a new code and try again later." },
        { status: 429 },
      );
    }

    const body = await request.json();
    const phone = typeof body?.phone === "string" ? body.phone : "";
    const otp = typeof body?.otp === "string" ? body.otp : "";
    if (!phone || phone.length > 32 || !/^\d{6}$/.test(otp)) {
      return NextResponse.json({ error: "Phone and OTP required" }, { status: 400 });
    }

    const supabaseAdmin = createClient(
      supabaseUrl,
      supabaseServiceKey,
      supabaseClientOptions({
        auth: { persistSession: false },
      }),
    );

    // Server-authoritative normalization (was ad-hoc `.replace(...)`): the
    // canonical 256XXXXXXXXX key must equal the one the send route stored, or
    // valid codes never match. The stored-format fallback below then mirrors
    // the send route, so a verified code can still find its user. (2026-11-09)
    const normalizedPhone = normalizeAuthPhone(String(phone));
    if (normalizedPhone.length < 9 || normalizedPhone.length > 16) {
      return NextResponse.json({ error: "Invalid or expired OTP" }, { status: 401 });
    }

    // Look up OTP — keyed on the same canonical value the send route saved
    const { data: otpRecord, error: otpError } = await supabaseAdmin
      .from("otps")
      .select("id, code, expires_at, used")
      .eq("phone", normalizedPhone)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (otpError || !otpRecord) {
      return NextResponse.json({ error: "Invalid or expired OTP" }, { status: 401 });
    }

    if (otpRecord.used) {
      return NextResponse.json({ error: "OTP already used. Please request a new one." }, { status: 401 });
    }

    // Count the guess before comparing, so wrong codes run out.
    const { data: mayGuess, error: guessError } = await supabaseAdmin.rpc("claim_otp_attempt", {
      p_id: otpRecord.id,
      p_max: MAX_CODE_GUESSES,
    });
    if (guessError) {
      logger.error("[verify-otp] Failed to count the attempt:", guessError);
      return NextResponse.json({ error: "Unable to check the code right now. Please try again." }, { status: 500 });
    }
    if (!mayGuess) {
      return NextResponse.json({ error: "Too many wrong codes. Request a new one." }, { status: 429 });
    }

    if (otpRecord.code !== otp) {
      return NextResponse.json({ error: "Incorrect OTP. Please try again." }, { status: 401 });
    }

    if (new Date(otpRecord.expires_at) < new Date()) {
      return NextResponse.json({ error: "OTP expired. Please request a new one." }, { status: 401 });
    }

    // Find the user behind the verified code. Two-stage lookup matching the
    // send route: exact stored-format variants first, then a suffix fallback
    // on the trailing 9-digit local part for irregular rows.
    const phoneCandidates = buildPhoneLookupCandidates(String(phone));
    let { data: parentMatches, error: userError } = await supabaseAdmin
      .from("users")
      .select("auth_id, id, phone, email, full_name, role, school_id")
      .in("phone", phoneCandidates.length ? phoneCandidates : [String(phone)])
      .eq("role", "parent")
      .eq("is_active", true)
      .limit(2);

    if (!userError && parentMatches?.length === 0) {
      const lastNine = normalizedPhone.replace(/\D/g, "").slice(-9);
      if (lastNine.length === 9) {
        ({ data: parentMatches, error: userError } = await supabaseAdmin
          .from("users")
          .select("auth_id, id, phone, email, full_name, role, school_id")
          .like("phone", `%${lastNine}`)
          .eq("role", "parent")
          .eq("is_active", true)
          .limit(2));
      }
    }

    if (userError || !parentMatches || parentMatches.length !== 1 || !parentMatches[0]?.auth_id) {
      return NextResponse.json({ error: "Parent account not found" }, { status: 404 });
    }
    const parentUser = parentMatches[0];

    // Generate a magic link so the client can establish a session without
    // knowing the user's password. The magic link token is single-use and
    // time-limited, making this secure.
    const authEmail = parentUser.email || `${normalizedPhone}@omuto.org`;
    const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
      type: "magiclink",
      email: authEmail,
      options: { redirectTo: `${request.nextUrl.origin}/parent-portal` },
    });

    if (linkError || !linkData?.properties?.action_link) {
      logger.error("[verify-otp] Failed to generate magic link:", linkError);
      return NextResponse.json(
        { error: "Unable to create login session. Please try password login." },
        { status: 500 },
      );
    }

    // Extract the token from the action link URL
    const actionLink = linkData.properties.action_link;
    const tokenMatch = actionLink.match(/[?&]token=([^&]+)/);
    const token = tokenMatch ? tokenMatch[1] : null;

    if (!token) {
      return NextResponse.json(
        { error: "Unable to create login session. Please try password login." },
        { status: 500 },
      );
    }

    // Atomically claim this still-valid code. Concurrent submissions may both
    // pass the read checks above, but only one can change used=false to true.
    const { data: claimedOtp, error: claimError } = await supabaseAdmin
      .from("otps")
      .update({ used: true })
      .eq("id", otpRecord.id)
      .eq("used", false)
      .gt("expires_at", new Date().toISOString())
      .select("id")
      .maybeSingle();

    if (claimError || !claimedOtp) {
      return NextResponse.json({ error: "Invalid or expired OTP" }, { status: 401 });
    }

    return NextResponse.json({
      success: true,
      verified: true,
      token,
      tokenType: "magiclink",
      email: authEmail,
      user: {
        id: parentUser.id,
        role: parentUser.role,
        school_id: parentUser.school_id,
      },
    });
  } catch (error) {
    logger.error("[verify-otp] Error:", error);
    return NextResponse.json({ error: "Verification failed" }, { status: 500 });
  }
}
