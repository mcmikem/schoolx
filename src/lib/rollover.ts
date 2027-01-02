import { feeAppliesToStudent } from "@/lib/operations";

/**
 * Plans the move to a new school year. Classes are kept, with their fees,
 * teachers and timetables; pupils move up through them.
 */

export interface RolloverClass {
  id: string;
  name: string;
}

export interface RolloverPupil {
  id: string;
  class_id: string | null;
  status?: string | null;
}

export interface ClassMove {
  classId: string;
  from: string;
  /** null when these pupils leave the school or cannot be moved. */
  toId: string | null;
  to: string | null;
  outcome: "move" | "leave" | "stay";
  reason?: string;
  pupilIds: string[];
}

export interface SavedRollover {
  completed_at: string;
  to_year: string;
  status: "incomplete" | "done";
  /** Target class id to pupil ids. Applying it twice changes nothing. */
  moves: Record<string, string[]>;
  leavers: string[];
  /** Pupil id to the opening balance that keeps what they owe unchanged. */
  balances?: Record<string, number>;
}

export interface CarryPupil {
  id: string;
  class_id: string | null;
  opening_balance?: number | string | null;
  boarding_status?: string | null;
  takes_meals?: boolean | null;
  is_new_admission?: boolean | null;
}

export interface CarryFee {
  class_id: string | null;
  amount: number | string;
  academic_year?: string | number | null;
  name?: string | null;
  category?: string | null;
  boarding_status?: string | null;
}

/**
 * A balance is all the fees of the pupil's present class less all payments, so
 * changing class would rewrite earlier years. This returns the opening balance
 * each moved pupil needs for earlier years to stay as they were billed.
 */
export function carriedBalances(
  pupils: CarryPupil[],
  moves: Record<string, string[]>,
  fees: CarryFee[],
  newYear: string,
): Record<string, number> {
  const earlier = fees.filter((fee) => String(fee.academic_year ?? "").slice(0, 4) < newYear.slice(0, 4));
  const billed = (pupil: CarryPupil) =>
    earlier
      .filter((fee) => feeAppliesToStudent(fee as never, pupil as never))
      .reduce((sum, fee) => sum + Number(fee.amount || 0), 0);

  const byId = new Map(pupils.map((pupil) => [pupil.id, pupil]));
  const balances: Record<string, number> = {};
  for (const [classId, ids] of Object.entries(moves)) {
    for (const id of ids) {
      const pupil = byId.get(id);
      if (!pupil) continue;
      const difference = billed(pupil) - billed({ ...pupil, class_id: classId });
      if (difference !== 0) balances[id] = Number(pupil.opening_balance || 0) + difference;
    }
  }
  return balances;
}

const NURSERY = ["baby", "middle", "top"];

/** Position on the Ugandan class ladder, with the stream kept apart. */
export function parseClassName(
  name: string,
): { rank: number; section: "primary" | "secondary"; stream: string } | null {
  const trimmed = name.trim();
  const nursery = /^(baby|middle|top)(?:\s+class)?\b\s*(.*)$/i.exec(trimmed);
  if (nursery) {
    return { rank: NURSERY.indexOf(nursery[1].toLowerCase()), section: "primary", stream: nursery[2].toLowerCase() };
  }
  const numbered = /^([ps])\.?\s?([1-7])(?!\d)\s*(.*)$/i.exec(trimmed);
  if (!numbered) return null;
  const level = Number(numbered[2]);
  const secondary = numbered[1].toLowerCase() === "s";
  if (secondary && level > 6) return null;
  return {
    rank: secondary ? level : NURSERY.length - 1 + level,
    section: secondary ? "secondary" : "primary",
    stream: numbered[3].trim().toLowerCase(),
  };
}

const LAST_RANK = { primary: NURSERY.length - 1 + 7, secondary: 6 };

