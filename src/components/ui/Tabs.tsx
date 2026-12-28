"use client";

import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";

interface Tab {
  id: string;
  label: string;
  count?: number;
}

interface TabsProps {
  tabs: Tab[];
  activeTab: string;
  onChange: (tabId: string) => void;
  className?: string;
  /**
   * Horizontal scroller instead of wrapping. A seven-tab profile set wrapped
   * into four rows on a phone and pushed the actual content below the fold;
   * scrolling keeps it to one row with a fixed height.
   */
  scroll?: boolean;
}

export function Tabs({ tabs, activeTab, onChange, className = "", scroll = false }: TabsProps) {
  const uid = useId();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Past four tabs a phone shows a list to pick from: a row that has to be
  // swiped hides most of the choices.
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const query = window.matchMedia?.("(max-width: 639px)");
    if (!query) return;
    const update = () => setPhone(query.matches);
    update();
    query.addEventListener?.("change", update);
    return () => query.removeEventListener?.("change", update);
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent, index: number) => {
    let nextIndex: number;
    if (e.key === "ArrowRight") {
      nextIndex = (index + 1) % tabs.length;
    } else if (e.key === "ArrowLeft") {
      nextIndex = (index - 1 + tabs.length) % tabs.length;
    } else {
      return;
    }
    e.preventDefault();
    const nextTab = tabs[nextIndex];
    onChange(nextTab.id);
    tabRefs.current[nextIndex]?.focus();
  };

  if (phone && tabs.length > 4) {
    return (
      <select
        aria-label="Section"
        value={activeTab}
        onChange={(e) => onChange(e.target.value)}
        className={cn("input min-h-11 w-full text-base font-semibold", className)}
      >
        {tabs.map((tab) => (
          <option key={tab.id} value={tab.id}>
            {tab.count === undefined ? tab.label : `${tab.label} (${tab.count})`}
          </option>
        ))}
      </select>
    );
  }

  return (
    <div
      className={cn(
        "flex gap-1 p-1 bg-[var(--surface-container-low)] border border-[var(--border)] rounded-xl",
        "w-full flex-nowrap overflow-x-auto no-scrollbar",
        !scroll && "sm:w-fit sm:max-w-full",
        className,
      )}
      role="tablist"
      aria-label="Tab navigation"
    >
      {tabs.map((tab, i) => (
        <button
          key={tab.id}
          role="tab"
          ref={(el) => {
            tabRefs.current[i] = el;
          }}
          aria-selected={activeTab === tab.id}
          aria-controls={`panel-${uid}-${tab.id}`}
          id={`tab-${uid}-${tab.id}`}
          tabIndex={activeTab === tab.id ? 0 : -1}
          onClick={() => onChange(tab.id)}
          onKeyDown={(e) => handleKeyDown(e, i)}
          className={cn(
            "px-3 sm:px-4 py-2 text-[13px] sm:text-sm font-medium rounded-lg transition-all text-center min-h-9",
            "shrink-0 whitespace-nowrap",
            activeTab === tab.id
              ? "bg-[var(--surface)] text-[var(--t1)] shadow-[var(--sh1)]"
              : "text-[var(--t3)] hover:text-[var(--t2)]",
          )}
        >
          {tab.label}
          {tab.count !== undefined && (
            <span
              className={cn(
                "ml-2 px-1.5 py-0.5 text-xs rounded-md",
                activeTab === tab.id
                  ? "bg-[var(--primary)]/10 text-[var(--primary)]"
                  : "bg-[var(--surface-container)] text-[var(--t4)]",
              )}
            >
              {tab.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

interface TabPanelProps {
  children: React.ReactNode;
  activeTab: string;
  tabId: string;
  id?: string;
  /**
   * Mount the panel only after its tab has been opened, then keep it mounted.
   * Saves rendering a heavy tab (tables, charts) the user may never visit.
   */
  lazy?: boolean;
}

export function TabPanel({ children, activeTab, tabId, id: customId, lazy = false }: TabPanelProps) {
  // Note: when used with Tabs, pass id={`panel-${uid}-${tabId}`} to keep aria-controls ↔ panel id in sync.
  // Fallback preserves backward compatibility for standalone usage.
  const panelId = customId || `panel-${tabId}`;
  const isActive = activeTab === tabId;
  const [visited, setVisited] = useState(isActive);

  useEffect(() => {
    if (isActive && !visited) setVisited(true);
  }, [isActive, visited]);

  if (lazy && !visited) return null;

  return (
    <div
      role="tabpanel"
      id={panelId}
      aria-labelledby={panelId.replace(/^panel-/, "tab-")}
      hidden={!isActive}
      className={isActive ? "block" : "hidden"}
    >
      {children}
    </div>
  );
}
