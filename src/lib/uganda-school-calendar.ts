// Dates by school year. 2027 is the Ministry of Education and Sports calendar
// (circular of 23 November 2026). Earlier years keep the pattern the app was
// built with. A later year starts from the newest published one until its own
// circular is added here.
interface YearCalendar {
  terms: ReadonlyArray<{
    termNumber: number;
    name: string;
    code: string;
    startMonth: number;
    startDay: number;
    endMonth: number;
    endDay: number;
  }>;
  holidays: ReadonlyArray<{
    title: string;
    startMonth: number;
    startDay: number;
    endMonth: number;
    endDay: number;
    offsetYear?: number;
  }>;
}

const term = (termNumber: number, startMonth: number, startDay: number, endMonth: number, endDay: number) => ({
  termNumber,
  name: `Term ${termNumber}`,
  code: `T${termNumber}`,
  startMonth,
  startDay,
  endMonth,
  endDay,
});

const holiday = (
  title: string,
  startMonth: number,
  startDay: number,
  endMonth: number,
  endDay: number,
  offsetYear?: number,
) => ({ title, startMonth, startDay, endMonth, endDay, offsetYear });

const BEFORE_2027: YearCalendar = {
  terms: [term(1, 2, 5, 5, 3), term(2, 5, 27, 8, 23), term(3, 9, 16, 12, 6)],
  holidays: [
    holiday("Term 1 Holiday", 5, 4, 5, 26),
    holiday("Term 2 Holiday", 8, 24, 9, 15),
    holiday("End of Year Holiday", 12, 7, 2, 2, 1),
  ],
};

const FROM_2027: YearCalendar = {
  terms: [term(1, 2, 1, 4, 30), term(2, 5, 24, 8, 20), term(3, 9, 13, 12, 3)],
  holidays: [
    holiday("Term 1 Holiday", 5, 1, 5, 23),
    holiday("Term 2 Holiday", 8, 21, 9, 12),
    holiday("End of Year Holiday", 12, 4, 1, 30, 1),
  ],
};

const calendarFor = (year: number) => (year >= 2027 ? FROM_2027 : BEFORE_2027);

import { getLocalDateString } from "@/lib/hooks/utils";

function formatDate(year: number, month: number, day: number) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function isCurrentDateInRange(start: string, end: string, today = new Date()) {
  const current = getLocalDateString(today);
  return current >= start && current <= end;
}

export function buildUgandaAcademicTerms(schoolId: string, academicYear: string) {
  const year = Number(academicYear);

  // The latest term that has started: during a break (and after Term 3) that
  // is the term just finished, not Term 1.
  const { terms } = calendarFor(year);
  const currentIndex = terms.reduce(
    (latest, term, index) =>
      isCurrentDateInRange(formatDate(year, term.startMonth, term.startDay), `${year}-12-31`) ? index : latest,
    0,
  );

  return terms.map((term, index) => {
    const startDate = formatDate(year, term.startMonth, term.startDay);
    const endDate = formatDate(year, term.endMonth, term.endDay);

    return {
      school_id: schoolId,
      name: term.name,
      code: `${term.code}-${academicYear}`,
      start_date: startDate,
      end_date: endDate,
      term_number: term.termNumber,
      academic_year: academicYear,
      is_active: true,
      is_current: index === currentIndex,
    };
  });
}

export function buildUgandaCalendarEvents(schoolId: string, academicYear: string) {
  const year = Number(academicYear);
  const { terms, holidays } = calendarFor(year);
  const termEvents = terms.map((term) => ({
    school_id: schoolId,
    title: `${term.name} Opens`,
    description:
      "Preloaded from the most recently published Uganda Ministry of Education academic term structure so schools can start with a familiar calendar.",
    event_type: "academic",
    start_date: formatDate(year, term.startMonth, term.startDay),
    // A term opening is a one-day milestone, not a season: spanning it to the
    // term end painted it on every calendar date for three months.
    end_date: formatDate(year, term.startMonth, term.startDay),
  }));

  const holidayEvents = holidays.map((holiday) => {
    return {
      school_id: schoolId,
      title: holiday.title,
      description:
        "Preloaded holiday window based on the official Uganda school term pattern. Headteachers can tweak dates later if a new circular is issued.",
      event_type: "holiday",
      start_date: formatDate(year, holiday.startMonth, holiday.startDay),
      end_date: formatDate(year + (holiday.offsetYear || 0), holiday.endMonth, holiday.endDay),
    };
  });

  return [...termEvents, ...holidayEvents];
}

/** Rows already present, keyed by identity — re-seeds insert only the rest. */
export function missingCalendarEvents(
  existing: { title: string; start_date: string; end_date: string }[],
  built: CalendarEventSeed[],
): CalendarEventSeed[] {
  const known = new Set(existing.map((e) => `${e.title}|${e.start_date}|${e.end_date}`));
  return built.filter((b) => !known.has(`${b.title}|${b.start_date}|${b.end_date}`));
}

export interface CalendarEventSeed {
  school_id: string;
  title: string;
  description: string;
  event_type: string;
  start_date: string;
  end_date: string;
}

/** Idempotent seeder: the same blind `.insert()` ran from registration,
 * onboarding, and the super-admin reseed action, triplicating every
 * preloaded event (three "Term 3 Opens" on every date). This checks first. */
/** Supabase client subset used by the idempotent calendar seeder. */
interface SeedClient {
  from(table: string): any;
}

export async function seedUgandaCalendarEvents(
  client: SeedClient,
  schoolId: string,
  academicYear: string,
): Promise<{ inserted: number }> {
  const built = buildUgandaCalendarEvents(schoolId, academicYear);
  const { data, error } = await client
    .from("events")
    .select("title,start_date,end_date")
    .eq("school_id", schoolId)
    .in("event_type", ["academic", "holiday"]);
  if (error) throw error;
  const missing = missingCalendarEvents(
    (data ?? []) as { title: string; start_date: string; end_date: string }[],
    built,
  );
  if (missing.length === 0) return { inserted: 0 };
  const { error: insertError } = await client.from("events").insert(missing);
  if (insertError) throw insertError;
  return { inserted: missing.length };
}
