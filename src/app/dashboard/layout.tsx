"use client";
import dynamic from "next/dynamic";
import { Suspense, useEffect, useRef, useState } from "react";
import ExpiredNotice from "@/components/dashboard/ExpiredNotice";
import PhoneTables from "@/components/dashboard/PhoneTables";
import MobileBottomNav from "@/components/dashboard/MobileBottomNav";
import SidebarShell from "@/components/dashboard/SidebarShell";
import TopBar from "@/components/dashboard/TopBar";
import TrialBanner from "@/components/dashboard/TrialBanner";
import ErrorBoundary from "@/components/ErrorBoundary";
import { OfflineModeBanner } from "@/components/OfflineModeBanner";
import { PageErrorBoundary } from "@/components/PageErrorBoundary";
import { StorageWarning } from "@/components/StorageWarning";
import { useToast } from "@/components/Toast";
import { AcademicProvider } from "@/lib/academic-context";
import { useAuth } from "@/lib/auth-context";
import { NotificationsProvider } from "@/lib/notifications";

const OnboardingFlow = dynamic(() => import("@/components/onboarding/OnboardingFlow"), {
  ssr: false,
  loading: () => null,
});
const PostOnboardingSetup = dynamic(() => import("@/components/onboarding/PostOnboardingSetup"), {
  ssr: false,
  loading: () => null,
});
const GoLiveGate = dynamic(() => import("@/components/GoLiveGate"), { ssr: false, loading: () => null });
const PWAInstallPrompt = dynamic(() => import("@/components/PWAInstallPrompt").then((m) => m.PWAInstallPrompt), {
  ssr: false,
  loading: () => null,
});

import { motion } from "framer-motion";
import { usePathname, useRouter } from "next/navigation";
import { ReactQueryProvider } from "@/app/providers/ReactQueryProvider";
import { getPageTitle, useAccessControl } from "@/components/dashboard/AccessControlGuard";
import MaterialIcon from "@/components/MaterialIcon";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { MinimalLoadingScreen, StuckLoadingOverlay, TopLoadingBar } from "@/components/ui/Skeleton";
import { SidebarProvider, useSidebar } from "@/contexts/SidebarContext";
import { OFFLINE_USER_KEY } from "@/lib/auth-context-types";
import { readDemoStorage } from "@/lib/auth-demo";
import { useSessionTimeout } from "@/lib/useSessionTimeout";

const OwlAssistant = dynamic(() => import("@/components/OwlAssistant"), { ssr: false });
// CommandPalette removed — GlobalSearch is now the single search system (see src/components/GlobalSearch.tsx)
const GuidedTour = dynamic(() => import("@/components/dashboard/GuidedTour"), { ssr: false });

import { supabase } from "@/lib/supabase";

function hasCompletedSetupProgress(value: unknown): boolean {
  if (!value) return false;
  try {
    const parsed = typeof value === "string" ? JSON.parse(value) : value;
    const completed =
      typeof parsed === "object" && parsed !== null && "completed" in parsed
        ? (parsed as { completed?: unknown }).completed
        : null;
    return Array.isArray(completed) && completed.length > 0;
  } catch {
    return false;
  }
}

