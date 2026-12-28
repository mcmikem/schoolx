"use client";

import { cn } from "@/lib/utils";

export type StatTone = "default" | "positive" | "warning" | "negative" | "info";

export interface StatItem {
  label: string;
  value: React.ReactNode;
  hint?: string;
  tone?: StatTone;
}

interface StatStripProps {
  items: StatItem[];
  /** Column count from `sm` upward. A phone shows one figure per line. */
  columns?: 2 | 3 | 4 | 5;
  className?: string;
  /** Announced to screen readers when values change (offline/sync screens). */
  ariaLive?: "polite" | "off";
  /** "flat" drops the boxed cards for one hairline-divided strip. */
  variant?: "cards" | "flat";
}

const columnClass: Record<2 | 3 | 4 | 5, string> = {
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-3",
  4: "sm:grid-cols-2 lg:grid-cols-4",
  5: "sm:grid-cols-3 lg:grid-cols-5",
};

const toneClass: Record<StatTone, string> = {
  default: "text-[var(--t1)]",
  positive: "text-[var(--green-ink)]",
  warning: "text-[var(--amber-ink)]",
  negative: "text-[var(--red)]",
  info: "text-[var(--primary)]",
};

export function StatStrip({ items, columns = 4, className = "", ariaLive = "off", variant = "cards" }: StatStripProps) {
  const flat = variant === "flat";
  const tabletColumns = columns === 4 ? 2 : columns === 5 ? 3 : columns;
  const lastRowStart = (columnCount: number) => {
    const remainder = items.length % columnCount;
    return remainder === 0 ? items.length - columnCount : items.length - remainder;
  };
  const tabletLastRowStart = lastRowStart(tabletColumns);
  const desktopLastRowStart = lastRowStart(columns);
  return (
    <dl
      aria-live={ariaLive === "off" ? undefined : ariaLive}
      className={cn(
        flat ? "grid grid-cols-1 border-y border-[var(--border)]" : "grid grid-cols-1 sm:grid-cols-2 sm:gap-4",
        columnClass[columns],
        className,
      )}
    >
      {items.map((item, index) => (
        <div
          key={item.label}
          // A phone gets one line per figure, label left and number right; tiles
          // two across cost a screen and left a hole under any odd one out.
          className={cn(
            "grid min-w-0 grid-cols-[1fr_auto] items-center gap-x-4 py-2.5 sm:block",
            index < items.length - 1 && "max-sm:border-b max-sm:border-[var(--border)]",
            flat ? "sm:px-4 sm:py-3 sm:first:pl-0 sm:last:pr-0" : "sm:border-t sm:border-[var(--border)] sm:py-3",
            flat && index < tabletLastRowStart && "sm:border-b sm:border-[var(--border)]",
            flat && index >= tabletLastRowStart && "sm:border-b-0",
            flat && index < desktopLastRowStart && "lg:border-b lg:border-[var(--border)]",
            flat && index >= desktopLastRowStart && "lg:border-b-0",
          )}
        >
          <dt className="col-start-1 text-xs font-semibold uppercase tracking-wide text-[var(--t3)]">{item.label}</dt>
          <dd
            className={cn(
              // Never truncate: half an amount of money is worse than a wrapped one.
              "col-start-2 row-span-2 row-start-1 break-words text-right text-lg sm:mt-1 sm:text-left font-bold tabular-nums leading-tight sm:text-xl xl:text-2xl",
              toneClass[item.tone ?? "default"],
            )}
            title={typeof item.value === "string" ? item.value : undefined}
          >
            {item.value}
          </dd>
          {item.hint && <p className="col-start-1 mt-0.5 truncate text-xs text-[var(--t3)]">{item.hint}</p>}
        </div>
      ))}
    </dl>
  );
}
