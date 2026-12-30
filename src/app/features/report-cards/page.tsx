import type { Metadata } from "next";
import Link from "next/link";
import SkoolMateLogo from "@/components/SkoolMateLogo";
import { ReportCardPreview } from "@/components/marketing/ReportCardPreview";
import { SAMPLE_REPORT_CARDS } from "@/components/marketing/sample-report-cards";
import { APP_NAME } from "@/lib/app-name";

const title = `School Report Card Samples & UCE Grading Guide, Uganda | ${APP_NAME}`;
const description =
  "See sample nursery, primary and lower secondary report cards printed by SkoolMate OS, and how the new lower secondary grades A to E work.";

export const metadata: Metadata = {
  alternates: { canonical: "/features/report-cards/" },
  title,
  description,
  openGraph: { title, description, images: [{ url: "/og-image.png", width: 1200, height: 630 }] },
};

const UCE_LEVELS = [
  ["A", "Exceptional"],
  ["B", "Outstanding"],
  ["C", "Satisfactory"],
  ["D", "Basic"],
  ["E", "Elementary"],
];

export default function ReportCardSamplesPage() {
  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--t1)]">
      <header className="border-b border-[var(--border)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <Link href="/" aria-label={`${APP_NAME} home`}>
            <SkoolMateLogo />
          </Link>
          <Link href="/register" className="inline-flex min-h-11 items-center font-semibold text-[var(--brand-ink)]">
            Start free trial
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-10">
        <h1 className="text-3xl font-bold md:text-4xl">Report cards your school can print</h1>
        <p className="mt-3 max-w-2xl text-[var(--t2)]">
          Enter the marks once. These samples are drawn by the same code that prints your cards. The school and pupils
          are made up.
        </p>

        <div className="mt-8 grid gap-10 md:grid-cols-2 md:gap-8">
          {SAMPLE_REPORT_CARDS.map((card) => (
            <section key={card.id} aria-labelledby={`sample-${card.id}`}>
              <h2 id={`sample-${card.id}`} className="mb-3 font-semibold">
                {card.label}
              </h2>
              <ReportCardPreview title={`Sample ${card.label} report card`} html={card.html} />
            </section>
          ))}
        </div>

        <section className="mt-16 max-w-2xl" aria-labelledby="uce-grades">
          <h2 id="uce-grades" className="text-2xl font-bold">
            How lower secondary (UCE) grading works
          </h2>
          <p className="mt-3 text-[var(--t2)]">
            Under the new curriculum each subject gets a letter. School-based continuous assessment counts for 20% and
            the final examination for 80%. Candidates also need a project work score to qualify for the certificate.
          </p>
          <table className="mt-4 w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-[var(--border)]">
                <th className="py-2 pr-4">Grade</th>
                <th className="py-2">Achievement level</th>
              </tr>
            </thead>
            <tbody>
              {UCE_LEVELS.map(([grade, level]) => (
                <tr key={grade} className="border-b border-[var(--border)]">
                  <td className="py-2 pr-4 font-bold">{grade}</td>
                  <td className="py-2">{level}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-sm text-[var(--t3)]">
            A summary for schools, not an official rule book. Confirm the current rules with{" "}
            <a href="https://uneb.ac.ug/" className="underline" rel="noreferrer" target="_blank">
              UNEB
            </a>
            .
          </p>
        </section>
      </main>
    </div>
  );
}
