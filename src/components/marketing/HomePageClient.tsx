"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PageErrorBoundary } from "@/components/PageErrorBoundary";
import SkoolMateLogo from "@/components/SkoolMateLogo";
import { MaterialIcon } from "@/components/marketing/MaterialIcon";
import { HandPhone, HomeScreenPhone, LockScreenPhone, Phone } from "@/components/marketing/AppScreens";
import { ANDROID_APP_URL, plans } from "@/components/marketing/landing-data";

const PHONE = "0750 028 703";
const WHATSAPP_URL = `https://wa.me/256750028703?text=${encodeURIComponent(
  "Hello SkoolMate, I would like to see it for my school.",
)}`;

// Real screens from the app, filled with a made-up sample school.
const jobs = [
  {
    title: "Stop chasing balances from memory",
    text: "Every payment is recorded against the pupil. Open the list, see who owes and how much, then send a reminder by SMS.",
    src: "/landing/fees.jpg",
    alt: "Fees screen showing money collected and outstanding",
  },
  {
    title: "Know who came today",
    text: "The teacher taps Present, Absent, Late or Excused on a phone. You read the register without waiting for paper.",
    src: "/landing/attendance.jpg",
    alt: "Attendance register with a status bar for each pupil",
  },
];

// Prices come from `plans`; these are the pupil numbers the examples use.
const planColumns: Record<string, { fits: string; example: string }> = {
  Starter: { fits: "Run the office. Up to 200 pupils", example: "150 pupils: 210,000" },
  Growth: { fits: "Keep parents paying", example: "300 pupils: 735,000" },
  Enterprise: { fits: "Run the whole school", example: "700 pupils: 2,695,000" },
};

// [what you get, what Starter, Growth and Enterprise each give: true, false or an amount]
const included: Array<[string, Array<boolean | string>]> = [
  ["Fees, receipts, attendance, report cards", [true, true, true]],
  ["Office logins (teachers unlimited)", ["3", "10", "Unlimited"]],
  ["SMS each term", ["100", "500", "2,000"]],
  ["Parent portal", [false, true, true]],
  ["Letters, circulars, exam paper printing", ["Add-on", true, true]],
  ["Expenses and budget", [false, true, true]],
  ["Timetable and class performance", [false, true, true]],
  ["Boarding, transport, library, health", [false, false, true]],
  ["Payroll and staff leave", [false, false, true]],
  ["UNEB candidate lists, headcount sheets", [false, false, true]],
  ["Setup help", ["WhatsApp", "Phone", "Visit and training"]],
];

const questions = [
  {
    q: "Do we need internet all the time?",
    a: "No. Attendance and marks can be entered offline and are sent when the connection returns. Signing in the first time needs internet.",
  },
  {
    q: "Can you help us move our pupil list?",
    a: "Yes. Upload it from Excel or CSV, or send it to us on WhatsApp and we will help.",
  },
  {
    q: "Will it work on our phones?",
    a: "Yes. It works in the browser on any phone or computer, and there is an Android app.",
  },
  {
    q: "Who can see our pupils' records?",
    a: "Each person sees what their role needs: teachers their classes, parents their children, bursars the fees.",
  },
];

const primaryButton =
  "inline-flex items-center justify-center rounded-sm bg-[var(--primary)] px-6 py-3.5 font-semibold text-[var(--on-primary)] transition hover:opacity-90";
const heading = "font-['Sora'] font-semibold tracking-[-0.025em]";

