"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useParentPortal } from "./ParentPortalProvider";

/** Pages that still make sense before a child is linked to the account. */
const OPEN_PATHS = ["/parent-portal", "/parent-portal/messages", "/parent-portal/notices"];

/**
 * Every other page reports on one child. Without one they showed zeros as if
 * they were results ("0% attendance", "fees fully cleared") or loaded forever.
 */
export function ChildRequired({ children }: { children: React.ReactNode }) {
  const path = (usePathname() || "").replace(/\/$/, "");
  const { children: linked, loading } = useParentPortal();

  if (loading || linked.length > 0 || OPEN_PATHS.includes(path)) return <>{children}</>;

  return (
    <div className="mx-auto max-w-md px-4 py-10 text-center">
      <h1 className="text-[17px] font-semibold text-[var(--t1)]">We cannot see your child yet</h1>
      <p className="mt-2 text-[13.5px] leading-6 text-[var(--t3)]">
        Your phone number is not linked to your child at school. Ask the school office to add it, then sign in again.
      </p>
      <Link
        href="/parent-portal/"
        className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-white"
      >
        Back to home
      </Link>
    </div>
  );
}
