"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import GlobalSearch from "@/components/GlobalSearch";
import MaterialIcon from "@/components/MaterialIcon";
import { useToast } from "@/components/Toast";
import { useSidebar } from "@/contexts/SidebarContext";
import { useAcademic } from "@/lib/academic-context";
import { useAuth } from "@/lib/auth-context";
import { logger } from "@/lib/logger";
import { askOwly } from "@/lib/owly-bus";
import { useNotifications } from "@/lib/notifications";
import { usePerformanceMode } from "@/lib/performance-mode";
import { canOpenSettingsPage } from "@/lib/role-tab-access";
import { canAccess, type UserRole } from "@/lib/roles";
import { useTheme } from "@/lib/theme-context";
import { useSyncStatus } from "@/lib/useSyncStatus";

/** The dashboard each role lands on, and what to call it in a list. */
const DASHBOARD_FOR_ROLE: Record<string, string> = {
  teacher: "teacher",
  headmaster: "headmaster",
  dean_of_studies: "dean_of_studies",
  bursar: "bursar",
  secretary: "secretary",
  dorm_master: "dorm_master",
  school_admin: "headmaster",
};

const DASHBOARD_LABEL: Record<string, string> = {
  teacher: "Teacher",
  headmaster: "Headmaster",
  dean_of_studies: "Director of Studies",
  bursar: "Bursar",
  secretary: "Secretary",
  dorm_master: "Dorm Master/Mistress",
};

type DashboardNotification = {
  id: string;
  type?: string;
  title: string;
  message: string;
  created_at: string;
  link?: string;
  read: boolean;
};

/** Exported for tests only — the nudge is pure, and the last attempt at
 *  changing it went unnoticed precisely because nothing pinned its behaviour. */
export const getNextStepForRoleForTest = getNextStepForRole;

function getNextStepForRole(
  path: string,
  role: UserRole | undefined,
): {
  label: string;
  href: string;
  icon: string;
} {
  if (!role) {
    return { label: "Back to dashboard", href: "/dashboard", icon: "dashboard" };
  }

  const candidates = [
    {
      allowed: canAccess(role, "students"),
      when: path === "/dashboard",
      step: { label: "Add students", href: "/dashboard/students", icon: "person_add" },
    },
    {
      allowed: canAccess(role, "attendance"),
      when: path.startsWith("/dashboard/students"),
      step: { label: "Take attendance", href: "/dashboard/attendance", icon: "how_to_reg" },
    },
    {
      allowed: canAccess(role, "fees"),
      when: path.startsWith("/dashboard/attendance"),
      step: { label: "Record fees", href: "/dashboard/fees", icon: "payments" },
    },
    {
      allowed: canAccess(role, "messages"),
      when: path.startsWith("/dashboard/fees"),
      step: { label: "Send reminders", href: "/dashboard/messages", icon: "sms" },
    },
    {
      allowed: canAccess(role, "messages"),
      when: path.startsWith("/dashboard/messages"),
      step: { label: "View notices", href: "/dashboard/notices", icon: "campaign" },
    },
  ] as const;

  for (const candidate of candidates) {
    if (candidate.when && candidate.allowed) {
      return candidate.step;
    }
  }

  if (canAccess(role, "attendance")) {
    return { label: "Take attendance", href: "/dashboard/attendance", icon: "how_to_reg" };
  }

  if (canAccess(role, "fees")) {
    return { label: "Record fees", href: "/dashboard/fees", icon: "payments" };
  }

  if (canAccess(role, "reports")) {
    return { label: "Open reports", href: "/dashboard/reports", icon: "bar_chart" };
  }

  if (path === "/dashboard") {
    return { label: "Back to dashboard", href: "/dashboard", icon: "dashboard" };
  }

  return { label: "Back to dashboard", href: "/dashboard", icon: "dashboard" };
}

function priorityFor(type: DashboardNotification["type"]): "high" | "medium" | "low" {
  switch (type) {
    case "warning":
    case "error":
      return "high";
    case "attendance":
    case "payment":
      return "medium";
    default:
      return "low";
  }
}

