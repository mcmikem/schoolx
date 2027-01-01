import type { Metadata } from "next";
import { PageErrorBoundary } from "@/components/PageErrorBoundary";
import SkoolMateLogo from "@/components/SkoolMateLogo";
import { MaterialIcon } from "@/components/marketing/MaterialIcon";
import { FadeIn } from "@/components/marketing/FadeIn";
import { DOCUMENTS_PRICE, plans, faqItems } from "@/components/marketing/landing-data";
import Link from "next/link";
import { FAQItem } from "@/components/marketing/FAQItem";
import { APP_NAME } from "@/lib/app-name";

export const metadata: Metadata = {
  alternates: { canonical: "/pricing/" },
  title: `School Management System Prices in Uganda | ${APP_NAME}`,
  description:
    "Limited time — 30% off all plans. Simple, per-student pricing for SkoolMate OS. Start free for 30 days. Plans from UGX 1,400/student/term.",
  openGraph: {
    images: [{ url: "/og-image.png", width: 1200, height: 630 }],
    title: `School Management System Prices in Uganda | ${APP_NAME}`,
    description:
      "30% off — per-student pricing starting at UGX 1,400/term. Free trial available. No credit card required.",
  },
};

export default function PricingPage() {
  return (
    <PageErrorBoundary>
      <main className="min-h-screen bg-[var(--bg)] text-[var(--t1)]">
        {/* Nav */}
        <nav className="mx-auto max-w-7xl px-4 pt-5 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between rounded-full border border-white/70 bg-white/80 px-4 py-3 shadow-[0_8px_30px_rgba(15,23,42,0.06)] backdrop-blur sm:px-6">
            <Link href="/" aria-label="SkoolMate OS home" className="shrink-0">
              {/* Phones have room for the mark and both buttons, not the name as well. */}
              <SkoolMateLogo size="sm" variant="default" showText={false} className="sm:hidden" />
              <SkoolMateLogo size="md" variant="default" className="max-sm:hidden" />
            </Link>
            <div className="hidden items-center gap-8 text-sm font-medium text-[var(--t2)] md:flex">
              <Link href="/features" className="transition hover:text-[var(--t3)]">
                Features
              </Link>
              <Link href="/pricing" className="transition hover:text-[var(--t3)]">
                Pricing
              </Link>
              <Link href="/demo" className="transition hover:text-[var(--t3)]">
                Demo
              </Link>
              <Link href="/blog" className="transition hover:text-[var(--t3)]">
                Blog
              </Link>
              <Link href="/about" className="transition hover:text-[var(--t3)]">
                About
              </Link>
              <Link href="/contact" className="transition hover:text-[var(--t3)]">
                Contact
              </Link>
            </div>
            <div className="flex items-center gap-2 sm:gap-3">
              <Link href="/login" className="btn btn-secondary btn-sm">
                Sign in
              </Link>
              <Link href="/register" className="btn btn-primary btn-sm !bg-[#005ce6] !text-[#fff]">
                Start free trial
              </Link>
            </div>
          </div>
        </nav>

        {/* Hero */}
        <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <FadeIn>
            <div className="text-center max-w-3xl mx-auto">
              <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-white px-4 py-1.5 text-xs font-bold uppercase tracking-widest text-[var(--brand-ink)] shadow-sm">
                <MaterialIcon icon="payments" className="text-sm" />
                Simple, transparent pricing
              </span>
              <h1 className="mt-6 font-['Sora'] text-4xl font-semibold tracking-[-0.05em] text-[var(--t3)] sm:text-5xl lg:text-6xl">
                Per-student pricing.
                <br />
                <span className="text-[var(--green)]">No hidden fees.</span>
              </h1>
              <p className="mt-6 text-lg leading-8 text-[var(--t2)] max-w-2xl mx-auto">
                Start free for 30 days. No credit card required. Pay only for the students you have.
              </p>
            </div>
          </FadeIn>
        </section>

        {/* Plans */}
        <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8 lg:pb-24">
          <div className="mb-8 rounded-2xl border border-[var(--border)] bg-[var(--surface-container-low)] p-4 text-sm text-[var(--t2)]">
            <strong className="text-[var(--t1)]">How billing works:</strong> Pick a plan below and pay per student per
            term — all features in that tier are included (Full Suite). Alternatively, choose <strong>Packs</strong>{" "}
            during registration — pupils, staff, attendance, messages, classes and timetable are free, and you add the
            packs you need (Fees &amp; Parents, Academics, Boarding &amp; Welfare, Administration) at yearly prices.
            Letters and exam paper printing are the Documents pack, included in Growth and Enterprise; other schools add
            it for {DOCUMENTS_PRICE}. You&apos;re never charged both ways and can switch at any time.
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {plans.map((plan, i) => (
              <FadeIn key={plan.name} delay={i * 150}>
                <div
                  className={`rounded-[32px] border p-6 h-full flex flex-col ${
                    plan.featured
                      ? "border-[var(--brand-ink)]/20 bg-white text-[var(--t3)] shadow-[0_24px_60px_rgba(0,0,0,0.08)]"
                      : "border-[var(--border)] bg-white"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <p className="text-lg font-semibold text-[var(--t3)]">{plan.name}</p>
                    {plan.featured && (
                      <span className="rounded-full bg-[var(--brand-ink)] px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-white">
                        Recommended
                      </span>
                    )}
                    {(plan as any).promoBadge && (
                      <span className="rounded-full bg-red-500 px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-white ml-2">
                        {(plan as any).promoBadge}
                      </span>
                    )}
                  </div>
                  <p className="mt-4 font-['Sora'] text-4xl font-semibold tracking-[-0.05em] text-[var(--t3)]">
                    {plan.price}
                  </p>
                  <p className="mt-1 text-sm text-[var(--t3)]">{plan.cadence}</p>
                  <p className="mt-1 text-xs text-[var(--t3)]">{plan.contrastLabel}</p>
                  <div className="mt-6 space-y-3 flex-1">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[var(--t3)]">
                      What&apos;s included
                    </p>
                    {plan.features.map((feature) => (
                      <div key={feature} className="flex items-start gap-3">
                        <MaterialIcon icon="check" className="mt-0.5 text-[18px] text-[var(--brand-green)]" />
                        <p className="text-sm text-[var(--t2)]">{feature}</p>
                      </div>
                    ))}
                    {(plan as any).lossItems?.length > 0 && (
                      <>
                        <div className="my-3 border-t border-[var(--border)]" />
                        <p className="text-xs font-semibold uppercase tracking-wider text-amber-600">
                          Not included on this plan
                        </p>
                        {(plan as any).lossItems.map((item: string) => (
                          <div key={item} className="flex items-start gap-3">
                            <MaterialIcon icon="close" className="mt-0.5 text-[16px] text-amber-400" />
                            <p className="text-sm text-[var(--t3)]">{item}</p>
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                  <Link
                    href="/register"
                    className={`mt-8 inline-flex w-full items-center justify-center rounded-2xl px-5 py-3 text-sm font-semibold transition ${
                      plan.featured
                        ? "bg-[var(--primary)] text-[var(--on-primary)] hover:opacity-90"
                        : "bg-[var(--surface)] text-[var(--t1)] border border-[var(--border)] hover:bg-[var(--surface-container-low)]"
                    }`}
                  >
                    Start with {plan.name}
                  </Link>
                </div>
              </FadeIn>
            ))}
          </div>
        </section>

        {/* Comparison table */}
        <section className="bg-[var(--brand-surface-muted)] py-16 lg:py-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <FadeIn>
              <div className="text-center mb-10">
                <h2 className="font-['Sora'] text-2xl font-semibold text-[var(--t3)] sm:text-3xl">
                  How SkoolMate OS compares
                </h2>
              </div>
              <p className="text-center text-sm text-[var(--t3)] mb-2">
                ✓ = Included &nbsp;&nbsp; ✗ = Not available &nbsp;&nbsp; ~ = Partial
              </p>
              <p className="text-center text-xs text-[var(--t3)] mb-8">
                Based on publicly available information, April 2026. Competitor columns are illustrative.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border)]">
                      <th className="text-left py-3 px-4 font-semibold text-[var(--t1)]">Feature</th>
                      <th className="py-3 px-4 font-bold text-[var(--brand-green)] bg-green-50">SkoolMate</th>
                      <th className="py-3 px-4 text-[var(--t3)]">Alt A</th>
                      <th className="py-3 px-4 text-[var(--t3)]">Alt B</th>
                      <th className="py-3 px-4 text-[var(--t3)]">Alt C</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      ["NCDC syllabus & scheme of work", "✓", "✗", "✗", "✗"],
                      ["MTN MoMo + Airtel integration", "✓", "~", "✗", "✗"],
                      ["Student ID card generation", "✓", "✗", "✗", "✗"],
                      ["Transport route tracking", "✓", "✗", "✗", "✗"],
                      ["DNA + trend analysis", "✓", "✗", "✗", "✗"],
                      ["White-label option", "✓", "✗", "✗", "✗"],
                      ["Parent portal", "✓", "✓", "✓", "✗"],
                      ["Offline mode", "~", "✓", "✗", "✓"],
                      ["UNEB candidate lists", "✓", "~", "✗", "✗"],
                      ["Full payroll", "✓", "✓", "✓", "~"],
                    ].map((row, i) => (
                      <tr key={i} className="border-b border-[var(--border)] hover:bg-[var(--surface-container-low)]">
                        <td className="py-3 px-4 text-[var(--t2)]">{row[0]}</td>
                        <td className="py-3 px-4 text-center font-bold bg-green-50/50">{row[1]}</td>
                        <td className="py-3 px-4 text-center text-[var(--t3)]">{row[2]}</td>
                        <td className="py-3 px-4 text-center text-[var(--t3)]">{row[3]}</td>
                        <td className="py-3 px-4 text-center text-[var(--t3)]">{row[4]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </FadeIn>
          </div>
        </section>

        {/* FAQ */}
        <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <FadeIn>
            <div className="text-center mb-10">
              <h2 className="font-['Sora'] text-2xl font-semibold text-[var(--t3)] sm:text-3xl">
                Frequently asked questions
              </h2>
            </div>
            <div className="space-y-3">
              {faqItems.map((item, i) => (
                <FadeIn key={item.q} delay={i * 80}>
                  <FAQItem q={item.q} a={item.a} />
                </FadeIn>
              ))}
            </div>
          </FadeIn>
        </section>

        {/* CTA */}
        <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
          <FadeIn>
            <div className="rounded-[36px] border border-[var(--border)] bg-[var(--surface)] px-6 py-8 shadow-[var(--sh1)] sm:px-8 lg:flex lg:items-center lg:justify-between">
              <div className="max-w-2xl">
                <h2 className="font-['Sora'] text-3xl font-semibold leading-tight tracking-[-0.04em] text-[var(--t1)]">
                  Start your free trial today
                </h2>
                <p className="mt-3 text-base leading-7 text-[var(--t2)]">
                  No credit card required. Full access for 30 days.
                </p>
              </div>
              <div className="mt-6 flex flex-col gap-3 sm:flex-row lg:mt-0">
                <Link href="/register" className="btn btn-primary px-7 py-4 text-base">
                  Start free trial
                </Link>
                <Link href="/contact" className="btn btn-secondary px-7 py-4 text-base">
                  Talk to sales
                </Link>
              </div>
            </div>
          </FadeIn>
        </section>

        {/* Footer */}
        <footer className="border-t border-[var(--border)] bg-white">
          <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
            <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <SkoolMateLogo size="md" variant="default" />
                <p className="mt-4 text-sm leading-6 text-[var(--t3)]">
                  The school operating system built from real experience in Ugandan schools.
                </p>
              </div>
              <div>
                <h4 className="text-sm font-semibold uppercase tracking-[0.15em] text-[var(--t3)]">Product</h4>
                <ul className="mt-4 space-y-3">
                  <li>
                    <Link href="/features" className="text-sm text-[var(--t2)] hover:text-[var(--t1)] transition">
                      Features
                    </Link>
                  </li>
                  <li>
                    <Link href="/pricing" className="text-sm text-[var(--t2)] hover:text-[var(--t1)] transition">
                      Pricing
                    </Link>
                  </li>
                  <li>
                    <Link href="/about" className="text-sm text-[var(--t2)] hover:text-[var(--t1)] transition">
                      About
                    </Link>
                  </li>
                </ul>
              </div>
              <div>
                <h4 className="text-sm font-semibold uppercase tracking-[0.15em] text-[var(--t3)]">Resources</h4>
                <ul className="mt-4 space-y-3">
                  <li>
                    <Link href="/login" className="text-sm text-[var(--t2)] hover:text-[var(--t1)] transition">
                      Sign In
                    </Link>
                  </li>
                  <li>
                    <Link href="/register" className="text-sm text-[var(--t2)] hover:text-[var(--t1)] transition">
                      Register School
                    </Link>
                  </li>
                  <li>
                    <Link href="/contact" className="text-sm text-[var(--t2)] hover:text-[var(--t1)] transition">
                      Contact
                    </Link>
                  </li>
                </ul>
              </div>
              <div>
                <h4 className="text-sm font-semibold uppercase tracking-[0.15em] text-[var(--t3)]">Legal</h4>
                <ul className="mt-4 space-y-3">
                  <li>
                    <Link href="/privacy" className="text-sm text-[var(--t2)] hover:text-[var(--t1)] transition">
                      Privacy Policy
                    </Link>
                  </li>
                  <li>
                    <Link href="/terms" className="text-sm text-[var(--t2)] hover:text-[var(--t1)] transition">
                      Terms of Service
                    </Link>
                  </li>
                </ul>
              </div>
            </div>
            <div className="mt-10 border-t border-[var(--border)] pt-8 flex flex-col sm:flex-row items-center justify-between gap-4">
              <p className="text-sm text-[var(--t3)]">
                &copy; {new Date().getFullYear()} Omuto Foundation. All rights reserved.
              </p>
            </div>
          </div>
        </footer>
      </main>
    </PageErrorBoundary>
  );
}
