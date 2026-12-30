export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export const INSTALL_READY_EVENT = "skoolmate-install-ready";

declare global {
  interface Window {
    __skoolmateInstall?: BeforeInstallPromptEvent | null;
  }
}

// The browser offers installation once, often before React has loaded, so this
// runs inline in <head> and keeps the offer for the banner to use later.
export const INSTALL_CAPTURE_SCRIPT = `(function () {
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    window.__skoolmateInstall = e;
    window.dispatchEvent(new Event("${INSTALL_READY_EVENT}"));
  });
  window.addEventListener("appinstalled", function () {
    window.__skoolmateInstall = null;
    window.dispatchEvent(new Event("${INSTALL_READY_EVENT}"));
  });
})();`;

/** iPhone and iPad never offer installation; people add the app from Share. */
export function isAppleTouchDevice(userAgent: string, touchPoints: number): boolean {
  return /iPad|iPhone|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1);
}
