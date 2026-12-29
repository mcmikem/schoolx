import Image from "next/image";

/**
 * The one screen shown while the app opens. Same colour and owl as the icon, so
 * it follows the phone's own launch screen without a flash.
 */
export default function AppSplash() {
  return (
    <main
      className="fixed inset-0 z-[10001] flex flex-col items-center justify-center gap-5 bg-[#0b1c39] px-6"
      aria-busy="true"
      aria-label="Opening SkoolMate"
    >
      <Image src="/icons/icon-192-maskable.png" alt="" width={112} height={112} priority unoptimized />
      <p className="text-sm font-medium text-white/70">Opening SkoolMate…</p>
    </main>
  );
}