const SECTION_LABELS: Record<string, { label: string; icon: string }> = {
  students: { label: "Students", icon: "group" },
  attendance: { label: "Attendance", icon: "how_to_reg" },
  grades: { label: "Grades", icon: "grade" },
  fees: { label: "Fees", icon: "payments" },
  messages: { label: "Messages", icon: "sms" },
  reports: { label: "Reports", icon: "bar_chart" },
  staff: { label: "Staff", icon: "badge" },
  settings: { label: "Settings", icon: "settings" },
  discipline: { label: "Discipline", icon: "gavel" },
  analytics: { label: "Analytics", icon: "insights" },
  assets: { label: "Assets", icon: "inventory" },
  export: { label: "Export", icon: "file_download" },
  import: { label: "Import", icon: "file_upload" },
  audit: { label: "Audit", icon: "fact_check" },
  timetable: { label: "Timetable", icon: "calendar_today" },
  exams: { label: "Exams", icon: "quiz" },
  library: { label: "Library", icon: "menu_book" },
  transport: { label: "Transport", icon: "directions_bus" },
  dorm: { label: "Dorm", icon: "hotel" },
  health: { label: "Health", icon: "health_and_safety" },
  notices: { label: "Notices", icon: "campaign" },
  payroll: { label: "Payroll", icon: "account_balance_wallet" },
  cashbook: { label: "Cashbook", icon: "book" },
  budget: { label: "Budget", icon: "savings" },
  invoicing: { label: "Invoicing", icon: "receipt_long" },
  idcards: { label: "ID Cards", icon: "badge" },
};

function buildBreadcrumbs(pathname: string, pageTitle: string): { label: string; href?: string; icon?: string }[] {
  const items: { label: string; href?: string; icon?: string }[] = [
    { label: "Dashboard", href: "/dashboard", icon: "dashboard" },
  ];
  if (!pathname || pathname === "/dashboard" || pathname === "/dashboard/") return items;
  const trimmed = pathname.replace(/^\/dashboard\/?/, "");
  if (!trimmed) return items;
  const parts = trimmed.split("/").filter(Boolean);
  const sectionKey = parts[0];
  const section = SECTION_LABELS[sectionKey];
  // Always link the section
  if (section) {
    const sectionHref = `/dashboard/${sectionKey}`;
    if (parts.length === 1) {
      items.push({ label: section.label, icon: section.icon });
      return items;
    }
    items.push({ label: section.label, href: sectionHref, icon: section.icon });
    // Build intermediate crumbs for nested routes like /students/[id]/admission-package
    let acc = sectionHref;
    for (let i = 1; i < parts.length - 1; i++) {
      acc += `/${parts[i]}`;
      const label = parts[i].replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
      // For UUID-like ids, show trimmed id
      const display = /^[0-9a-f-]{8,}$/i.test(label) ? `${label.slice(0, 8)}…` : label;
      items.push({ label: display, href: acc });
    }
    // Last segment is the page title (from getPageTitle) but fallback to prettified segment
    const lastLabel =
      pageTitle && pageTitle !== "Dashboard"
        ? pageTitle
        : parts[parts.length - 1].replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    items.push({ label: lastLabel });
  } else {
    // Fallback: build up to 3 levels generically
    let acc = "/dashboard";
    for (let i = 0; i < parts.length; i++) {
      acc += `/${parts[i]}`;
      const isLast = i === parts.length - 1;
      const label =
        isLast && pageTitle ? pageTitle : parts[i].replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
      items.push({ label, href: isLast ? undefined : acc });
    }
  }
  return items.slice(0, 6);
}

function SessionTimeoutWarning({ remainingTime, onExtend }: { remainingTime: number; onExtend: () => void }) {
  const minutes = Math.floor(remainingTime / 60000);
  const seconds = Math.floor((remainingTime % 60000) / 1000);
  const timeStr = minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label="Session timeout warning"
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center overflow-y-auto bg-black/50 p-3 sm:p-4"
    >
      <div className="bg-[var(--surface)] rounded-[var(--r)] shadow-[var(--sh3)] p-6 max-w-sm w-full max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-2rem)] overflow-y-auto my-auto text-center">
        <div className="flex justify-center mb-3">
          <div className="w-12 h-12 rounded-full bg-yellow-100 flex items-center justify-center">
            <MaterialIcon icon="timer" className="text-yellow-600 text-2xl" />
          </div>
        </div>
        <h2 className="text-lg font-semibold text-[var(--t1)] mb-1">Session Expiring Soon</h2>
        <p className="text-sm text-[var(--t2)] mb-4">
          You will be signed out in <span className="font-bold text-[var(--red)]">{timeStr}</span> due to inactivity.
        </p>
        <button
          onClick={onExtend}
          className="w-full py-2.5 px-4 rounded-xl bg-[var(--primary)] text-white font-medium text-sm hover:opacity-90 transition-opacity"
        >
          Stay Signed In
        </button>
      </div>
    </div>
  );
}

