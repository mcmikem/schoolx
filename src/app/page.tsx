import type { Metadata } from "next";
import HomePageClient from "@/components/marketing/HomePageClient";
import { APP_NAME } from "@/lib/app-name";

export const metadata: Metadata = {
  title: `${APP_NAME} | School fees and report cards for Ugandan schools`,
  description:
    "See who has paid, print report cards and mark attendance from any phone. Built for Ugandan schools. 30 days free.",
};

export default function Page() {
  return <HomePageClient />;
}
