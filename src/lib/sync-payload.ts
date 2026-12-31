/**
 * Helpers shared by the offline queue and the sync API.
 *
 * Both paths replay the same queued rows. Keeping the payload shaping and the
 * "did this already land?" comparison in one place means a fix to either side
 * cannot drift from the other.
 */

export const LOCAL_ONLY_SYNC_KEYS = [
  "updated_at",
  "isDemo",
  "schoolId",
  "pending_wallet_deduction",
  "offline_sync_status",
] as const;

/** Fields that must never be changed through the generic service-role replay path. */
export const PROTECTED_SYNC_UPDATE_KEYS = [
  "school_id",
  "student_id",
  "class_id",
  "user_id",
  "auth_id",
  "created_by",
  "owner_id",
  "parent_id",
  "teacher_id",
] as const;

const LOCAL_ONLY = new Set<string>(LOCAL_ONLY_SYNC_KEYS);

/**
 * Remove keys that exist only on the phone.
 *
 * offlineDB.save() stamps every row with updated_at and callers pass client
 * flags alongside it. Sending any of these to PostgREST makes it reject the
 * write with PGRST204 (unknown column).
 */
export function stripLocalOnlySyncKeys(data: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (!LOCAL_ONLY.has(key)) result[key] = value;
  }
  return result;
}

// Fields the device keeps for display that are not columns on the server:
// joined rows cached by the screens, and a school id teacher_timetable lacks.
const NON_COLUMN_KEYS: Record<string, readonly string[]> = {
  students: ["classes", "houses"],
  teacher_timetable: ["subjects", "school_id"],
};

// Registers hold one row per pupil and slot, so a mark made again offline has
// to replace that row, whatever id the device gave it.
const REPLAY_NATURAL_KEYS: Record<string, string> = {
  dorm_attendance: "student_id,dorm_id,date,check_type",
  period_attendance: "student_id,date,period",
};

/** Shape a queued record into what the server table accepts. */
export function toServerWrite(
  table: string,
  data: Record<string, unknown>,
): { row: Record<string, unknown>; onConflict: string | null } {
  const row = stripLocalOnlySyncKeys(data);
  for (const key of NON_COLUMN_KEYS[table] ?? []) delete row[key];
  const onConflict = REPLAY_NATURAL_KEYS[table] ?? null;
  if (onConflict) delete row.id;
  return { row, onConflict };
}

/**
 * After a register mark is replayed, which saved copies of that pupil's slot
 * are out of date? Copies still waiting in the queue are left alone, and the
 * server row is only stored when nothing newer is waiting.
 */
export function reconcileReplayedSlot(
  cached: Record<string, unknown>[],
  waiting: Record<string, unknown>[],
  saved: Record<string, unknown>,
  keys: readonly string[],
): { remove: string[]; store: boolean } {
  const sameSlot = (row: Record<string, unknown>) => keys.every((key) => String(row[key]) === String(saved[key]));
  const waitingIds = new Set(waiting.filter(sameSlot).map((row) => String(row.id)));
  const remove = cached
    .filter(sameSlot)
    .map((row) => String(row.id))
    .filter((id) => id !== String(saved.id) && !waitingIds.has(id));
  return { remove, store: waitingIds.size === 0 };
}

export function stripProtectedSyncUpdateKeys(data: Record<string, unknown>): Record<string, unknown> {
  const result = stripLocalOnlySyncKeys(data);
  for (const key of PROTECTED_SYNC_UPDATE_KEYS) delete result[key];
  return result;
}

function sameValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (left === null || left === undefined || right === null || right === undefined) {
    return (left ?? null) === (right ?? null);
  }
  if (typeof left === "number" || typeof right === "number") {
    const leftNumber = Number(left);
    const rightNumber = Number(right);
    return Number.isFinite(leftNumber) && Number.isFinite(rightNumber) && leftNumber === rightNumber;
  }
  if (typeof left === "object" || typeof right === "object") {
    try {
      return JSON.stringify(left) === JSON.stringify(right);
    } catch {
      return false;
    }
  }
  return String(left) === String(right);
}

/**
 * Has this queued write already reached the server?
 *
 * A committed write whose response never made it back to the phone leaves the
 * queue item pending. Replaying it used to be misread as a conflict whenever
 * the server's updated_at trigger had moved past the local stamp, which parked
 * work that had, in fact, saved. Comparing the fields we sent against the row
 * that is actually there answers the real question: is the server already in
 * the state this write asked for?
 *
 * Identity and server-managed columns are ignored: they cannot tell us whether
 * the write landed.
 */
export function payloadMatchesServerRow(
  payload: Record<string, unknown>,
  serverRow: Record<string, unknown> | null | undefined,
): boolean {
  if (!serverRow) return false;

  const ignored = new Set<string>(["id", "created_at", "updated_at", ...LOCAL_ONLY]);
  const entries = Object.entries(payload).filter(([key, value]) => !ignored.has(key) && value !== undefined);

  if (entries.length === 0) return false;

  return entries.every(([key, value]) => key in serverRow && sameValue(value, serverRow[key]));
}
