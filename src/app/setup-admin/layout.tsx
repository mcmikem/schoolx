import { notFound } from "next/navigation";
import { superAdminSetupAllowed } from "@/lib/setup-gate";

// Creating the platform owner is a one-off done by whoever runs the server.
export default function SetupAdminLayout({ children }: { children: React.ReactNode }) {
  if (!superAdminSetupAllowed()) notFound();
  return children;
}