function DashboardContent({ children }: { children: React.ReactNode }) {
  const { user, school, loading, authInitialized, isDemo, isTrialExpired, signOut } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const hasRedirectedRef = useRef(false);
  const { close: closeSidebar } = useSidebar();

  useAccessControl();

  // Auth redirect guard — runs once after initial auth check resolves.
  // Uses a ref to prevent re-firing if loading/user state changes later
  // (e.g. token refresh, visibility change) which would cause redirect loops.
  useEffect(() => {
    if (hasRedirectedRef.current) return;
    if (!authInitialized || loading) return;
    if (user || isDemo) return;

    // A demo session can still be hydrating when this runs.
    //
    // checkUser() arms a 2s safety timer that sets authInitialized without
    // touching user or isDemo. If that timer wins the race against demo
    // hydration, this guard sees "auth finished, nobody signed in" and bounces
    // to /login -- which is why demo mode could never be reached in a browser
    // at all. The stored session is the authority on whether a browser belongs
    // to a demo user, so ask it directly instead of inferring from state that
    // is still settling.
    if (readDemoStorage() !== null) return;

    // Offline: a session read cannot succeed, and a client-side replace()
    // fails its RSC fetch and leaves a blank page. The auth provider restores
    // the cached profile itself; wait for it. Without a cache there is no one
    // signed in, so do a real document navigation (the service worker serves
    // the cached /login page or offline.html).
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      let hasCachedProfile = false;
      try {
        const cached = localStorage.getItem(OFFLINE_USER_KEY);
        hasCachedProfile = !!cached && !!JSON.parse(cached)?.id;
      } catch {
        hasCachedProfile = false;
      }
      if (hasCachedProfile) return;
      hasRedirectedRef.current = true;
      window.location.replace("/login");
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (cancelled || hasRedirectedRef.current) return;

        // Session exists; avoid false login redirect during transient profile lag.
        if (session?.user?.id) return;

        hasRedirectedRef.current = true;
        router.replace("/login");
      } catch {
        if (cancelled || hasRedirectedRef.current) return;
        hasRedirectedRef.current = true;
        router.replace("/login");
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [authInitialized, loading, user, isDemo, router]);

  const isNoAccessPage = !!pathname?.startsWith("/dashboard/no-access");

  // Role-based redirect — parents and super_admin should not see dashboard.
  useEffect(() => {
    if (hasRedirectedRef.current) return;
    if (!authInitialized || loading || !user || isDemo) return;
    // The parent-portal guard bounces plan-limited parents here; exempt it so
    // they land on the access screen instead of orbiting /parent-portal → here.
    if (pathname?.startsWith("/dashboard/no-access")) return;

    if (user.role === "parent") {
      hasRedirectedRef.current = true;
      router.replace("/parent-portal");
      return;
    }

    if (user.role === "student") {
      hasRedirectedRef.current = true;
      router.replace("/student-portal");
      return;
    }

    if (user.role === "super_admin") {
      hasRedirectedRef.current = true;
      router.replace("/super-admin");
      return;
    }
  }, [authInitialized, loading, user, isDemo, router]);

  // Dynamic page title based on path
  useEffect(() => {
    const segments = pathname.split("/").filter(Boolean);
    const lastSegment = segments[segments.length - 1] || "Dashboard";
    const title = lastSegment.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    document.title = `${title} — SkoolMate OS`;
  }, [pathname]);

  const handleSignOut = async () => {
    sessionStorage.removeItem("lastDeniedPath");
    try {
      await signOut();
      toast.success("Signed out successfully");
    } catch {
      toast.error("Failed to sign out. Please try again.");
    }
  };

  // Close sidebar on every navigation (pathname change) to fix mobile stuck-open bug
  useEffect(() => {
    closeSidebar();
  }, [pathname, closeSidebar]);

  const handleNavigate = () => {
    closeSidebar();
  };

  const pageTitle = getPageTitle(pathname || "/dashboard");
  const breadcrumbItems = buildBreadcrumbs(pathname || "/dashboard", pageTitle);
  const currentPath = pathname || (typeof window !== "undefined" ? window.location.pathname : "");

  // The installed PWA opens at /start/. Remember the last dashboard page in a
  // same-site cookie so the server can send the launch straight there without
  // showing the marketing page or waiting for client-side auth restoration.
  useEffect(() => {
    if ((!user && !isDemo) || !currentPath.startsWith("/dashboard")) return;
    if (!/^\/dashboard(?:\/[a-zA-Z0-9._~-]+)*\/?$/.test(currentPath)) return;
    document.cookie = `skoolmate_last_dashboard_path=${encodeURIComponent(currentPath)}; Path=/; Max-Age=2592000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
  }, [currentPath, user, isDemo]);

  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showPostSetup, setShowPostSetup] = useState(false);
  const [showGoLive, setShowGoLive] = useState(false);
  const [setupDiscovery, setSetupDiscovery] = useState<{
    schoolId: string;
    status: "existing" | "new" | "unknown";
  } | null>(null);
  const [showDeferredChrome, setShowDeferredChrome] = useState(false);
  const [rememberSession, setRememberSession] = useState(true);
  const [loadingTimedOut, setLoadingTimedOut] = useState(false);
  const showInlineLoading = loading && !!user && !loadingTimedOut;
  const showStuckLoading = loading && !!user && loadingTimedOut;
  const isBillingPath = Boolean(
    currentPath.startsWith("/dashboard/settings") ||
      currentPath.startsWith("/dashboard/billing") ||
      currentPath.startsWith("/dashboard/pricing") ||
      currentPath.startsWith("/dashboard/fees") ||
      currentPath.startsWith("/dashboard/payment-plans"),
  );
  const isDashboardHome = currentPath === "/dashboard" || currentPath === "/dashboard/";

  useEffect(() => {
    if (!user && !isDemo) return;
    let fallbackTimer: ReturnType<typeof setTimeout> | undefined;
    const idleWindow = window as Window & {
      requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (idleWindow.requestIdleCallback) {
      const idleId = idleWindow.requestIdleCallback(() => setShowDeferredChrome(true), { timeout: 1800 });
      return () => idleWindow.cancelIdleCallback?.(idleId);
    }
    fallbackTimer = setTimeout(() => setShowDeferredChrome(true), 1200);
    return () => {
      if (fallbackTimer) clearTimeout(fallbackTimer);
    };
  }, [user, isDemo]);

  const schoolData = (school as unknown as Record<string, unknown>) || null;
  const hasOperationalStudentData = Number(schoolData?.student_count || 0) > 0;
  const hasOnboardingMarker = Boolean(
    schoolData?.onboarding_completed ||
      schoolData?.onboarding_complete ||
      hasCompletedSetupProgress(schoolData?.setup_progress) ||
      hasOperationalStudentData,
  );
  const needsSetupDiscovery = Boolean(school?.id && user?.role === "school_admin" && !hasOnboardingMarker);
  const currentSetupDiscovery = setupDiscovery?.schoolId === school?.id ? setupDiscovery : null;
  const onboardingCompleted = hasOnboardingMarker || currentSetupDiscovery?.status === "existing";
  const canDecideSetup = !needsSetupDiscovery || currentSetupDiscovery !== null;
  const canShowInitialSetup = canDecideSetup && (!needsSetupDiscovery || currentSetupDiscovery?.status === "new");

  useEffect(() => {
    if (!needsSetupDiscovery || !school?.id) return;
    const schoolId = school.id;
    let cancelled = false;
    setSetupDiscovery((current) => (current?.schoolId === schoolId ? current : null));

    fetch("/api/setup-progress/", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok || !payload?.success) throw new Error("Setup status unavailable");
        return payload.data;
      })
      .then((data) => {
        if (cancelled) return;
        setSetupDiscovery({
          schoolId,
          status: data?.has_existing_data === true ? "existing" : "new",
        });
      })
      .catch(() => {
        // If status cannot be verified, keep the returning user in the
        // dashboard instead of interrupting them with a possibly false setup.
        if (!cancelled) setSetupDiscovery({ schoolId, status: "unknown" });
      });

    return () => {
      cancelled = true;
    };
  }, [needsSetupDiscovery, school?.id]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const remember = localStorage.getItem("remember_session");
    setRememberSession(remember !== "false");
  }, []);

  // Session timeout – only active for real authenticated users (not demo)
  const { showWarning, remainingTime, extendSession } = useSessionTimeout({
    enabled: !!user && !isDemo && !loading && !rememberSession,
    onTimeout: async () => {
      await signOut();
    },
  });

  useEffect(() => {
    if (!loading) {
      setLoadingTimedOut(false);
      return;
    }
    const timer = setTimeout(() => {
      setLoadingTimedOut(true);
    }, 3000);
    return () => clearTimeout(timer);
  }, [loading]);

  useEffect(() => {
    const onboardingSessionKey =
      typeof window !== "undefined" && school?.id && user?.id ? `onboarding_shown_${school.id}|${user.id}` : null;

    if (needsSetupDiscovery && !canDecideSetup) {
      setShowOnboarding(false);
      setShowPostSetup(false);
      setShowGoLive(false);
      return;
    }

    if (
      school &&
      canShowInitialSetup &&
      !onboardingCompleted &&
      user?.role === "school_admin" &&
      !isBillingPath &&
      isDashboardHome
    ) {
      // Avoid reopening onboarding on every refresh/navigation in a session.
      const alreadyShown =
        typeof window !== "undefined" && onboardingSessionKey ? sessionStorage.getItem(onboardingSessionKey) : null;

      if (!alreadyShown && onboardingSessionKey) {
        sessionStorage.setItem(onboardingSessionKey, "1");
        setShowOnboarding(true);
      } else {
        setShowOnboarding(false);
      }
      setShowPostSetup(false);
    } else if (school && onboardingCompleted && user?.role === "school_admin" && isDashboardHome) {
      setShowOnboarding(false);
      if (typeof window !== "undefined" && onboardingSessionKey) {
        sessionStorage.removeItem(onboardingSessionKey);
      }
      // Returning admins should not get the optional setup panel again on
      // every fresh browser session. It opens immediately after a new school
      // completes the full onboarding flow below.
      setShowGoLive(false);
    } else {
      setShowOnboarding(false);
      setShowPostSetup(false);
      setShowGoLive(false);
    }
  }, [
    currentPath,
    isDashboardHome,
    onboardingCompleted,
    canDecideSetup,
    canShowInitialSetup,
    needsSetupDiscovery,
    user?.role,
    user?.id,
    school?.id,
    isBillingPath,
  ]);

  // Marketers bypass the school-oriented dashboard layout entirely.
  // They see their own dashboard without the school sidebar, TopBar,
  // breadcrumbs, or other school-specific chrome — similar to super_admin.
  if (user?.role === "marketer" && !isDemo) {
    return (
      <ErrorBoundary>
        <PageErrorBoundary>
          <Suspense
            fallback={
              <div className="flex justify-center p-8">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-900" />
              </div>
            }
          >
            {children}
          </Suspense>
        </PageErrorBoundary>
      </ErrorBoundary>
    );
  }

  // Show minimal loading bar while auth is initializing.
  if (!authInitialized) {
    return <MinimalLoadingScreen />;
  }

  // Auth initialized and no user — redirect guard above will fire.
  if (!user && !isDemo) {
    return null;
  }

  // Auth timed out or not resolved — redirect to login.
  if (!user && !isDemo) {
    return null; // redirect guard above will fire
  }

  return (
    <ErrorBoundary>
      {showInlineLoading && <TopLoadingBar />}
      {showStuckLoading && <StuckLoadingOverlay />}
      {showWarning && <SessionTimeoutWarning remainingTime={remainingTime} onExtend={extendSession} />}
      {isTrialExpired && <ExpiredNotice />}

      {showOnboarding && !isBillingPath && (
        <OnboardingFlow
          onComplete={() => {
            setShowOnboarding(false);
            setShowPostSetup(true);
          }}
          onDismiss={() => {
            setShowOnboarding(false);
            toast.info("Setup is hidden for this session. You can continue and complete it later.");
          }}
        />
      )}

      {showPostSetup && !showOnboarding && (
        <PostOnboardingSetup
          onComplete={() => {
            setShowPostSetup(false);
            setShowGoLive(true);
          }}
        />
      )}

      {showGoLive && !showOnboarding && !showPostSetup && (
        <GoLiveGate
          onDismiss={() => {
            setShowGoLive(false);
            if (typeof window !== "undefined" && school?.id && user?.id) {
              sessionStorage.setItem(`golive_shown_${school.id}|${user.id}`, "1");
            }
          }}
        />
      )}

      <div className="bg-motif dashboard-shell flex min-h-screen bg-[var(--bg)]">
        <SidebarShell onNavigate={handleNavigate} />
        <SidebarOverlay />

        <main
          id="main-content"
          data-tour="dashboard-main"
          className="main-content mobile-container flex-1 flex flex-col min-h-screen"
        >
          <TopBar pageTitle={pageTitle} onSignOut={handleSignOut} />
          <OfflineModeBanner />
          <StorageWarning />
          {breadcrumbItems.length > 1 && (
            <div className="dashboard-breadcrumbs hidden sm:block px-4 sm:px-6 py-2 border-b border-[var(--border)] bg-[var(--surface)]">
              <Breadcrumbs items={breadcrumbItems} />
            </div>
          )}
          <TrialBanner />
          {showDeferredChrome && <GuidedTour />}
          <PageErrorBoundary>
            <Suspense
              fallback={
                <div className="flex justify-center p-8">
                  <div className="h-8 w-8 rounded-full border-2 border-[var(--primary)] border-t-transparent" />
                </div>
              }
            >
              <motion.div
                key={pathname}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18, ease: "easeOut" }}
              >
                {/* Parents and students are being redirected to their portal;
                    rendering the staff page first flashed it and its errors. */}
                {!isDemo && (user?.role === "parent" || user?.role === "student") && !isNoAccessPage ? null : children}
              </motion.div>
            </Suspense>
          </PageErrorBoundary>
          <footer className="mt-auto px-4 py-3 border-t border-[var(--border)] bg-[var(--surface)] text-center">
            <p className="text-xs text-[var(--t4)]">
              Developed by <span className="font-semibold text-[var(--t3)]">IMAC Technologies</span> · Powered by{" "}
              <a
                href="https://omuto.org"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[var(--t3)] hover:underline"
              >
                Omuto Foundation
              </a>
            </p>
          </footer>
        </main>
      </div>

      <MobileBottomNav />
      <PhoneTables />
      {showDeferredChrome && (
        <>
          <OwlAssistant />
          <PWAInstallPrompt />
        </>
      )}
    </ErrorBoundary>
  );
}

function SidebarOverlay() {
  const { isOpen, close } = useSidebar();
  return (
    <button
      type="button"
      className={`sidebar-overlay ${isOpen ? "visible" : ""}`}
      aria-label="Close navigation"
      onClick={close}
    />
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <ReactQueryProvider>
      <AcademicProvider>
        <NotificationsProvider>
          <SidebarProvider>
            <DashboardContent>{children}</DashboardContent>
          </SidebarProvider>
        </NotificationsProvider>
      </AcademicProvider>
    </ReactQueryProvider>
  );
}
