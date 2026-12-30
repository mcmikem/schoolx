"use client";

import { memo, useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import { safeLocalStorage } from "@/lib/safe-storage";
import { APP_NAME } from "@/lib/app-name";
import { INSTALL_READY_EVENT, isAppleTouchDevice, type BeforeInstallPromptEvent } from "@/lib/install-prompt";

export const PWAInstallPrompt = memo(function PWAInstallPrompt() {
  const pathname = usePathname();
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showBanner, setShowBanner] = useState(false);
  const [appleSteps, setAppleSteps] = useState(false);

  useEffect(() => {
    const isInstalled =
      window.matchMedia("(display-mode: standalone)").matches || (window.navigator as any).standalone === true;
    const isNativeApp = Boolean((window as any).Capacitor?.isNativePlatform?.());
    if (isInstalled || isNativeApp) return;

    const dismissed = safeLocalStorage.getItem("pwa-install-dismissed");
    if (dismissed) {
      const dismissedAt = parseInt(dismissed, 10);
      const daysSince = (Date.now() - dismissedAt) / (1000 * 60 * 60 * 24);
      if (daysSince < 7) return;
    }

    if (isAppleTouchDevice(navigator.userAgent, navigator.maxTouchPoints)) {
      setAppleSteps(true);
      setShowBanner(true);
      return;
    }

    const sync = () => {
      const offer = window.__skoolmateInstall || null;
      setDeferredPrompt(offer);
      setShowBanner(Boolean(offer));
    };
    sync();
    window.addEventListener(INSTALL_READY_EVENT, sync);
    return () => window.removeEventListener(INSTALL_READY_EVENT, sync);
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      setShowBanner(false);
    }
    setDeferredPrompt(null);
    window.__skoolmateInstall = null;
  };

  const handleDismiss = () => {
    setShowBanner(false);
    safeLocalStorage.setItem("pwa-install-dismissed", Date.now().toString());
  };

  if (!showBanner || pathname?.startsWith("/start")) return null;

  // The dashboard has a bottom bar and the helper button to clear.
  const position = pathname?.startsWith("/dashboard") ? "bottom-[160px] sm:bottom-24" : "bottom-4";

  return (
    <div className={`fixed ${position} left-4 right-4 z-[9940] print:hidden sm:left-auto sm:right-6 sm:max-w-sm`}>
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur shadow-[0_12px_40px_rgba(15,23,42,0.12)] p-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-[var(--brand-green-soft)] text-[var(--brand-green)]">
            <span className="material-symbols-outlined text-[22px]">install_mobile</span>
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-[var(--t1)]">Install {APP_NAME}</p>
            <p className="mt-0.5 text-xs text-[var(--t3)] leading-5">
              {appleSteps
                ? "Tap the Share button, then Add to Home Screen."
                : "Add to your home screen for quick access and offline support."}
            </p>
            <div className="mt-3 flex gap-2">
              {!appleSteps && (
                <button
                  onClick={handleInstall}
                  className="flex-1 rounded-xl bg-[var(--t1)] px-4 py-2 text-xs font-semibold text-[var(--surface)] hover:opacity-90 transition-colors"
                >
                  Install
                </button>
              )}
              <button
                onClick={handleDismiss}
                className="rounded-xl px-4 py-2 text-xs font-semibold text-[var(--t3)] hover:bg-[var(--surface-container)] transition-colors"
              >
                {appleSteps ? "Got it" : "Not now"}
              </button>
            </div>
          </div>
          <button
            onClick={handleDismiss}
            className="flex-shrink-0 p-1 tap-44 text-[var(--t3)] hover:text-[var(--t2)] transition-colors"
            aria-label="Dismiss install prompt"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>
      </div>
    </div>
  );
});
