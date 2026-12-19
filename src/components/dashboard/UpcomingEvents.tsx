"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { isDemoSchool } from "@/lib/demo-utils";
import { getLocalDateString, timeoutFallback, withTimeout } from "@/lib/hooks/utils";
import { offlineDB } from "@/lib/offline";
import { supabase } from "@/lib/supabase";

interface UpcomingEvent {
  id: string;
  title: string;
  start_date: string;
  audience?: string | null;
  created_by?: string | null;
}

const LIMIT = 4;

/** The next few school events as a list; the month grid lives on the calendar page. */
export default function UpcomingEvents({ schoolId, userId }: { schoolId?: string; userId?: string }) {
  // null = still loading.
  const [events, setEvents] = useState<UpcomingEvent[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!schoolId) return;
    // The demo school has no events table to read.
    if (isDemoSchool(schoolId)) {
      setEvents([]);
      return;
    }
    let cancelled = false;
    const today = getLocalDateString();
    (async () => {
      try {
        const query = supabase
          .from("events")
          .select("id, title, start_date, audience, created_by")
          .eq("school_id", schoolId)
          .gte("start_date", today)
          .order("start_date")
          .limit(LIMIT);
        // Personal events belong to whoever made them.
        const scoped = userId
          ? query.or(`audience.neq.personal,created_by.eq.${userId}`)
          : query.neq("audience", "personal");
        const { data, error } = await withTimeout(scoped, 15000, timeoutFallback());
        if (error || !data) throw error ?? new Error("No events returned");
        if (!cancelled) setEvents(data as UpcomingEvent[]);
      } catch {
        // Offline or slow: show what this device already holds.
        const cached = (await offlineDB
          .getAllFromCache("events", { school_id: schoolId })
          .catch(() => [])) as unknown as UpcomingEvent[];
        if (cancelled) return;
        const upcoming = cached
          .filter((e) => e.start_date >= today && (e.audience !== "personal" || e.created_by === userId))
          .sort((a, b) => a.start_date.localeCompare(b.start_date))
          .slice(0, LIMIT);
        setFailed(upcoming.length === 0);
        setEvents(upcoming);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [schoolId, userId]);

  return (
    <section
      aria-labelledby="coming-up-title"
      className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="coming-up-title" className="text-sm font-bold text-[var(--t1)]">
          Coming up
        </h2>
        <Link
          href="/dashboard/calendar"
          className="-my-3 flex min-h-11 items-center text-xs font-semibold text-[var(--primary)] hover:underline"
        >
          Calendar
        </Link>
      </div>
      {events === null ? (
        <p className="pt-3 text-xs text-[var(--t3)]">Loading events…</p>
      ) : events.length === 0 ? (
        <p className="pt-3 text-xs text-[var(--t3)]">
          {failed ? "Couldn't load events. Open the calendar to try again." : "No upcoming events."}
        </p>
      ) : (
        <ul className="mt-1 divide-y divide-[var(--border)]">
          {events.map((event) => (
            <li key={event.id} className="flex items-baseline justify-between gap-3 py-2.5">
              <span className="min-w-0 break-words text-[13px] font-semibold text-[var(--t1)]">{event.title}</span>
              <span className="shrink-0 text-xs text-[var(--t3)]">
                {new Date(`${event.start_date}T00:00:00`).toLocaleDateString("en-GB", {
                  day: "numeric",
                  month: "short",
                })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
