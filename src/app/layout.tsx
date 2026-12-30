import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./globals-ux.css";
import "./mobile-responsive.css";
import "./globals-dark-hex.css";
import Script from "next/script";
import { AppUpdatePrompt } from "@/components/AppUpdatePrompt";
import { PushOptInPrompt } from "@/components/PushOptInPrompt";
import { AppUpdateNotification } from "@/components/app-update-notification";
import DiagnosticsPanel from "@/components/DiagnosticsPanel";
import { APP_NAME } from "@/lib/app-name";
import { LEGACY_COMPAT_SCRIPT } from "@/lib/legacy-compat";
import { INSTALL_CAPTURE_SCRIPT } from "@/lib/install-prompt";
import DeferredChrome from "./deferred-chrome";
import Providers from "./providers";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://skoolmate.omuto.org"),
  title: `${APP_NAME} | Your Digital School Partner`,
  description:
    "The all-in-one school management system built for Ugandan schools. Track attendance, grades, fees, and send parent SMS — all from one dashboard. Start your free 30-day trial today.",
  manifest: "/manifest.json",
  icons: {
    icon: "/icons/icon-512x512.png",
    apple: "/icons/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: APP_NAME,
  },
  openGraph: {
    title: `${APP_NAME} | Your Digital School Partner`,
    description:
      "Attendance, grades, fees, and parent SMS — all in one system built for Ugandan schools. Start your free 30-day trial.",
    type: "website",
    url: "https://skoolmate.omuto.org",
    locale: "en_UG",
    siteName: APP_NAME,
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "SkoolMate OS — school management system for Ugandan schools",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `${APP_NAME} | Your Digital School Partner`,
    description: "Run your entire school from one dashboard. Attendance, grades, fees, and parent SMS.",
    images: ["/og-image.png"],
  },
};

export const viewport: Viewport = {
  themeColor: "#001F3F",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  // Without this every env(safe-area-inset-*) in the app resolves to 0px, so
  // the mobile bottom nav sits under the home indicator and fixed action bars
  // sit under the browser chrome. See the paired .topbar rule in globals.css,
  // which had to become min-height so a real inset grows the bar instead of
  // crushing its content box.
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "Organization",
              name: "SkoolMate OS",
              alternateName: ["SkoolMate", "SkoolMate Uganda"],
              url: "https://skoolmate.omuto.org",
              logo: "https://skoolmate.omuto.org/icons/icon-512x512.png",
              description:
                "The all-in-one school management system built for Ugandan schools. Track attendance, grades, fees, and send parent SMS — all from one dashboard.",
              contactPoint: {
                "@type": "ContactPoint",
                contactType: "customer support",
                email: "support@skoolmate.omuto.org",
              },
              areaServed: "UG",
              sameAs: ["https://skoolmate.app"],
            }),
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "SoftwareApplication",
              name: "SkoolMate OS",
              applicationCategory: "EducationalApplication",
              operatingSystem: "Web",
              offers: {
                "@type": "Offer",
                price: "0",
                priceCurrency: "UGX",
                description: "Free 30-day trial",
              },
              description:
                "Complete school management for Ugandan schools — attendance, grades, fees, parent SMS, report cards, and more.",
            }),
          }}
        />
        {process.env.NEXT_PUBLIC_SUPABASE_URL && (
          <>
            <link rel="dns-prefetch" href={process.env.NEXT_PUBLIC_SUPABASE_URL} />
            <link rel="preconnect" href={process.env.NEXT_PUBLIC_SUPABASE_URL} />
          </>
        )}
        <link rel="preload" href="/fonts/dm-sans-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
        <link rel="icon" href="/icons/icon-512x512.png" type="image/png" />
        <Script
          id="install-capture"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: INSTALL_CAPTURE_SCRIPT }}
        />
        <Script
          id="legacy-compat"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: LEGACY_COMPAT_SCRIPT }}
        />
        <Script
          id="theme-init"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: `(function () {
  try {
    var theme = 'light';
    var stored = null;
    try { stored = localStorage.getItem('skoolmate-theme'); } catch (e) {}
    if (stored === 'dark' || stored === 'light') {
      theme = stored;
    } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      theme = 'dark';
    }
    document.documentElement.setAttribute('data-theme', theme);
    window.__skoolmateTheme = theme;
  } catch (e) {}
})();`,
          }}
        />
        <Script
          id="lite-mode"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: `(function () {
  try {
    var mem = navigator.deviceMemory || 0;
    var cores = navigator.hardwareConcurrency || 0;
    var saveData = (navigator.connection && navigator.connection.saveData) || false;
    var prefersReducedData = false;
    try { prefersReducedData = window.matchMedia('(prefers-reduced-data: reduce)').matches; } catch(e){}
    var mode = 'auto';
    try { mode = localStorage.getItem('skoolmate-performance') || 'auto'; } catch(e){}
    var slow = navigator.connection && /^(slow-2g|2g|3g)$/.test(navigator.connection.effectiveType || '');
    if (mode === 'lite' || (mode !== 'full' && ((mem && mem <= 3) || (cores && cores <= 4) || saveData || slow || prefersReducedData))) {
      document.documentElement.classList.add('lite');
    }
  } catch (e) {}
})();`,
          }}
        />
      </head>
      <body
        className="antialiased min-h-screen"
        style={{
          backgroundColor: "var(--bg)",
          color: "var(--t1)",
          fontFamily: "'DM Sans', sans-serif",
        }}
      >
        {process.env.NODE_ENV !== "production" && (
          <Script
            id="dev-sw-reset"
            strategy="beforeInteractive"
            dangerouslySetInnerHTML={{
              __html: `
                (function () {
                  try {
                    if (!('serviceWorker' in navigator)) return;
                    navigator.serviceWorker.getRegistrations().then(function (registrations) {
                      registrations.forEach(function (registration) {
                        registration.unregister();
                      });
                    }).catch(function () {});
                    if ('caches' in window) {
                      caches.keys().then(function (keys) {
                        keys.forEach(function (key) {
                          if (key.indexOf('skoolmate-') === 0) {
                            caches.delete(key);
                          }
                        });
                      }).catch(function () {});
                    }
                  } catch (e) {}
                })();
              `,
            }}
          />
        )}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-[var(--secondary)] focus:text-[var(--on-primary)] focus:rounded-lg"
        >
          Skip to main content
        </a>
        <Providers>
          {children}
          <DeferredChrome />
          <AppUpdatePrompt />
          <AppUpdateNotification />
          <PushOptInPrompt />
          <DiagnosticsPanel />
        </Providers>
      </body>
    </html>
  );
}
