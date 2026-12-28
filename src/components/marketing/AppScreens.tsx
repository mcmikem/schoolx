/**
 * Phones for the landing page: a photographed hand holding the fees screen, a
 * parent's lock screen and a staff member's home screen.
 *
 * The screens are drawn so they stay sharp at any size. They show only things
 * the app does, for one made-up school: UGX 15,750,000 billed, 10,325,000
 * collected, 35 pupils owing. The hand and the pupil photo in `public/landing/`
 * are generated pictures, not real people.
 *
 * Every size is in `cqw`, so a phone scales as one piece.
 */

import Image from "next/image";
import { MaterialIcon } from "@/components/marketing/MaterialIcon";

/** An app icon at a size that scales with its phone. */
function Glyph({ name, size, className = "" }: { name: string; size: number; className?: string }) {
  return (
    <span className="inline-flex shrink-0 leading-none" style={{ fontSize: `${size}cqw` }} aria-hidden="true">
      <MaterialIcon icon={name} className={`!text-[1em] !leading-none ${className}`} />
    </span>
  );
}

export function Phone({
  label,
  children,
  className = "",
  screen = "bg-white text-slate-900",
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
  screen?: string;
}) {
  return (
    <div role="img" aria-label={label} className={`[container-type:inline-size] ${className}`}>
      <div data-device className="rounded-[15cqw] bg-[#0b1220] p-[3cqw] shadow-[0_24px_60px_rgba(2,20,60,0.35)]">
        <div className={`flex aspect-[9/18.6] flex-col overflow-hidden rounded-[12cqw] text-left ${screen}`}>
          {children}
        </div>
      </div>
    </div>
  );
}

function StatusBar({ time }: { time: string }) {
  return (
    <div className="relative flex h-[12cqw] shrink-0 items-center justify-between px-[7cqw]" aria-hidden="true">
      <span className="text-[4.6cqw] font-bold tabular-nums">{time}</span>
      <span className="absolute left-1/2 h-[6.5cqw] w-[24cqw] -translate-x-1/2 rounded-full bg-black" />
      <span className="flex items-center gap-[1.8cqw]">
        <span className="flex h-[3.6cqw] items-end gap-[0.5cqw]">
          {[35, 55, 75, 100].map((height) => (
            <span key={height} className="w-[0.9cqw] rounded-sm bg-current" style={{ height: `${height}%` }} />
          ))}
        </span>
        <span className="text-[3.6cqw] font-bold">4G</span>
        <span className="h-[3.6cqw] w-[7cqw] rounded-[1cqw] border-[0.4cqw] border-current p-[0.4cqw]">
          <span className="block h-full w-[70%] rounded-[0.4cqw] bg-current" />
        </span>
      </span>
    </div>
  );
}

const owing = [
  ["Amina Nabirye", "P.7", "250,000"],
  ["Ronald Kato", "P.6", "150,000"],
  ["Daniel Mugisha", "P.7", "100,000"],
  ["Sarah Atim", "P.4", "100,000"],
  ["Joel Ouma", "P.5", "75,000"],
] as const;

const tabs = [
  ["home", "Home"],
  ["group", "Pupils"],
  ["payments", "Fees"],
  ["menu", "More"],
] as const;