function priorityChip(priority: "high" | "medium" | "low") {
  const config: Record<"high" | "medium" | "low", { label: string; className: string }> = {
    high: { label: "Needs action", className: "bg-[var(--red-soft)] text-[var(--red-ink)]" },
    medium: { label: "Attention", className: "bg-[var(--amber-soft)] text-[var(--amber-ink)]" },
    low: { label: "FYI", className: "bg-[var(--surface-container-low)] text-[var(--t3)]" },
  };
  const c = config[priority];
  return (
    <span
      className={`inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider rounded-full px-2 py-0.5 ${c.className}`}
    >
      {c.label}
    </span>
  );
}

function NotificationsPanel({
  open,
  onClose,
  notifications,
  onDismiss,
}: {
  open: boolean;
  onClose: () => void;
  notifications: DashboardNotification[];
  onDismiss: (id: string) => void;
}) {
  const notifRouter = useRouter();
  if (!open) return null;

  const attentionCount = notifications.filter((n) => !n.read && priorityFor(n.type) === "high").length;

  return (
    <div className="absolute top-full right-0 mt-2 bg-[var(--surface)] border border-[var(--border)] rounded-[20px] shadow-[var(--sh3)] min-w-[300px] max-w-[min(360px,calc(100vw-2rem))] z-50 overflow-hidden isolate">
      <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between">
        <span className="text-[13px] font-semibold text-[var(--t1)]">Notifications</span>
        <div className="flex items-center gap-2">
          <span className="text-xs text-[var(--t3)]">{notifications.length} items</span>
          {attentionCount > 0 && (
            <span className="text-[10px] font-bold text-[var(--red)] flex items-center gap-1">
              <span style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--red)" }} aria-hidden />
              {attentionCount} needs action
            </span>
          )}
        </div>
      </div>
      <div className="max-h-[320px] overflow-y-auto">
        {notifications.length === 0 && (
          <div className="px-4 py-[18px] text-[12px] text-[var(--t3)]">
            You are caught up. No urgent items right now.
          </div>
        )}
        {notifications.map((n) => {
          let icon = "notifications";
          let color = "var(--primary)";

          switch (n.type) {
            case "warning":
              icon = "warning";
              color = "var(--amber)";
              break;
            case "error":
              icon = "error";
              color = "var(--red)";
              break;
            case "success":
              icon = "check_circle";
              color = "var(--green)";
              break;
            case "payment":
              icon = "payments";
              color = "var(--green)";
              break;
            case "attendance":
              icon = "how_to_reg";
              color = "var(--amber)";
              break;
          }

          const priority = priorityFor(n.type);

          return (
            <button
              type="button"
              key={n.id}
              className={`w-full text-left flex gap-3 px-4 py-3.5 border-b border-[var(--border)] hover:bg-[var(--surface-container-low)] transition-colors ${!n.read ? "bg-[var(--primary)]/10 font-medium" : ""} ${priority === "high" ? "border-l-2 border-l-[var(--red)]" : ""}`}
              onClick={() => {
                if (!n.read) onDismiss(n.id);
                if (n.link) notifRouter.push(n.link);
              }}
            >
              <div
                className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
                style={{ background: `color-mix(in srgb, ${color} 18%, transparent)` }}
              >
                <MaterialIcon icon={icon} style={{ fontSize: 16, color: color }} />
              </div>
              <div className="flex-1 min-w-0 cursor-pointer">
                <div className="flex items-center justify-between gap-2">
                  <div className={`text-xs text-[var(--t1)] ${!n.read ? "font-bold" : "font-semibold"}`}>{n.title}</div>
                  {priority !== "low" && priorityChip(priority)}
                </div>
                <div className="text-xs text-[var(--t3)] mt-0.5 truncate">{n.message}</div>
                <div className="text-xs text-[var(--t4)] mt-1">
                  {new Date(n.created_at).toLocaleTimeString("en-US", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </div>
              </div>
              {!n.read && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onDismiss(n.id);
                  }}
                  className="text-[var(--t4)] hover:text-[var(--t2)] transition-colors self-start mt-1 p-1"
                  aria-label="Mark as read"
                >
                  <MaterialIcon icon="check" style={{ fontSize: 14 }} />
                </button>
              )}
            </button>
          );
        })}
      </div>
      {notifications.length > 0 && (
        <button
          onClick={() => {
            notifications.forEach((n) => !n.read && onDismiss(n.id));
            onClose();
          }}
          className="w-full block px-4 py-[10px] text-center text-xs text-[var(--primary)] font-medium border-t border-[var(--border)] bg-[var(--surface-container-low)] transition-colors no-underline hover:bg-[var(--bg)]"
        >
          Mark all as read
        </button>
      )}
    </div>
  );
}

