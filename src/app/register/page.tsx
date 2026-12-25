// ============================================================================
// 🔒 LOCKED DOWN — REGISTER PAGE (DO NOT MODIFY WITHOUT APPROVAL)
// ============================================================================
// Critical user-facing registration flow. Changes can break school creation,
// Google OAuth registration, auto sign-in, and location-based district selection.
//
// Last audited: 2026-05-12 | Bugs fixed: 3
// Known pitfalls:
//   - Auto sign-in must try BOTH user-provided email AND @omuto.org fallback
//   - Google OAuth mode redirects to /auth/callback?next=/register
//   - Registration API uses /api/register/ (password) or /api/register/oauth/ (Google)
//   - All redirects must use router.replace() not router.push()
//   - Uganda phone validation: /^(0|256|\+256)[7][0-9]{8}$/  (e.g. 0700000000, +256700000000)
//   - Password requirements: 8+ chars, 1 uppercase, 1 number
//
// To modify: Run full test suite (lint + typecheck + regression + e2e)
// ============================================================================
"use client";
import { PageErrorBoundary } from "@/components/PageErrorBoundary";
import { Suspense, useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import Link from "next/link";

import { logger } from "@/lib/logger";
import { Button, Input, Select } from "@/components/ui";
import { getDistrictOptions, getSubcountyOptions, getParishOptions } from "@/lib/uganda-admin";
import { normalizeAuthPhone } from "@/lib/validation";
import { withSupabaseLockRetry } from "@/lib/supabase-lock";
import MaterialIcon from "@/components/MaterialIcon";
import { useFormValidation, ValidationRules, ValidatedInput } from "@/lib/useFormValidation";
import { type ModuleKey } from "@/lib/modules/catalog";
import { PLATFORM_SUPPORT_PHONE_DISPLAY, PLATFORM_SUPPORT_WHATSAPP_URL } from "@/lib/support-contact";
import { PRIVACY_NOTICE_VERSION, SCHOOL_TERMS_VERSION } from "@/lib/legal-versions";

const SCHOOL_TYPE_OPTIONS = [
  { value: "primary", label: "Primary School  ★ Recommended" },
  { value: "secondary", label: "Secondary School" },
  { value: "combined", label: "Combined (Primary and Secondary)" },
];

const OWNERSHIP_OPTIONS = [
  { value: "private", label: "Private  ★ Recommended" },
  { value: "government", label: "Government" },
  { value: "government_aided", label: "Government Aided" },
];

const DISTRICT_OPTIONS = [{ value: "", label: "Choose a common district (optional)" }, ...getDistrictOptions()];

const SUPPORT_PHONE = PLATFORM_SUPPORT_PHONE_DISPLAY;
const SUPPORT_WHATSAPP_URL = PLATFORM_SUPPORT_WHATSAPP_URL;

const PACKAGE_OPTIONS = [
  { value: "starter", label: "Starter  ★ Recommended" },
  { value: "growth", label: "Growth" },
  { value: "enterprise", label: "Enterprise" },
];

const BILLING_MODE_OPTIONS = [
  { value: "full_suite", label: "All modules included" },
  { value: "modular", label: "Pick individual modules" },
];

const REGISTRATION_MODULE_OPTIONS: Array<{ key: ModuleKey; label: string }> = [
  { key: "reports", label: "Reports & Exams" },
  { key: "attendance", label: "Attendance" },
  { key: "finance", label: "Fees & Billing" },
  { key: "communications", label: "Messages & SMS" },
  { key: "canteen", label: "Canteen / POS" },
  { key: "students", label: "Student ID Cards" },
];

function RegisterPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState("");
  const [manualLocationEntry, setManualLocationEntry] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showAdvancedSchoolDetails, setShowAdvancedSchoolDetails] = useState(false);
  const [showOptionalContacts, setShowOptionalContacts] = useState(false);
  const [selectedModules, setSelectedModules] = useState<ModuleKey[]>(["reports", "attendance"]);
  const [acceptedSchoolAgreement, setAcceptedSchoolAgreement] = useState(false);

  const googleRegisterMode = searchParams?.get("oauth") === "1";

  // Reset spinner if user navigates back from Google OAuth tab
  useEffect(() => {
    if (!googleLoading) return;
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        setTimeout(() => setGoogleLoading(false), 1500);
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [googleLoading]);

  const [form, setForm] = useState({
    schoolName: "",
    district: "",
    subcounty: "",
    parish: "",
    village: "",
    schoolType: "primary" as "primary" | "secondary" | "combined",
    hasNursery: false,
    ownership: "private" as "private" | "government" | "government_aided",
    selectedPackage: "starter",
    billingMode: "full_suite" as "full_suite" | "modular",
    phone: "",
    email: "",
    adminName: "",
    adminPhone: "",
    password: "",
    confirmPassword: "",
  });

  const rules = {
    schoolName: ValidationRules.required,
    district: ValidationRules.required,
    phone: ValidationRules.phone,
    email: ValidationRules.email,
    adminName: { ...ValidationRules.required, ...ValidationRules.studentName },
    adminPhone: { ...ValidationRules.required, ...ValidationRules.phone },
    password: { required: true, minLength: 8 },
  };
  const formValidation = useFormValidation(rules);

  const updateForm = (field: string, value: string) => {
    setForm((prev) => {
      if (field === "district") {
        return {
          ...prev,
          district: value,
          subcounty: "",
          parish: "",
          village: "",
        };
      }

      if (field === "subcounty") {
        return { ...prev, subcounty: value, parish: "", village: "" };
      }

      return { ...prev, [field]: value };
    });
    if (apiError) setApiError("");
  };

  // Validation functions
  const validateStep1 = (): boolean => {
    if (!form.schoolName.trim()) {
      setApiError("School name is required");
      return false;
    }
    if (form.schoolName.trim().length < 3) {
      setApiError("School name must be at least 3 characters");
      return false;
    }
    if (form.billingMode === "modular" && selectedModules.length === 0) {
      setApiError("Select at least one module for modular mode");
      return false;
    }
    return true;
  };

  const validateStep2 = (): boolean => {
    if (!form.district) {
      setApiError("Please select a district");
      return false;
    }
    if (!form.subcounty.trim()) {
      setApiError("Sub-county is required");
      return false;
    }
    return true;
  };

  useEffect(() => {
    if (!googleRegisterMode) return;
    const emailParam = searchParams?.get("email");
    if (emailParam) {
      setForm((prev) => ({ ...prev, email: emailParam }));
      if (apiError) setApiError("");
    }
  }, [googleRegisterMode, searchParams, apiError]);

  const handleGoogleRegister = async () => {
    setGoogleLoading(true);
    try {
      const redirectTo =
        typeof window !== "undefined"
          ? `${window.location.origin}/auth/callback?next=${encodeURIComponent("/register")}`
          : undefined;

      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: redirectTo
          ? {
              redirectTo,
              queryParams: {
                prompt: "select_account",
              },
            }
          : undefined,
      });

      if (oauthError) throw oauthError;
    } catch (oauthError: unknown) {
      const message = oauthError instanceof Error ? oauthError.message : "Google sign-up failed. Please try again.";
      if (message.includes("redirect_url_mismatch") || message.includes("redirect")) {
        setApiError(
          "Google sign-up misconfigured. Ensure the OAuth redirect URL is whitelisted in Supabase Dashboard > Authentication.",
        );
      } else {
        setApiError(message);
      }
      setGoogleLoading(false);
    }
  };

  const goToStep = (newStep: number) => {
    setApiError("");
    formValidation.clearErrors();
    if (newStep === 2 && !validateStep1()) return;
    if (newStep === 3 && !validateStep2()) return;
    setStep(newStep);
  };

  const useSuggestedPassword = () => {
    const firstName = form.adminName.trim().split(" ")[0] || "School";
    const normalized = firstName.replace(/[^a-zA-Z]/g, "") || "School";
    const suggestedPassword = `${normalized}2026A`;
    updateForm("password", suggestedPassword);
    updateForm("confirmPassword", suggestedPassword);
  };

  const toggleModule = (moduleKey: ModuleKey) => {
    setSelectedModules((prev) =>
      prev.includes(moduleKey) ? prev.filter((key) => key !== moduleKey) : [...prev, moduleKey],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setApiError("");

    if (step !== 3) {
      return;
    }

    formValidation.clearErrors();

    if (!googleRegisterMode && form.password !== form.confirmPassword) {
      setApiError("Passwords do not match");
      formValidation.markTouched("password");
      return;
    }

    if (!formValidation.validate(form)) {
      return;
    }

    if (!acceptedSchoolAgreement) {
      setApiError("Please review and accept the School Agreement and Privacy Notice to continue.");
      return;
    }

    setLoading(true);

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 60000);

      const endpoint = googleRegisterMode ? "/api/register/oauth/" : "/api/register/";

      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schoolName: form.schoolName,
          district: form.district,
          subcounty: form.subcounty,
          schoolType: form.schoolType,
          hasNursery: form.schoolType === "secondary" ? false : form.hasNursery,
          ownership: form.ownership,
          selectedPackage: form.selectedPackage,
          billingMode: form.billingMode,
          selectedModules: form.billingMode === "modular" ? selectedModules : [],
          phone: form.phone || null,
          email: form.email || null,
          parish: form.parish || null,
          village: form.village || null,
          adminName: form.adminName,
          adminPhone: form.adminPhone,
          password: googleRegisterMode ? undefined : form.password,
          acceptedSchoolAgreement: true,
          termsVersion: SCHOOL_TERMS_VERSION,
          privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      let data: Record<string, unknown>;
      try {
        data = await response.json();
      } catch (err) {
        logger.warn("Registration response JSON parse failed:", err);
        setApiError("Registration failed. Please check your connection and try again.");
        setLoading(false);
        return;
      }
      logger.log("Registration response:", response.status, data);

      if (!response.ok) {
        setApiError((data.error as string) || `Registration failed (${response.status})`);
        setLoading(false);
        return;
      }

      const payload = (data.data as Record<string, unknown> | undefined) || {};
      const moduleRequestLink = typeof payload.moduleRequestLink === "string" ? payload.moduleRequestLink : null;

      if (moduleRequestLink && typeof window !== "undefined") {
        window.open(moduleRequestLink, "_blank", "noopener,noreferrer");
      }

      if (googleRegisterMode) {
        setLoading(false);
        router.replace("/dashboard/");
        return;
      }

      await new Promise((resolve) => setTimeout(resolve, 1000));

      const normalizedPhone = normalizeAuthPhone(form.adminPhone);
      const hasValidEmail = form.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email);
      const emailCandidates = hasValidEmail
        ? [form.email.toLowerCase(), `${normalizedPhone}@omuto.org`]
        : [`${normalizedPhone}@omuto.org`];

      // Try auto sign-in up to 4 times with progressive back-off.
      // Supabase sometimes needs a few seconds to propagate the new auth user.
      let signedIn = false;
      for (let attempt = 0; attempt < 4; attempt++) {
        if (attempt > 0) {
          await new Promise((resolve) => setTimeout(resolve, attempt * 1500));
        }
        const emailToTry = emailCandidates[attempt % emailCandidates.length];
        const { data: attemptData, error: attemptError } = await withSupabaseLockRetry(
          async () =>
            await supabase.auth.signInWithPassword({
              email: emailToTry,
              password: form.password,
            }),
        );
        if (!attemptError && (attemptData?.session || attemptData?.user)) {
          signedIn = true;
          break;
        }
      }

      if (!signedIn) {
        // Registration succeeded but auto sign-in failed after retries.
        // Send to login with a pre-filled phone so the user just enters password.
        router.replace("/login?registered=1&phone=" + encodeURIComponent(form.adminPhone));
        setLoading(false);
        return;
      }

      setLoading(false);
      router.replace("/dashboard/");
    } catch (err: unknown) {
      setLoading(false);
      if (err instanceof Error && err.name === "AbortError") {
        setApiError("Registration timed out. Profile creation may still be in progress. Try logging in shortly.");
      } else {
        const errorMessage = err instanceof Error ? err.message : "Registration failed. Please try again.";
        setApiError(errorMessage);
      }
    }
  };

  return (
    <PageErrorBoundary>
      <div className="min-h-screen bg-[var(--bg)] flex flex-col justify-center relative overflow-hidden">
        {/* Decorative Background Elements */}
        <div className="absolute top-[-10%] right-[-10%] w-[40%] h-[40%] bg-[var(--navy-soft)] blur-[120px] rounded-full opacity-50" />
        <div className="absolute bottom-[-10%] left-[-10%] w-[40%] h-[40%] bg-[var(--green-soft)] blur-[120px] rounded-full opacity-30" />

        <div className="relative z-10 w-full max-w-lg mx-auto px-4">
          <div className="mb-4">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--t3)] hover:text-[var(--primary)] transition-colors"
            >
              <MaterialIcon icon="arrow_back" className="text-[16px]" />
              Back to home
            </Link>
          </div>
          <div className="mb-8">
            <div className="mb-4">
              <div className="inline-flex items-center gap-2 rounded-full border border-[var(--secondary)]/10 bg-[var(--navy-soft)] px-4 py-1.5 text-xs font-bold uppercase tracking-widest text-[var(--blue-ink)]">
                <MaterialIcon icon="school" className="text-sm" />
                Register your school
              </div>
            </div>
            <h1 className="font-['Sora'] text-[30px] font-semibold tracking-[-0.03em] text-[#102341] mb-3">
              Set up your school in a few simple steps
            </h1>
            <p className="text-[15px] leading-6 text-[#53657f] mb-4">
              No technical skills needed. We guide you step by step, and you can finish the basics in about 3 minutes.
            </p>
            <p className="text-sm text-[var(--t3)]">
              Already have an account?{" "}
              <Link
                href="/login"
                className="font-semibold text-[var(--primary)] hover:text-[var(--green)] transition-colors"
              >
                Sign in
              </Link>
            </p>
            {!googleRegisterMode && (
              <div className="mt-4">
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  loading={googleLoading}
                  onClick={handleGoogleRegister}
                  icon={
                    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
                      <path
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
                        fill="#4285F4"
                      />
                      <path
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        fill="#34A853"
                      />
                      <path
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                        fill="#FBBC05"
                      />
                      <path
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                        fill="#EA4335"
                      />
                    </svg>
                  }
                >
                  Continue with Google
                </Button>
              </div>
            )}

            <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-sm text-[var(--t2)]">
              <p className="font-semibold text-[var(--t1)]">Need help while setting up?</p>
              <p className="mt-1">Call {SUPPORT_PHONE} or message us on WhatsApp and we can guide you live.</p>
              <a
                href={SUPPORT_WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex items-center gap-1.5 text-[var(--primary)] font-semibold hover:underline"
              >
                <MaterialIcon icon="chat" className="text-base" />
                Open WhatsApp support
              </a>
            </div>
          </div>

          <div className="mb-6">
            <div className="flex gap-2" role="navigation" aria-label="Registration progress">
              {[1, 2, 3].map((s) => (
                <div
                  key={s}
                  className={`h-1.5 flex-1 rounded-full transition-all duration-500 ${
                    s <= step ? "bg-[var(--primary)] shadow-[0_0_12px_rgba(23,50,95,0.4)]" : "bg-[var(--border)]"
                  }`}
                />
              ))}
            </div>
            <p className="mt-4 text-center text-xs font-bold uppercase tracking-widest text-[var(--t3)]">
              {step === 1
                ? "Step 1 of 3 — Your School"
                : step === 2
                  ? "Step 2 of 3 — Location"
                  : "Step 3 of 3 — Admin Account"}
            </p>
            <p className="mt-2 text-center text-xs text-[var(--t3)]">
              {step === 1
                ? "Start with your school name. Extra details can be added later."
                : step === 2
                  ? "Pick your district and sub-county. Use manual entry if needed."
                  : "Create your login details. We recommend saving your password in a notebook."}
            </p>
          </div>

          <div className="card-premium p-8 md:p-10 shadow-[0_32px_64px_rgba(15,23,42,0.1)]">
            {apiError && (
              <div
                className="mb-4 p-3 rounded-xl text-sm border bg-[var(--red-soft)] border-[var(--red)]/25 text-[var(--red)]"
                role="alert"
              >
                {apiError}
              </div>
            )}

            <form onSubmit={handleSubmit}>
              {step === 1 && (
                <div className="space-y-5">
                  <ValidatedInput
                    label="School Name"
                    type="text"
                    placeholder="e.g. St. Mary Primary School"
                    value={form.schoolName}
                    onChange={(e) => updateForm("schoolName", e.target.value)}
                    required
                    autoComplete="organization"
                    error={formValidation.getFieldError("schoolName")}
                    touched={formValidation.isTouched("schoolName")}
                    onTouched={() => formValidation.markTouched("schoolName")}
                  />

                  <p className="text-xs text-[var(--t3)] -mt-2">
                    Example: St. Mary Primary School, Gulu High School, Bright Future Academy.
                  </p>

                  <button
                    type="button"
                    onClick={() => setShowAdvancedSchoolDetails((prev) => !prev)}
                    className="w-full text-left rounded-xl border border-[var(--border)] px-4 py-3 text-sm font-semibold text-[var(--t1)] hover:bg-[var(--bg)]"
                  >
                    {showAdvancedSchoolDetails
                      ? "Hide advanced school details"
                      : "Set school type and ownership (optional now)"}
                  </button>

                  {showAdvancedSchoolDetails && (
                    <div className="space-y-4 rounded-xl border border-[var(--border)] p-4 bg-[var(--bg)]">
                      <Select
                        label="Package"
                        options={PACKAGE_OPTIONS}
                        value={form.selectedPackage}
                        onChange={(e) => updateForm("selectedPackage", e.target.value)}
                        required
                      />

                      <Select
                        label="School Type"
                        options={SCHOOL_TYPE_OPTIONS}
                        value={form.schoolType}
                        onChange={(e) => updateForm("schoolType", e.target.value)}
                        required
                      />

                      {form.schoolType !== "secondary" && (
                        <label className="flex items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-2 text-sm text-[var(--t2)]">
                          <input
                            type="checkbox"
                            checked={form.hasNursery}
                            onChange={(e) => setForm((prev) => ({ ...prev, hasNursery: e.target.checked }))}
                            className="h-4 w-4"
                          />
                          <span>
                            Nursery section <span className="text-[var(--t3)]">(adds Baby, Middle and Top Class)</span>
                          </span>
                        </label>
                      )}

                      <Select
                        label="Ownership"
                        options={OWNERSHIP_OPTIONS}
                        value={form.ownership}
                        onChange={(e) => updateForm("ownership", e.target.value)}
                        required
                      />

                      <Select
                        label="Access Mode"
                        options={BILLING_MODE_OPTIONS}
                        value={form.billingMode}
                        onChange={(e) => updateForm("billingMode", e.target.value)}
                        required
                      />
                      <p className="text-xs text-[var(--t3)] -mt-2">
                        Full Suite: pay per student/term, all features included. Modular: core features free, pay
                        annually for extras. Switch anytime.
                      </p>

                      {form.billingMode === "modular" && (
                        <div className="space-y-2 rounded-xl border border-[var(--border)] bg-white p-3">
                          <p className="text-sm font-semibold text-[var(--t1)]">Choose starter modules</p>
                          <p className="text-xs text-[var(--t3)]">
                            You can activate or change modules later in Settings.
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                            {REGISTRATION_MODULE_OPTIONS.map((module) => {
                              const checked = selectedModules.includes(module.key);
                              return (
                                <label
                                  key={module.key}
                                  className="flex items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-2 text-sm text-[var(--t2)]"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleModule(module.key)}
                                    className="h-4 w-4"
                                  />
                                  {module.label}
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <Button
                    type="button"
                    variant="primary"
                    className="w-full"
                    icon={<MaterialIcon icon="arrow_forward" className="text-lg" />}
                    onClick={() => goToStep(2)}
                  >
                    Next: Where is the School?
                  </Button>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-5">
                  <p className="text-sm text-[var(--t3)]">
                    Select from common Uganda locations to reduce typing. If your area is missing, switch to manual
                    entry.
                  </p>

                  {!manualLocationEntry ? (
                    <Select
                      label="District"
                      options={[{ value: "", label: "Browse common districts..." }, ...getDistrictOptions()]}
                      value={
                        DISTRICT_OPTIONS.some((o) => o.value === form.district && o.value !== "") ? form.district : ""
                      }
                      onChange={(e) => {
                        if (e.target.value) {
                          updateForm("district", e.target.value);
                          updateForm("subcounty", "");
                          updateForm("parish", "");
                        }
                        formValidation.markTouched("district");
                      }}
                      required
                      autoComplete="address-level1"
                    />
                  ) : (
                    <>
                      <Select
                        label="District Suggestions"
                        options={[{ value: "", label: "Browse common districts..." }, ...getDistrictOptions()]}
                        value={
                          DISTRICT_OPTIONS.some((o) => o.value === form.district && o.value !== "") ? form.district : ""
                        }
                        onChange={(e) => {
                          if (e.target.value) {
                            updateForm("district", e.target.value);
                            updateForm("subcounty", "");
                            updateForm("parish", "");
                          }
                        }}
                        autoComplete="address-level1"
                      />
                      <ValidatedInput
                        label="District"
                        type="text"
                        placeholder="Type your district"
                        value={form.district}
                        onChange={(e) => updateForm("district", e.target.value)}
                        required
                        autoComplete="address-level1"
                        error={formValidation.getFieldError("district")}
                        touched={formValidation.isTouched("district")}
                        onTouched={() => formValidation.markTouched("district")}
                      />
                    </>
                  )}
                  {formValidation.isTouched("district") && formValidation.getFieldError("district") && (
                    <p className="text-sm text-[var(--red)]">{formValidation.getFieldError("district")}</p>
                  )}
                  <div className="flex items-center gap-1 mt-1 text-xs text-[var(--t3)]">
                    <MaterialIcon icon="help" className="text-xs align-middle" />
                    We preload Uganda district, division, and parish options to reduce typing. If your area is missing,
                    switch to manual entry.
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setManualLocationEntry((prev) => !prev);
                      setApiError("");
                    }}
                    className="text-sm font-medium text-[var(--primary)] hover:underline"
                  >
                    {manualLocationEntry
                      ? "Use district suggestions instead"
                      : "My area is not listed, enter location manually"}
                  </button>

                  {!manualLocationEntry ? (
                    <Select
                      label="Sub-county / Division"
                      options={[
                        { value: "", label: "Browse sub-counties..." },
                        ...(form.district ? getSubcountyOptions(form.district) : []),
                      ]}
                      value={
                        form.district && getSubcountyOptions(form.district).some((o) => o.value === form.subcounty)
                          ? form.subcounty
                          : ""
                      }
                      onChange={(e) => {
                        if (e.target.value) updateForm("subcounty", e.target.value);
                      }}
                      required
                      autoComplete="address-level2"
                      disabled={!form.district}
                    />
                  ) : (
                    <Input
                      label="Sub-county / Division"
                      type="text"
                      placeholder="Type your sub-county or division"
                      value={form.subcounty}
                      onChange={(e) => updateForm("subcounty", e.target.value)}
                      required
                      autoComplete="address-level2"
                    />
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {!manualLocationEntry ? (
                      <Select
                        label="Parish / Ward (Optional)"
                        options={[
                          {
                            value: "",
                            label: "Browse common parishes (optional)...",
                          },
                          ...(form.district && form.subcounty ? getParishOptions(form.district, form.subcounty) : []),
                        ]}
                        value={
                          form.district &&
                          form.subcounty &&
                          getParishOptions(form.district, form.subcounty).some((option) => option.value === form.parish)
                            ? form.parish
                            : ""
                        }
                        onChange={(e) => updateForm("parish", e.target.value)}
                        autoComplete="address-level3"
                        disabled={!form.district || !form.subcounty}
                      />
                    ) : (
                      <Input
                        label="Parish / Ward (Optional)"
                        type="text"
                        placeholder="Type your parish or ward"
                        value={form.parish}
                        onChange={(e) => updateForm("parish", e.target.value)}
                        autoComplete="address-level3"
                      />
                    )}
                    <Input
                      label="Village / Zone (Optional)"
                      type="text"
                      placeholder="e.g. Kisenyi Zone B"
                      value={form.village}
                      onChange={(e) => updateForm("village", e.target.value)}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <button
                      type="button"
                      onClick={() => setShowOptionalContacts((prev) => !prev)}
                      className="sm:col-span-2 text-left rounded-xl border border-[var(--border)] px-4 py-3 text-sm font-semibold text-[var(--t1)] hover:bg-[var(--bg)]"
                    >
                      {showOptionalContacts ? "Hide optional school contacts" : "Add school phone and email (optional)"}
                    </button>

                    {showOptionalContacts && (
                      <>
                        <ValidatedInput
                          label="School Phone (Optional)"
                          type="tel"
                          inputMode="tel"
                          placeholder="0700000000"
                          value={form.phone}
                          onChange={(e) => updateForm("phone", e.target.value)}
                          autoComplete="tel"
                          error={formValidation.getFieldError("phone")}
                          touched={formValidation.isTouched("phone")}
                          onTouched={() => formValidation.markTouched("phone")}
                        />
                        <ValidatedInput
                          label="School Email (Optional)"
                          type="email"
                          placeholder="school@email.com"
                          value={form.email}
                          onChange={(e) => updateForm("email", e.target.value)}
                          autoComplete="email"
                          error={formValidation.getFieldError("email")}
                          touched={formValidation.isTouched("email")}
                          onTouched={() => formValidation.markTouched("email")}
                        />
                      </>
                    )}
                  </div>

                  <div className="flex gap-3">
                    <Button
                      type="button"
                      variant="secondary"
                      className="flex-1"
                      icon={<MaterialIcon icon="arrow_back" className="text-lg" />}
                      onClick={() => setStep(1)}
                    >
                      Back
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      className="flex-1"
                      icon={<MaterialIcon icon="arrow_forward" className="text-lg" />}
                      onClick={() => goToStep(3)}
                    >
                      Next: Account
                    </Button>
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-5">
                  {googleRegisterMode && (
                    <div className="rounded-xl border border-[var(--secondary)]/15 bg-[var(--navy-soft)] p-3 text-sm text-[var(--blue-ink)]">
                      Google account linked. Complete these details to create your school workspace.
                    </div>
                  )}

                  {/* IKEA Effect: "Your school so far" preview — builds ownership before final commitment */}
                  <div className="rounded-2xl border border-[var(--t1)]/10 bg-[var(--navy-soft)] p-5 shadow-sm">
                    <div className="flex items-center gap-2 mb-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--t1)] text-[var(--surface)]">
                        <MaterialIcon icon="school" className="text-lg" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-[var(--t1)]">Your school so far</p>
                        <p className="text-xs text-[var(--t3)]">You've already set up:</p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                      <div>
                        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--t3)]">School</span>
                        <p className="font-semibold text-[var(--t1)] truncate">{form.schoolName || "—"}</p>
                      </div>
                      <div>
                        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--t3)]">Type</span>
                        <p className="text-[var(--t2)] capitalize">{form.schoolType}</p>
                      </div>
                      <div>
                        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--t3)]">Plan</span>
                        <p className="text-[var(--t2)] capitalize">{form.selectedPackage}</p>
                      </div>
                      <div>
                        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--t3)]">
                          Ownership
                        </span>
                        <p className="text-[var(--t2)] capitalize">{form.ownership.replace(/_/g, " ")}</p>
                      </div>
                      <div className="col-span-2">
                        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--t3)]">
                          Location
                        </span>
                        <p className="text-[var(--t2)] truncate">
                          {form.district || "—"}
                          {form.subcounty ? `, ${form.subcounty}` : ""}
                        </p>
                      </div>
                    </div>
                    <div className="mt-3 rounded-xl bg-[var(--t1)]/5 px-3 py-2 text-xs text-[var(--t1)] flex items-center gap-1.5">
                      <MaterialIcon icon="lock" className="text-sm" />
                      One more step to activate — create your admin account below.
                    </div>
                  </div>

                  <ValidatedInput
                    label="Your Full Name"
                    type="text"
                    placeholder="e.g. John Mukasa"
                    value={form.adminName}
                    onChange={(e) => updateForm("adminName", e.target.value)}
                    required
                    autoComplete="name"
                    error={formValidation.getFieldError("adminName")}
                    touched={formValidation.isTouched("adminName")}
                    onTouched={() => formValidation.markTouched("adminName")}
                  />

                  <ValidatedInput
                    label="Your Phone Number (Login ID)"
                    type="tel"
                    inputMode="tel"
                    placeholder="e.g. 0700000000"
                    value={form.adminPhone}
                    onChange={(e) => updateForm("adminPhone", e.target.value)}
                    required
                    autoComplete="tel"
                    error={formValidation.getFieldError("adminPhone")}
                    touched={formValidation.isTouched("adminPhone")}
                    onTouched={() => formValidation.markTouched("adminPhone")}
                  />

                  <p className="text-xs text-[var(--t3)] -mt-2">Use a number you always access. Example: 0700000000.</p>

                  {!googleRegisterMode && (
                    <>
                      <ValidatedInput
                        label="Password"
                        type="password"
                        placeholder="Min 8 characters"
                        value={form.password}
                        onChange={(e) => updateForm("password", e.target.value)}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        error={formValidation.getFieldError("password")}
                        touched={formValidation.isTouched("password")}
                        onTouched={() => formValidation.markTouched("password")}
                      />

                      <button
                        type="button"
                        onClick={useSuggestedPassword}
                        className="text-sm font-semibold text-[var(--primary)] hover:underline"
                      >
                        Use a suggested password for me
                      </button>

                      <Input
                        label="Confirm Password"
                        type="password"
                        placeholder="Enter password again"
                        value={form.confirmPassword}
                        onChange={(e) => updateForm("confirmPassword", e.target.value)}
                        required
                        autoComplete="new-password"
                      />
                    </>
                  )}

                  <label className="flex items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 text-sm leading-6 text-[var(--t2)]">
                    <input
                      type="checkbox"
                      checked={acceptedSchoolAgreement}
                      onChange={(event) => setAcceptedSchoolAgreement(event.target.checked)}
                      required
                      className="mt-1 h-4 w-4 shrink-0 accent-[var(--primary)]"
                    />
                    <span>
                      I confirm that I am authorised to register this school and agree, on its behalf, to the{" "}
                      <Link
                        href="/terms#school-data-processing"
                        target="_blank"
                        className="font-semibold text-[var(--primary)] underline"
                      >
                        School Agreement
                      </Link>{" "}
                      and acknowledge the{" "}
                      <Link href="/privacy" target="_blank" className="font-semibold text-[var(--primary)] underline">
                        Privacy Notice
                      </Link>
                      . I will ensure the school gives required notices, identifies a lawful basis, and obtains any
                      required parent or guardian permissions before entering learner or sensitive personal data.
                    </span>
                  </label>

                  <div className="flex gap-3">
                    <Button
                      type="button"
                      variant="secondary"
                      className="flex-1"
                      icon={<MaterialIcon icon="arrow_back" className="text-lg" />}
                      onClick={() => goToStep(2)}
                    >
                      Back
                    </Button>
                    <Button
                      type="submit"
                      variant="primary"
                      className="flex-1"
                      loading={loading}
                      icon={!loading ? <MaterialIcon icon="check" className="text-lg" /> : undefined}
                    >
                      {loading ? "Setting Up..." : "Finish & Start Using"}
                    </Button>
                  </div>
                </div>
              )}
            </form>
          </div>
        </div>
      </div>
    </PageErrorBoundary>
  );
}

function RegisterPageFallback() {
  return (
    <PageErrorBoundary>
      <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center px-4">
        <div className="rounded-2xl border border-[var(--border)] bg-white px-6 py-5 text-sm text-[var(--t2)] shadow-sm">
          Preparing registration...
        </div>
      </div>
    </PageErrorBoundary>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<RegisterPageFallback />}>
      <RegisterPageContent />
    </Suspense>
  );
}