export function planRollover(classes: RolloverClass[], pupils: RolloverPupil[]): ClassMove[] {
  const parsed = classes.map((item) => ({ ...item, place: parseClassName(item.name) }));

  return parsed
    .map((item): ClassMove & { order: number } => {
      const pupilIds = pupils.filter((p) => p.class_id === item.id && p.status === "active").map((p) => p.id);
      const base = { classId: item.id, from: item.name, toId: null, to: null, pupilIds };
      const place = item.place;
      if (!place) {
        return { ...base, order: 99, outcome: "stay", reason: "Class name not recognised" };
      }
      const order = (place.section === "secondary" ? 20 : 0) + place.rank;
      if (place.rank === LAST_RANK[place.section]) return { ...base, order, outcome: "leave" };

      const above = parsed.filter((c) => c.place?.section === place.section && c.place.rank === place.rank + 1);
      const target = above.find((c) => c.place?.stream === place.stream) ?? (above.length === 1 ? above[0] : null);
      if (!target) {
        const reason = above.length ? "More than one stream above; move by hand" : "No class above; add it first";
        return { ...base, order, outcome: "stay", reason };
      }
      return { ...base, order, outcome: "move", toId: target.id, to: target.name };
    })
    .filter((move) => move.pupilIds.length > 0)
    .sort((a, b) => a.order - b.order || a.from.localeCompare(b.from))
    .map(({ order: _order, ...move }) => move);
}

/** Turns the preview into the changes to save, leaving repeaters where they are. */
export function buildRolloverChanges(plan: ClassMove[], repeating: ReadonlySet<string>) {
  const moves: Record<string, string[]> = {};
  const leavers: string[] = [];
  for (const item of plan) {
    const ids = item.pupilIds.filter((id) => !repeating.has(id));
    if (item.outcome === "leave") leavers.push(...ids);
    else if (item.toId && ids.length) moves[item.toId] = [...(moves[item.toId] ?? []), ...ids];
  }
  return { moves, leavers };
}

/** The school year being started: from September it is the next calendar year. */
export function newSchoolYear(today: Date): string {
  return String(today.getMonth() >= 8 ? today.getFullYear() + 1 : today.getFullYear());
}

/** A second rollover within half a year would move everyone up two classes. */
export function rolledOverRecently(saved: SavedRollover | null, today: Date): boolean {
  if (!saved?.completed_at || saved.status === "incomplete") return false;
  return today.getTime() - new Date(saved.completed_at).getTime() < 183 * 24 * 60 * 60 * 1000;
}

export interface PromotionRules {
  /** Lowest average, out of 100, to move up. */
  passMark: number;
  /** Lowest share of marked days attended, out of 100. */
  minAttendance: number;
  /** Most subjects below 40 a pupil may have and still move up. */
  maxFailed: number;
}

/** Fewer marked days than this say too little to hold a pupil back. */
export const MIN_DAYS_MARKED = 20;

export const DEFAULT_RULES: PromotionRules = { passMark: 50, minAttendance: 75, maxFailed: 2 };

export interface PupilRecord {
  /** Per subject percentage. */
  subjects: number[];
  daysMarked: number;
  daysPresent: number;
}

export const averageOf = (record?: PupilRecord) =>
  record?.subjects.length ? record.subjects.reduce((sum, mark) => sum + mark, 0) / record.subjects.length : null;

/**
 * Why a pupil should repeat; empty means move up. A rule with no records to
 * judge by holds nobody back: an unentered mark is not a failed one.
 */
export function repeatReasons(record: PupilRecord | undefined, rules: PromotionRules): string[] {
  if (!record) return [];
  const reasons: string[] = [];
  const average = averageOf(record);
  if (average !== null && average < rules.passMark) reasons.push(`average ${Math.round(average)}%`);
  const failed = record.subjects.filter((mark) => mark < 40).length;
  if (failed > rules.maxFailed) reasons.push(`${failed} subjects below 40`);
  if (record.daysMarked >= MIN_DAYS_MARKED) {
    const attendance = (record.daysPresent / record.daysMarked) * 100;
    if (attendance < rules.minAttendance) reasons.push(`attendance ${Math.round(attendance)}%`);
  }
  return reasons;
}