function UserMenu({ open, onClose, onSignOut }: { open: boolean; onClose: () => void; onSignOut: () => void }) {
  const { user, school } = useAuth();
  const performance = usePerformanceMode();
  const schoolName = school?.name || "School";

  /**
   * The screens this person can land on.
   *
   * A headmaster who also teaches has two hats and two dashboards, and the
   * app has to pick one when they sign in. It used to pick for them, every
   * time, and there was no way to change it -- so a headmaster who wanted to
   * enter marks for their class had to sign out and back in as a teacher.
   */
  const switchableScreens =
    (user?.roles?.length ?? 0) > 1 ? (user?.roles ?? []).filter((role) => DASHBOARD_FOR_ROLE[role]) : [];

  const switchScreen = async (role: string) => {
    try {
      const { supabase } = await import("@/lib/supabase");
      const { error } = await supabase.from("users").update({ preferred_dashboard: role }).eq("id", user!.id);
      if (error) throw error;
      onClose();
      // The dashboard is chosen on the way in, so the change has to land
      // before the next screen is drawn.
      window.location.reload();
    } catch (switchError) {
      logger.error("[TopBar] Could not switch the dashboard", switchError);
    }
  };

  if (!open) return null;

  return (
    <div className="absolute top-full right-0 mt-2 bg-[var(--surface)] border border-[var(--border)] rounded-[20px] shadow-[var(--sh3)] min-w-[240px] max-w-[min(300px,calc(100vw-2rem))] z-50 overflow-hidden isolate">
      <div className="px-4 py-3 border-b border-[var(--border)]">
        <div className="text-[13px] font-bold text-[var(--t1)] truncate" title={schoolName}>
          {schoolName}
        </div>
        <div className="text-xs text-[var(--t3)] truncate">{user?.role?.replace("_", " ") || "User"}</div>
      </div>
      {switchableScreens.length > 1 && (
        <>
          <p className="px-4 pt-3 text-[11px] font-black uppercase tracking-[0.14em] text-[var(--t3)]">Open as</p>
          {switchableScreens.map((role) => (
            <button
              key={role}
              type="button"
              onClick={() => void switchScreen(role)}
              className={`w-full flex items-center gap-2 px-4 py-[10px] text-[13px] text-left transition-colors ${
                user?.preferred_dashboard === role
                  ? "font-bold text-[var(--primary)] bg-[var(--primary-50)]"
                  : "text-[var(--t2)] hover:bg-[var(--bg)]"
              }`}
            >
              <MaterialIcon icon="dashboard" style={{ fontSize: 16 }} />
              {DASHBOARD_LABEL[role] || role}
              {user?.preferred_dashboard === role ? (
                <span className="ml-auto text-[10px] font-black uppercase">Now</span>
              ) : null}
            </button>
          ))}
          <div className="border-t border-[var(--border)]" />
        </>
      )}
      <Link
        href="/dashboard/learn"
        onClick={onClose}
        className="flex min-h-12 items-center gap-2 px-4 py-3 text-base text-[var(--t2)] no-underline hover:bg-[var(--bg)]"
      >
        <MaterialIcon icon="help_outline" size={20} />
        Help: learn step by step
      </Link>
      <label className="flex items-center justify-between gap-2 px-4 py-2 text-sm text-[var(--t2)]">
        <span>Performance mode</span>
        <select
          aria-label="Performance mode"
          value={performance.mode}
          onChange={(event) => performance.setMode(event.target.value as "auto" | "lite" | "full")}
          className="min-h-11 max-w-24 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2"
        >
          <option value="auto">Auto</option>
          <option value="lite">Lite</option>
          <option value="full">Full</option>
        </select>
      </label>
      {canOpenSettingsPage(user?.role) && (
        <Link
          href="/dashboard/settings"
          onClick={onClose}
          className="flex items-center gap-2 px-4 py-[10px] text-[13px] text-[var(--t2)] no-underline hover:bg-[var(--bg)] transition-colors"
        >
          <MaterialIcon icon="settings" style={{ fontSize: 16 }} />
          Settings
        </Link>
      )}
      <div className="border-t border-[var(--border)]" />
      <button
        onClick={onSignOut}
        className="w-full flex items-center gap-2 px-4 py-[10px] text-[13px] text-[var(--red)] hover:bg-[var(--bg)] transition-colors cursor-pointer"
      >
        <MaterialIcon icon="logout" style={{ fontSize: 16 }} />
        Sign Out
      </button>
    </div>
  );
}

