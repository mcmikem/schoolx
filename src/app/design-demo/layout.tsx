import { notFound } from "next/navigation";

// Internal design samples with invented figures: never shown to the public.
export default function DesignDemoLayout({ children }: { children: React.ReactNode }) {
  if (process.env.NODE_ENV === "production") notFound();
  return children;
}
