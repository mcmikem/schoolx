"use client";

/** Who builds and backs the app, with their own logos and websites. */
const PARTNERS = [
  {
    role: "Developed by",
    name: "IMAC Technologies",
    href: "https://imac.design",
    src: "/partners/imac-technologies.svg",
    h: "h-4",
  },
  {
    role: "Powered by",
    name: "Omuto Foundation",
    href: "https://omuto.org",
    src: "/partners/omuto-foundation.png",
    h: "h-9",
  },
];

export default function PartnerCredits() {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-[var(--t3)]">
      {PARTNERS.map((p) => (
        <a key={p.name} href={p.href} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2">
          <span>{p.role}</span>
          {/* Both marks use black lettering, so they keep a white ground in dark mode. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.src} alt={p.name} className={`${p.h} w-auto rounded bg-white dark:px-1`} />
        </a>
      ))}
    </div>
  );
}
