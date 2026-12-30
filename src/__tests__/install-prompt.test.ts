import { INSTALL_CAPTURE_SCRIPT, INSTALL_READY_EVENT, isAppleTouchDevice } from "@/lib/install-prompt";

describe("app install prompt", () => {
  it("keeps the browser's install offer for later", () => {
    new Function(INSTALL_CAPTURE_SCRIPT)();
    const heard = jest.fn();
    window.addEventListener(INSTALL_READY_EVENT, heard);
    const offer = new Event("beforeinstallprompt", { cancelable: true });
    window.dispatchEvent(offer);

    expect(offer.defaultPrevented).toBe(true);
    expect(window.__skoolmateInstall).toBe(offer);
    expect(heard).toHaveBeenCalled();
    window.dispatchEvent(new Event("appinstalled"));
    expect(window.__skoolmateInstall).toBeNull();
  });

  it("recognises iPhone and iPad, not a Mac", () => {
    expect(isAppleTouchDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)", 5)).toBe(true);
    expect(isAppleTouchDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X)", 5)).toBe(true);
    expect(isAppleTouchDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X)", 0)).toBe(false);
    expect(isAppleTouchDevice("Mozilla/5.0 (Linux; Android 14)", 5)).toBe(false);
  });
});
