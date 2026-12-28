"use client";

function getInitials(name: string): string {
  return name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export default function PersonInitials({
  name,
  size = 40,
  className = "",
  "aria-hidden": ariaHidden,
}: {
  name: string;
  size?: number;
  className?: string;
  "aria-hidden"?: true;
}) {
  const initials = getInitials(name || "?");
  const fontSize = Math.max(10, Math.round(size * 0.36));

  return (
    <div
      aria-hidden={ariaHidden}
      className={`bg-[var(--surface-container)] text-[var(--t2)] rounded-full inline-flex items-center justify-center font-semibold select-none shrink-0 ${className}`}
      style={{ width: size, height: size, fontSize }}
    >
      {initials}
    </div>
  );
}