function FeesApp() {
  return (
    <div className="flex h-full flex-col bg-white text-left text-slate-900">
      <StatusBar time="8:14" />
      <div className="flex items-center justify-between px-[6cqw] pb-[4cqw] pt-[2cqw]">
        <div>
          <p className="font-['Sora'] text-[8.5cqw] font-semibold leading-none">Fees</p>
          <p className="mt-[1.5cqw] text-[4.4cqw] text-slate-500">Term 3 · Green Hill School</p>
        </div>
        <span className="relative">
          <Glyph name="notifications" size={7.5} />
          <span className="absolute -right-[1cqw] -top-[1cqw] h-[2.8cqw] w-[2.8cqw] rounded-full bg-[#dc2626]" />
        </span>
      </div>
      <div className="mx-[6cqw] border-t border-slate-200 pt-[4cqw]">
        <p className="text-[4.4cqw] text-slate-500">Collected</p>
        <p className="mt-[1cqw] font-['Sora'] text-[10.5cqw] font-bold leading-none tabular-nums">
          <span className="text-[5cqw] font-semibold">UGX </span>10,325,000
        </p>
        <div className="mt-[4cqw] h-[1.6cqw] bg-slate-200">
          <div className="h-full w-[66%] bg-[#005ce6]" />
        </div>
        <p className="mt-[2.5cqw] border-b border-slate-200 pb-[4cqw] text-[4.2cqw] text-slate-600">
          66% of UGX 15,750,000
        </p>
      </div>
      <p className="px-[6cqw] pb-[1cqw] pt-[5cqw] text-[4.8cqw] font-bold">35 pupils still owe</p>
      {owing.map(([name, className, amount]) => (
        <div key={name} className="mx-[6cqw] flex items-center gap-[3cqw] border-b border-slate-100 py-[2.7cqw]">
          <span className="flex-1 leading-tight">
            <span className="block text-[4.6cqw] font-semibold">{name}</span>
            <span className="block text-[3.8cqw] text-slate-500">{className}</span>
          </span>
          <span className="text-[4.6cqw] font-bold tabular-nums text-[#b91c1c]">{amount}</span>
        </div>
      ))}
      <div className="mx-[5cqw] mt-auto flex items-center justify-center gap-[2cqw] rounded-[1.5cqw] bg-[#005ce6] py-[3.8cqw] text-[4.8cqw] font-bold text-white">
        <Glyph name="chat" size={5.5} />
        Send SMS reminder
      </div>
      <div className="mt-[3cqw] flex justify-around border-t border-slate-200 pb-[5cqw] pt-[2.5cqw]">
        {tabs.map(([icon, label]) => (
          <span
            key={label}
            className={`flex flex-col items-center text-[3.4cqw] font-semibold ${label === "Fees" ? "text-[#005ce6]" : "text-slate-400"}`}
          >
            <Glyph name={icon} size={6.5} />
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * The photograph has a transparent screen, so the app sits behind it. The four
 * percentages are where that opening is inside the picture.
 */
export function HandPhone({ label, className = "" }: { label: string; className?: string }) {
  return (
    <div role="img" aria-label={label} className={`aspect-[1344/1920] ${className}`}>
      <div
        data-device
        className="absolute left-[31.8%] top-[9.3%] h-[58.4%] w-[37.4%] overflow-hidden rounded-[9%/4%] [container-type:inline-size]"
      >
        <FeesApp />
      </div>
      <Image src="/landing/hand.webp" alt="" fill sizes="600px" unoptimized priority className="pointer-events-none" />
    </div>
  );
}

function Notice({
  icon,
  tint,
  app,
  when,
  title,
  text,
}: {
  icon: string;
  tint: string;
  app: string;
  when: string;
  title: string;
  text: string;
}) {
  return (
    <div className="mx-[4cqw] mb-[2.5cqw] rounded-[5cqw] bg-white p-[3.5cqw] text-slate-900">
      <div className="flex items-center gap-[2cqw] text-[3.6cqw] text-slate-500">
        <span
          className="flex h-[6cqw] w-[6cqw] items-center justify-center rounded-[1.6cqw] text-white"
          style={{ backgroundColor: tint }}
        >
          <Glyph name={icon} size={4} />
        </span>
        <span className="flex-1 font-semibold">{app}</span>
        <span>{when}</span>
      </div>
      <p className="mt-[2cqw] text-[4.4cqw] font-bold leading-snug">{title}</p>
      <p className="text-[4.2cqw] leading-snug">{text}</p>
    </div>
  );
}

export function LockScreenPhone() {
  return (
    <Phone label="A parent's lock screen with a fees reminder from the school" screen="bg-[#14306b] text-white">
      <StatusBar time="18:30" />
      <p className="mt-[4cqw] text-center text-[5cqw]">Friday, 4 December</p>
      <p className="mb-[7cqw] text-center font-['Sora'] text-[24cqw] font-semibold leading-none">18:30</p>
      <Notice
        icon="chat"
        tint="#16a34a"
        app="Messages"
        when="now"
        title="Green Hill School"
        text="Fees reminder for Amina, P.7. Balance: UGX 250,000."
      />
      <Notice icon="calendar_month" tint="#dc2626" app="Calendar" when="2h" title="Visiting day" text="Sunday, 10:00" />
      <Notice icon="public" tint="#7c3aed" app="News" when="3h" title="Evening bulletin" text="Starts at 19:00" />
      <div className="mt-auto flex justify-between px-[9cqw] pb-[9cqw]">
        {["bolt", "photo_camera"].map((name) => (
          <span key={name} className="flex h-[13cqw] w-[13cqw] items-center justify-center rounded-full bg-black/40">
            <Glyph name={name} size={6.5} />
          </span>
        ))}
      </div>
    </Phone>
  );
}

const apps = [
  ["photo_camera", "Camera", "#475569"],
  ["image", "Photos", "#db2777"],
  ["schedule", "Clock", "#111827"],
  ["calendar_month", "Calendar", "#dc2626"],
  ["public", "Browser", "#16a34a"],
  ["notifications", "Alerts", "#7c3aed"],
  ["edit_note", "Notes", "#d97706"],
  ["calculate", "Calculator", "#334155"],
  ["account_balance_wallet", "Wallet", "#e11d48"],
  ["settings", "Settings", "#64748b"],
  ["folder", "Files", "#2563eb"],
] as const;

const dock = [
  ["call", "#16a34a"],
  ["chat", "#2563eb"],
  ["mail", "#0891b2"],
] as const;

export function HomeScreenPhone() {
  return (
    <Phone label="SkoolMate on a phone home screen among the other apps" screen="bg-[#dbe7fb] text-slate-900">
      <StatusBar time="7:45" />
      <div className="mx-[6cqw] mt-[4cqw] flex items-center justify-between">
        <span>
          <span className="block text-[4cqw] text-slate-500">Kampala</span>
          <span className="block font-['Sora'] text-[9cqw] font-semibold leading-tight">24°</span>
        </span>
        <span className="h-[10cqw] w-[10cqw] rounded-full bg-[#f2b705]" />
      </div>
      <div className="mt-[6cqw] grid grid-cols-4 gap-x-[2cqw] gap-y-[5cqw] px-[5cqw] text-center">
        <span className="text-[3.5cqw] font-bold">
          <Image
            src="/icons/icon-192x192.png"
            width={96}
            height={96}
            alt=""
            unoptimized
            className="mx-auto h-[16cqw] w-[16cqw] rounded-[4.5cqw]"
          />
          <span className="mt-[1.5cqw] block">SkoolMate</span>
        </span>
        {apps.map(([icon, name, tint]) => (
          <span key={name} className="text-[3.5cqw]">
            <span
              className="mx-auto flex h-[16cqw] w-[16cqw] items-center justify-center rounded-[4.5cqw] text-white"
              style={{ backgroundColor: tint }}
            >
              <Glyph name={icon} size={8.5} />
            </span>
            <span className="mt-[1.5cqw] block">{name}</span>
          </span>
        ))}
      </div>
      <div className="mx-[4cqw] mb-[5cqw] mt-auto flex justify-around rounded-[7cqw] bg-white/70 py-[3.5cqw]">
        {dock.map(([icon, tint]) => (
          <span
            key={icon}
            className="flex h-[15cqw] w-[15cqw] items-center justify-center rounded-[4.5cqw] text-white"
            style={{ backgroundColor: tint }}
          >
            <Glyph name={icon} size={8} />
          </span>
        ))}
      </div>
    </Phone>
  );
}