export default function TopBar({ pageTitle, onSignOut }: { pageTitle: string; onSignOut: () => void }) {
  const router = useRouter();
  const { user, school } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { currentTerm } = useAcademic();
  const pathname = usePathname();
  const path = pathname ?? "";
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  // One sync state for the whole app. This used to keep its own copy of
  // `navigator.onLine` while the sidebar and a floating overlay kept two more,
  // and they disagreed about whether the work had been saved.
  const { isOnline, pendingCount, isSyncing, lastSynced, syncNow } = useSyncStatus();
  // Cached screens are last-known-good, so while offline the chip says how old
  // that is: "Offline · 14:32" is the moment the data was last fetched.
  const offlineAsOf =
    isOnline || !lastSynced ? null : lastSynced.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const { isOpen, open: openSidebar, close: closeSidebar } = useSidebar();
  const userMenuRef = useRef<HTMLDivElement | null>(null);
  const notifPanelRef = useRef<HTMLDivElement | null>(null);

  const { notifications, unreadCount, markAsRead } = useNotifications();
  const toast = useToast();

  const attentionCount = notifications.filter((n) => !n.read && priorityFor(n.type) === "high").length;

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setUserMenuOpen(false);
        setNotifOpen(false);
      }
    }

    function handlePointerDown(event: MouseEvent) {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setUserMenuOpen(false);
      }
      if (notifPanelRef.current && !notifPanelRef.current.contains(event.target as Node)) {
        setNotifOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [userMenuOpen, notifOpen]);

  const schoolName = school?.name || "My School";
  const nextStep = getNextStepForRole(path, user?.role as UserRole | undefined);
  const currentDate = new Date();
  const formattedDate = currentDate.toLocaleDateString("en-UG", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  /**
   * The sync chip is the one control a teacher can reach from any screen, so
   * it does the useful thing rather than only describing the state: with a
   * connection and work waiting, one tap pushes that work; without a
   * connection it opens Sync Center, where the queue and its conflicts are
   * explained.
   */
  const handleSyncChipClick = async () => {
    if (isSyncing) return;
    if (!isOnline || pendingCount === 0) {
      router.push("/dashboard/sync-center");
      return;
    }
    try {
      const result = await syncNow();
      if (result && result.failed === 0) {
        toast.success(`Synced ${result.success} change${result.success === 1 ? "" : "s"}`);
      } else if (result) {
        toast.error(`${result.failed} change${result.failed === 1 ? "" : "s"} could not sync`, {
          label: "Details",
          onClick: () => router.push("/dashboard/sync-center"),
        });
      }
    } catch {
      toast.error("Could not reach the server. Your work is saved on this device.", {
        label: "Details",
        onClick: () => router.push("/dashboard/sync-center"),
      });
    }
  };

  return (
    <header
      data-testid="dashboard-header"
      className="topbar min-h-[56px] flex items-center px-3 sm:px-5 lg:px-6 gap-2 sm:gap-3 sticky top-0 z-30 flex-shrink-0 border-b border-[var(--border)] bg-[var(--surface)] shadow-[var(--sh1)]"
    >
      {/* Hamburger — below desktop rail breakpoint (sidebar overlays under lg) */}
      <button
        onClick={() => {
          if (isOpen) closeSidebar();
          else openSidebar();
        }}
        className="bg-transparent border-none cursor-pointer p-1.5 h-11 w-11 flex items-center justify-center rounded-lg hover:bg-[var(--bg)] transition-colors shrink-0 lg:hidden"
        aria-label="Toggle sidebar"
        aria-expanded={isOpen}
        aria-controls="dashboard-sidebar"
      >
        <MaterialIcon icon="menu" style={{ fontSize: 22, color: "var(--t1)" }} />
      </button>

      {/* School logo + Page title */}
      <div className="flex items-center gap-2 flex-1 min-w-0">
        {school?.logo_url ? (
          <Image
            src={school.logo_url}
            alt={school?.name || "School"}
            width={28}
            height={28}
            className="w-7 h-7 rounded-lg object-cover shrink-0"
            priority
          />
        ) : (
          <div className="w-7 h-7 rounded-lg bg-[var(--primary)] flex items-center justify-center text-white text-xs font-bold shrink-0">
            {school?.name?.charAt(0) || "S"}
          </div>
        )}
        <div className="min-w-0">
          <div className="text-[15px] sm:text-[17px] font-bold text-[var(--t1)] tracking-[-.2px] truncate leading-tight hidden sm:block">
            {pageTitle}
          </div>
          <div className="text-xs text-[var(--t3)] truncate leading-tight mt-0.5 hidden sm:block">
            {formattedDate}
            {currentTerm ? ` · Term ${currentTerm}` : ""}
          </div>
        </div>
      </div>

      {/* Search — desktop inline pill with kbd hint, mobile/tablet icon only to avoid crowding */}
      <div
        data-tour="search"
        className="search-bar hidden lg:flex items-center gap-2 bg-[var(--surface)] border border-[var(--border)] rounded-full px-3 py-2 text-[13px] text-[var(--t3)] min-w-[200px] xl:min-w-[280px] max-w-[320px] flex-1 cursor-text shadow-[var(--sh1)]"
      >
        <GlobalSearch />
        <kbd className="search-kbd" aria-hidden="true" suppressHydrationWarning>
          {typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K"}
        </kbd>
      </div>
      <button
        onClick={() => window.dispatchEvent(new Event("open-global-search"))}
        data-tour="search-mobile"
        className="lg:hidden bg-transparent border-none cursor-pointer p-1.5 h-11 w-11 flex items-center justify-center rounded-lg text-[var(--t2)] hover:bg-[var(--surface-container-low)] transition-colors shrink-0"
        aria-label="Search"
      >
        <MaterialIcon icon="search" style={{ fontSize: 20 }} />
      </button>

      {/* Right actions */}
      <div className="flex items-center gap-1 sm:gap-2 shrink-0">
        {/* Sync status.
            The number is the message: a teacher needs to know that three
            records are safe on the phone and not yet on the server, and a
            green dot alone never says that. Tapping pushes the queue when
            the connection is there, and opens Sync Center when it is not. */}
        <button
          type="button"
          onClick={handleSyncChipClick}
          disabled={isSyncing}
          className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-[var(--surface-container-low)] border border-[var(--border)] shrink-0 text-xs font-semibold min-h-[44px] disabled:opacity-70"
          title={
            isSyncing
              ? "Syncing your saved changes"
              : pendingCount > 0
                ? isOnline
                  ? `${pendingCount} changes waiting to sync — tap to sync now`
                  : `${pendingCount} changes saved on this device — tap for details`
                : isOnline
                  ? "Connected & Synchronized"
                  : offlineAsOf
                    ? `Offline — showing data as of ${offlineAsOf}. Changes are saved on this device.`
                    : "Offline — changes are saved on this device"
          }
          aria-label={
            isSyncing
              ? "Syncing your saved changes"
              : pendingCount > 0
                ? isOnline
                  ? `${pendingCount} changes waiting to sync. Tap to sync now.`
                  : `Offline. ${pendingCount} changes saved on this device. Tap for details.`
                : isOnline
                  ? "Connected"
                  : offlineAsOf
                    ? `Offline, data as of ${offlineAsOf}`
                    : "Offline"
          }
        >
          {isOnline && pendingCount === 0 ? (
            // On a phone there is no room for the word, and a lone dot in a
            // circle read as an empty button.
            <MaterialIcon icon="check_circle" className="text-emerald-600" style={{ fontSize: 20 }} />
          ) : (
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${isOnline ? "bg-emerald-500" : "bg-amber-500"}`}
              aria-hidden
            />
          )}
          {pendingCount > 0 ? (
            <>
              <MaterialIcon icon="cloud_upload" style={{ fontSize: 15 }} />
              <span className="text-[var(--t2)]">{pendingCount}</span>
              <span className="hidden xl:inline text-xs text-[var(--t3)] font-medium">pending</span>
            </>
          ) : (
            <span className="hidden xl:inline text-xs text-[var(--t3)] font-medium">
              {isOnline ? (isSyncing ? "Syncing" : "Online") : offlineAsOf ? `Offline · ${offlineAsOf}` : "Offline"}
            </span>
          )}
        </button>

        <div ref={notifPanelRef} className="notif-panel relative">
          <button
            onClick={() => {
              setNotifOpen((current) => !current);
              setUserMenuOpen(false);
            }}
            className="icon-btn-circle bg-[var(--surface)]"
            aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ""}${attentionCount > 0 ? `, ${attentionCount} need action` : ""}`}
            aria-expanded={notifOpen}
            aria-haspopup="dialog"
          >
            <MaterialIcon icon="notifications" style={{ fontSize: 18, color: "var(--t2)" }} />
            {unreadCount > 0 && (
              <div className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] rounded-full bg-[var(--red)] text-white text-xs font-bold flex items-center justify-center px-1 border-2 border-white shadow-sm">
                {unreadCount > 99 ? "99+" : unreadCount}
              </div>
            )}
            {attentionCount > 0 && unreadCount === 0 && (
              <div
                className="absolute -top-0.5 -right-0.5 min-w-[10px] h-[10px] rounded-full bg-[var(--red)] border-2 border-[var(--surface)] shadow-sm"
                aria-hidden
              />
            )}
          </button>
          <NotificationsPanel
            open={notifOpen}
            onClose={() => setNotifOpen(false)}
            notifications={notifications}
            onDismiss={(id) => markAsRead(id)}
          />
        </div>

        {/* On a phone Owly lives here; floating, it sat on top of names and buttons. */}
        <button
          type="button"
          onClick={() => askOwly({ kind: "open" })}
          className="icon-btn-circle flex bg-[var(--surface)] sm:hidden"
          aria-label="Ask Owly for help"
        >
          <MaterialIcon icon="help" style={{ fontSize: 18, color: "var(--t2)" }} />
        </button>

        <button
          onClick={toggleTheme}
          className="icon-btn-circle hidden sm:flex bg-[var(--surface)]"
          aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
        >
          <MaterialIcon
            icon={theme === "dark" ? "light_mode" : "dark_mode"}
            style={{ fontSize: 18, color: "var(--t2)" }}
          />
        </button>

        <div ref={userMenuRef} className="relative">
          <button
            className="user-menu flex items-center gap-2 py-1 pr-2.5 pl-1 bg-[var(--surface)] border border-[var(--border)] rounded-full cursor-pointer transition-colors hover:bg-[var(--surface-container-low)] shadow-[var(--sh1)]"
            onClick={() => {
              setUserMenuOpen((current) => !current);
              setNotifOpen(false);
            }}
            aria-label="User menu"
            aria-expanded={userMenuOpen}
            aria-haspopup="menu"
          >
            <div className="w-8 h-8 rounded-full bg-[var(--primary)] flex items-center justify-center text-xs font-bold text-[var(--on-primary)] shadow-[0_6px_14px_rgba(0,92,230,0.2)]">
              {user?.full_name?.charAt(0) || "U"}
            </div>
            <span className="hidden sm:block min-w-0 text-left">
              <span className="block text-[13px] font-bold text-[var(--t1)] max-w-[80px] lg:max-w-[100px] truncate leading-tight">
                {user?.full_name?.split(" ")[0] || "User"}
              </span>
              {user?.email && (
                <span
                  className="hidden lg:block text-xs text-[var(--t3)] max-w-[180px] truncate leading-tight mt-px"
                  title={user.email}
                >
                  {user.email}
                </span>
              )}
            </span>
          </button>
          <UserMenu open={userMenuOpen} onClose={() => setUserMenuOpen(false)} onSignOut={onSignOut} />
        </div>
      </div>
    </header>
  );
}
