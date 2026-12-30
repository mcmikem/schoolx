import type { Metadata } from "next";
import HomePageClient from "@/components/marketing/HomePageClient";
import { APP_NAME } from "@/lib/app-name";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
  title: `School Management System for Uganda | ${APP_NAME}`,
  description:
    "School management software for Ugandan primary and secondary schools: track fees, print report cards and mark attendance from any phone. 30 days free.",
};

export default function Page() {
  return <HomePageClient />;
}
