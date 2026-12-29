"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import AppSplash from "@/components/AppSplash";
import { useAuth } from "@/lib/auth-context";

function getSavedDashboardPath(): string {
  try {
    const value = decodeURIComponent(
      document.cookie.match(/(?:^|;\s*)skoolmate_last_dashboard_path=([^;]*)/)?.[1] || "",
    );
    return /^\/dashboard(?:\/[a-zA-Z0-9._~-]+)*\/?$/.test(value) ? value : "/dashboard/";
  } catch {
    return "/dashboard/";
  }
}

export default function StartPage() {
  const router = useRouter();
  const { user, loading, authInitialized, isDemo } = useAuth();

  useEffect(() => {
    if (!authInitialized || loading) return;
    if (!user && !isDemo) {
      router.replace("/login/");
      return;
    }

    if (user?.role === "super_admin") {
      router.replace("/super-admin/");
    } else if (user?.role === "parent") {
      router.replace("/parent-portal/");
    } else if (user?.role === "student") {
      router.replace("/student-portal/");
    } else {
      router.replace(getSavedDashboardPath());
    }
  }, [authInitialized, isDemo, loading, router, user]);

  return <AppSplash />;
}