function WhatsAppLink({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <a
      href={WHATSAPP_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center justify-center gap-2 rounded-sm px-6 py-3.5 font-semibold transition ${className}`}
    >
      <MaterialIcon icon="chat" className="text-[20px]" />
      {children}
    </a>
  );
}

export default function HomePage() {
  const router = useRouter();
  // The phone action bar would repeat the hero's buttons, so it waits until they are gone.
  const [pastHero, setPastHero] = useState(false);

  useEffect(() => {
    const onScroll = () => setPastHero(window.scrollY > 420);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Someone who installed the app wants the app, not a sales page. /start goes
  // to their dashboard when signed in, and to sign-in only when they are not.
  useEffect(() => {
    const isCapacitor = (window as any).Capacitor?.isNative;
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (isCapacitor || isStandalone) router.replace("/start/");
  }, [router]);

  const termPlans = plans.filter((plan) => planColumns[plan.name]);

  return (
    <PageErrorBoundary>
      <main className="min-h-screen bg-[var(--surface)] text-[var(--t1)]" id="main-content" data-marketing-home="">
        <header className="mx-auto max-w-6xl px-4 py-3 sm:px-6">
          <nav className="flex items-center justify-between gap-3">
            <SkoolMateLogo size="md" variant="default" />
            <div className="flex items-center gap-4 sm:gap-7">
              <a href="#app" className="hidden text-sm font-medium text-[var(--t2)] sm:inline">
                The app
              </a>
              <a href="#pricing" className="hidden text-sm font-medium text-[var(--t2)] sm:inline">
                Pricing
              </a>
              <a
                href={`tel:${PHONE.replace(/ /g, "")}`}
                className="hidden text-sm font-medium text-[var(--t2)] md:inline"
              >
                {PHONE}
              </a>
              <Link href="/login" className="text-sm font-semibold">
                Sign in
              </Link>
              <Link
                href="/register"
                className="btn btn-primary btn-sm !bg-[#005ce6] !text-[#fff] hidden sm:inline-flex"
              >
                Start free
              </Link>
            </div>
          </nav>
        </header>

        {/* Hero */}
        <section className="bg-[#005ce6]">
          <div className="relative mx-auto flex max-w-6xl flex-col overflow-clip text-white lg:block lg:h-[680px]">
            <p
              className="pointer-events-none order-2 mt-6 select-none text-center font-['Sora'] text-[13.5vw] font-bold leading-none tracking-[-0.04em] text-white/[0.18] lg:absolute lg:inset-x-0 lg:top-6 lg:mt-0 lg:text-[min(12.5vw,160px)]"
              aria-hidden="true"
            >
              SKOOLMATE
            </p>

            {/* The sleeve runs off the bottom edge of the panel, so the hand never floats. */}
            <div className="relative z-10 order-3 -mt-[9vw] h-[490px] overflow-clip sm:h-[600px] lg:absolute lg:inset-0 lg:mt-0 lg:h-auto">
              <HandPhone className="absolute left-1/2 top-0 h-[600px] -translate-x-1/2 sm:h-[760px] lg:left-[53%] lg:top-[-4px] lg:h-[850px]" />
            </div>

            <h1
              className={`${heading} order-1 px-6 pt-8 text-center text-[1.7rem] leading-[1.18] text-white sm:text-4xl lg:absolute lg:bottom-10 lg:left-10 lg:z-20 lg:max-w-[340px] lg:p-0 lg:text-left lg:text-[1.9rem]`}
            >
              Know who has paid. Print report cards <span className="whitespace-nowrap">in minutes.</span>
            </h1>

            <div className="order-1 mt-6 flex flex-col items-center gap-3 px-6 lg:absolute lg:bottom-10 lg:right-10 lg:z-20 lg:mt-0 lg:items-stretch lg:px-0">
              <Link
                href="/register"
                className="inline-flex w-full items-center justify-center rounded-sm bg-[#fff] px-7 py-3.5 font-semibold text-[#0045ad] transition hover:bg-blue-50 sm:w-auto"
              >
                Start 30-day free trial
              </Link>
              <WhatsAppLink className="w-full border border-white/50 bg-[#005ce6] text-white hover:bg-[#0045ad] sm:w-auto">
                Ask on WhatsApp
              </WhatsAppLink>
              <p className="text-center text-sm text-white/80">No card needed.</p>
            </div>
          </div>
          <p className="px-4 pb-3 pt-2 text-right text-xs text-white/80">
            Made-up school and pupils. Pictures of people are generated.
          </p>
        </section>

        <p
          className={`${heading} mx-auto max-w-3xl text-balance px-5 py-16 text-center text-2xl font-medium leading-snug sm:py-24 sm:text-[2.1rem]`}
        >
          <span className="text-[var(--primary)]">Fees</span> still out. Report cards done at{" "}
          <span className="text-[var(--primary)]">midnight</span>. Parents disputing{" "}
          <span className="text-[var(--primary)]">balances</span>. SkoolMate is built for those days.
        </p>

        {/* Report cards: the thing a school judges first */}
        <section className="bg-[var(--bg)]">
          <div className="mx-auto grid max-w-6xl items-start gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[2fr_3fr] lg:py-20">
            <div className="lg:sticky lg:top-24">
              <h2 className={`${heading} text-3xl leading-tight sm:text-4xl`}>End of term without the late nights</h2>
              <p className="mt-4 max-w-md text-lg text-[var(--t2)]">
                Teachers enter marks once. Grades, aggregates, divisions and positions are worked out for you.
              </p>
              <ul className="mt-6 max-w-md divide-y divide-[var(--border)] border-y border-[var(--border)]">
                {[
                  "Your school's name, badge and motto",
                  "Class and head teacher comments",
                  "Fees balance and next term's date",
                ].map((line) => (
                  <li key={line} className="py-3">
                    {line}
                  </li>
                ))}
              </ul>
            </div>
            <Image
              src="/landing/report-card.jpg"
              width={1300}
              height={1474}
              alt="A completed primary report card with marks, position, comments, behaviour, fees balance and stamp"
              unoptimized
              className="mx-auto h-auto w-full max-w-[620px] border border-[var(--border2)] bg-white p-3"
            />
          </div>
        </section>

        {/* Fees and attendance */}
        <section id="app" className="mx-auto max-w-5xl px-4 sm:px-6">
          {jobs.map((job, i) => (
            <div
              key={job.title}
              className="grid items-center gap-8 border-b border-[var(--border)] pt-14 sm:grid-cols-2 sm:gap-14"
            >
              <div className={`pb-0 sm:pb-14 ${i % 2 ? "sm:order-2" : ""}`}>
                <h2 className={`${heading} text-3xl leading-tight`}>{job.title}</h2>
                <p className="mt-4 text-lg text-[var(--t2)]">{job.text}</p>
              </div>
              {/* The phone runs off the rule below it, so no screen needs its bottom half. */}
              <div className="mx-auto h-[400px] w-full max-w-[290px] [clip-path:inset(-90px_-90px_0_-90px)]">
                <Phone label={job.alt}>
                  <Image src={job.src} width={693} height={1401} alt="" unoptimized className="h-auto w-full" />
                </Phone>
              </div>
            </div>
          ))}
        </section>

        {/* Phones */}
        <section className="mx-auto grid max-w-5xl gap-12 px-4 pt-16 sm:grid-cols-2 sm:px-6">
          {[
            {
              title: "Parents hear from you by SMS",
              text: "Fee reminders and notices arrive on any phone. Parents need no app and no data.",
              screen: <LockScreenPhone />,
            },
            {
              title: "On the phone your staff already carry",
              text: "Open it in the browser, or install the Android app and it sits with everything else.",
              screen: <HomeScreenPhone />,
            },
          ].map((item) => (
            <div key={item.title} className="flex flex-col border-b border-[var(--border)]">
              <h2 className={`${heading} text-2xl leading-tight`}>{item.title}</h2>
              <p className="mt-3 text-[var(--t2)]">{item.text}</p>
              <a
                href={ANDROID_APP_URL}
                download
                className={`mt-2 self-start text-sm font-semibold text-[var(--primary)] ${item.title.startsWith("On") ? "" : "invisible"}`}
              >
                Get the Android app
              </a>
              <div className="mx-auto mt-6 h-[430px] w-full max-w-[290px] [clip-path:inset(-90px_-90px_0_-90px)]">
                {item.screen}
              </div>
            </div>
          ))}
        </section>

        {/* Pricing */}
        <section id="pricing" className="bg-[var(--bg)] py-16">
          <div className="mx-auto max-w-4xl px-3 sm:px-6">
            <h2 className={`${heading} text-3xl`}>Pay per pupil, per term</h2>
            <p className="mt-2 text-[var(--t2)]">30% off today. 30 days free first. Prices in Uganda shillings.</p>
            <table className="mt-8 w-full table-fixed border-collapse text-left text-xs sm:text-base">
              <thead>
                <tr className="border-b-2 border-[var(--t1)] align-bottom">
                  <td className="w-[34%] sm:w-[40%]" />
                  {termPlans.map((plan) => (
                    <th
                      key={plan.name}
                      scope="col"
                      className={`px-1 py-3 font-normal sm:px-3 ${plan.featured ? "bg-[var(--primary-50)]" : ""}`}
                    >
                      <span className="block font-semibold">{plan.name}</span>
                      <span className="block text-[11px] text-[var(--t3)] sm:text-sm">
                        {planColumns[plan.name].fits}
                      </span>
                      <span className="mt-2 block whitespace-nowrap font-['Sora'] text-[11.5px] font-semibold min-[420px]:text-[13px] sm:text-2xl">
                        {plan.price}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {included.map(([label, values]) => (
                  <tr key={label} className="border-b border-[var(--border)]">
                    <th scope="row" className="py-3 pr-2 font-normal">
                      {label}
                    </th>
                    {termPlans.map((plan, column) => (
                      <td
                        key={plan.name}
                        className={`px-1 py-3 sm:px-3 ${plan.featured ? "bg-[var(--primary-50)]" : ""}`}
                      >
                        {values[column] === true ? (
                          <>
                            <MaterialIcon icon="check" className="text-[20px] text-[var(--primary)]" />
                            <span className="sr-only">Included</span>
                          </>
                        ) : values[column] === false ? (
                          <span className="text-[var(--t3)]">
                            <span aria-hidden="true">–</span>
                            <span className="sr-only">Not included</span>
                          </span>
                        ) : (
                          <span className="font-semibold">{values[column]}</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
                <tr>
                  <th scope="row" className="py-3 pr-2 font-normal text-[var(--t3)]">
                    For example, a term
                  </th>
                  {termPlans.map((plan) => (
                    <td
                      key={plan.name}
                      className={`px-1 py-3 text-[11px] text-[var(--t2)] sm:px-3 sm:text-sm ${plan.featured ? "bg-[var(--primary-50)]" : ""}`}
                    >
                      {planColumns[plan.name].example}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
            <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <Link href="/register" className={primaryButton}>
                Try it free for 30 days
              </Link>
              <p className="text-sm text-[var(--t2)]">
                Prefer to pay once? Lifetime licence, UGX 8-15M.{" "}
                <Link href="/pricing" className="underline">
                  Compare all plans
                </Link>
              </p>
            </div>
          </div>
        </section>

        {/* Questions */}
        <section className="mx-auto grid max-w-5xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-[1fr_2fr]">
          <h2 className={`${heading} text-3xl`}>Questions schools ask</h2>
          <div className="border-t border-[var(--border)]">
            {questions.map((item) => (
              <details key={item.q} className="group border-b border-[var(--border)]">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-semibold [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <MaterialIcon icon="expand_more" className="transition-transform group-open:rotate-180" />
                </summary>
                <p className="pb-4 text-[var(--t2)]">{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Last call */}
        <section className="bg-[#0045ad] px-4 py-14 text-white sm:px-6">
          <div className="mx-auto flex max-w-5xl flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className={`${heading} text-3xl text-white sm:text-4xl`}>See it with your own pupils</h2>
              <p className="mt-2 text-lg text-white/85">Send us your class list and we will set it up with you.</p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <WhatsAppLink className="bg-white text-[#0045ad] hover:bg-blue-50">WhatsApp {PHONE}</WhatsAppLink>
              <Link
                href="/register"
                className="inline-flex items-center justify-center rounded-sm border border-white/50 px-6 py-3.5 font-semibold text-white hover:bg-white/10"
              >
                Register your school
              </Link>
            </div>
          </div>
        </section>

        <footer className="px-4 pb-28 pt-8 text-sm sm:pb-8">
          <div className="mx-auto flex max-w-5xl flex-col items-center gap-4 text-[var(--t2)]">
            <div className="flex flex-wrap justify-center gap-x-6 gap-y-3">
              {[
                ["Features", "/features"],
                ["Pricing", "/pricing"],
                ["About", "/about"],
                ["Blog", "/blog"],
                ["Contact", "/contact"],
                ["Parent portal", "/parent-portal"],
                ["Privacy", "/privacy"],
                ["Terms", "/terms"],
              ].map(([label, href]) => (
                <Link key={href} href={href} className="hover:text-[var(--t1)]">
                  {label}
                </Link>
              ))}
              <a href="mailto:os@omuto.org" className="hover:text-[var(--t1)]">
                os@omuto.org
              </a>
            </div>
            <p className="text-[var(--t3)]" suppressHydrationWarning>
              &copy; {new Date().getFullYear()} Omuto Foundation · Made in Uganda
            </p>
          </div>
        </footer>

        {/* Always one tap from a conversation on phones */}
        <div
          className={`fixed bottom-0 left-0 right-0 z-50 border-t border-[var(--border)] bg-[var(--surface)] px-4 py-3 sm:hidden ${
            pastHero ? "" : "hidden"
          }`}
        >
          <div className="flex gap-3">
            <Link href="/register" className={`${primaryButton} flex-1 !py-3 text-sm`}>
              Start free trial
            </Link>
            <WhatsAppLink className="border border-[var(--border)] !py-3 text-sm">WhatsApp</WhatsAppLink>
          </div>
        </div>
      </main>
    </PageErrorBoundary>
  );
}
