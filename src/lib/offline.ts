// Offline-first database using IndexedDB
// This allows the app to work without internet connection

import { runBackgroundWork } from "@/lib/background-work";
import { useEffect, useState } from "react";
import { logger } from "@/lib/logger";
import {
  payloadMatchesServerRow,
  reconcileReplayedSlot,
  stripLocalOnlySyncKeys,
  toServerWrite,
} from "@/lib/sync-payload";
import { FEE_PAYMENT_SYNCED_EVENT } from "@/lib/fee-payment-status";
import { isOutsideOfflineClassSelection } from "@/lib/offline-cache-scope";
import { reconcileCachedWalletRows } from "@/lib/offline-wallet";

const DB_NAME = "omuto.org-db";
// 10 -> 11: adds the academic_terms, homework and homework_submissions stores.
// 11 -> 12: adds student_transfers and student_promotions, so graduation and
// transfers can be queued offline.
// 13 -> 14 adds locally saved canteen wallet balances. Existing browsers only
// run onupgradeneeded when the version rises, so a version bump creates it.
const DB_VERSION = 14;

/**
 * IndexedDB key configuration for each object store, exported so unit tests can
 * assert it without a live IndexedDB (jsdom ships none).
 *
 * `sync_queue` MUST be autoIncrement: its rows are added by `save()`/`delete()`
 * without an `id`, and IndexedDB rejects an add whose keyPath (`id`) resolves
 * to `undefined` unless the store generates the key itself. v9 created this
 * store without `autoIncrement`, so every queue write threw a synchronous
 * `DataError` and the offline write pipeline had never held a single row.
 */
/**
 * Collision-resistant local id without requiring crypto.randomUUID
 * (Chrome 92+). Old Android WebViews throw on crypto.randomUUID, which used
 * to crash every offline cache write on those phones.
 */
export function newOfflineId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
  } catch {
    // fall through to the hand-built UUID below
  }
  // Table ids are Postgres uuid columns. The old `id-<time>-<random>` fallback
  // queued a row the sync endpoint could never insert ("invalid input syntax
  // for type uuid"), so offline creates on pre-92 WebViews were lost silently.
  const bytes = new Uint8Array(16);
  try {
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
      crypto.getRandomValues(bytes);
    }
  } catch {
    // Math.random below is weaker, but still unique enough for a local row.
  }
  let generated = false;
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] !== 0) {
      generated = true;
      break;
    }
  }
  if (!generated) {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => {
    const part = byte.toString(16);
    return part.length === 1 ? `0${part}` : part;
  }).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function storeOptions(storeName: string): { keyPath: string; autoIncrement?: boolean } {
  if (storeName === "sync_metadata") return { keyPath: "table" };
  if (storeName === "sync_queue") return { keyPath: "id", autoIncrement: true };
  return { keyPath: "id" };
}

/** The v9 sync queue had the wrong key configuration; later upgrades must keep queued work. */
export function shouldRecreateSyncQueueStore(oldVersion: number, storeExists: boolean): boolean {
  return storeExists && oldVersion < 10;
}

/**
 * Fired whenever the sync queue changes -- a record queued, pushed or
 * dropped.
 *
 * The queue length is the one number a teacher needs ("is my work safe?"), and
 * a 30-second poll made it lie: the register said "saved" while the count
 * still said zero. The writer now announces itself, so the number moves the
 * moment the work is queued.
 */
export const SYNC_QUEUE_EVENT = "skoolmate:sync-queue-changed";

function announceQueueChange() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(SYNC_QUEUE_EVENT));
}

interface OfflineRecord {
  id?: string | number;
  owner_user_id?: string | null;
  owner_school_id?: string | null;
  table: string;
  data: Record<string, unknown>;
  action: "create" | "update" | "delete";
  timestamp: number;
  synced: boolean;
  attempts: number;
  status?: "pending" | "syncing" | "failed" | "conflict" | "synced";
  last_attempt_at?: number;
  synced_at?: number;
  reason?: string;
}

export type OfflineQueueState = "pending" | "syncing" | "failed" | "conflict" | "synced";

export function getOfflineQueueState(item: {
  synced?: boolean;
  status?: OfflineQueueState;
  attempts?: number;
  reason?: string;
}): OfflineQueueState {
  if (item.synced || item.status === "synced") return "synced";
  if (item.status === "conflict" || item.reason?.includes("server newer")) return "conflict";
  if (item.status === "syncing") return "syncing";
  if (item.status === "failed" || (item.attempts ?? 0) >= MAX_RETRY_ATTEMPTS) return "failed";
  return "pending";
}

function getOfflineIdentity(): { userId: string | null; schoolId: string | null } {
  if (typeof localStorage === "undefined") return { userId: null, schoolId: null };
  try {
    const user = JSON.parse(localStorage.getItem("skoolmate_offline_user_v1") || "null") as { id?: unknown } | null;
    const school = JSON.parse(localStorage.getItem("skoolmate_offline_school_v1") || "null") as { id?: unknown } | null;
    return {
      userId: typeof user?.id === "string" ? user.id : null,
      schoolId: typeof school?.id === "string" ? school.id : null,
    };
  } catch {
    return { userId: null, schoolId: null };
  }
}

/** Merge a partial offline edit over the existing local copy. */
export function mergeOfflineRecord(
  existing: Record<string, unknown> | undefined,
  incoming: Record<string, unknown>,
  id: string,
  updatedAt = new Date().toISOString(),
): Record<string, unknown> {
  return { ...(existing || {}), ...incoming, id, updated_at: updatedAt };
}

/** Find an unsent write for this same row so repeated edits coalesce. */
export function findPendingWrite(
  queue: OfflineRecord[],
  table: string,
  recordId: string,
  ownerUserId?: string | null,
  ownerSchoolId?: string | null,
): OfflineRecord | undefined {
  return queue.find(
    (item) =>
      item.table === table &&
      item.data?.id === recordId &&
      !item.synced &&
      item.action !== "delete" &&
      (ownerUserId === undefined || item.owner_user_id === ownerUserId) &&
      (ownerSchoolId === undefined || item.owner_school_id === ownerSchoolId),
  );
}

const MAX_RETRY_ATTEMPTS = 3;

/**
 * How long the app waits for the local database to open before giving up on
 * it and loading from the network instead.
 *
 * Opening this database means creating 44 object stores and their indexes on
 * a first run. A low-end Android under memory pressure can take ten seconds
 * to get there, and a deadline that fires first does not just cost a slow
 * screen: it throws away the connection the browser is still building, so the
 * next visit starts from scratch. Ten seconds is long enough for a slow
 * phone and still bounded, so a genuinely blocked upgrade cannot hang the
 * screen.
 */
export const DB_OPEN_TIMEOUT_MS = 30000;
const SOFT_DELETE_TABLES = new Set(["grades", "fee_payments", "fee_structure", "fee_adjustments"]);

// PostgREST answers 404 with code PGRST205 for a table that is not in the
// schema. The refresh list that runs after every successful sign-in still
// names `timetable`, which was replaced by `timetable_slots` and whose cache
// entry nothing reads, so it is seeded here rather than paying a 404 on the
// first sync of every page load. Any other table that drifts is remembered on
// its first miss instead of on every sync after it.
const MISSING_TABLE_CODE = "PGRST205";
const missingTables = new Set<string>(["timetable"]);

type SyncItemResult =
  | { status: "synced" }
  | { status: "conflict"; reason: string }
  | { status: "failed"; reason?: string };

class OfflineDB {
  private db: IDBDatabase | null = null;
  private initPromise: Promise<void> | null = null;

  async init(): Promise<void> {
    if (this.db) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = new Promise<void>((resolve, reject) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const finish = (settle: () => void) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        settle();
      };

      // An IndexedDB upgrade blocks until every other tab/PWA connection on an
      // older version closes. Without a deadline the open request never fires
      // onsuccess or onerror, so every caller that reads the cache (students,
      // fee structure) sits on `loading: true` forever and the screen renders
      // zeros. Fail fast instead: the callers catch this and load from the
      // network.
      //
      // Four seconds was too impatient for a slow phone. Opening this
      // database means creating 44 stores and their indexes on a first run,
      // and a low-end Android under memory pressure can take ten seconds to
      // get there. A deadline that fires first does not just cost a slow
      // screen: it throws away the connection the browser is still building,
      // so the caller gives up and the next visit starts from scratch --
      // which is why the page showed zeros until the user refreshed.
      timer = setTimeout(() => {
        finish(() => {
          this.initPromise = null;
          reject(new Error("Offline database open timed out"));
        });
      }, DB_OPEN_TIMEOUT_MS);

      let request: IDBOpenDBRequest;
      let retriedWithoutVersion = false;
      try {
        request = indexedDB.open(DB_NAME, DB_VERSION);
      } catch (error) {
        finish(() => {
          this.initPromise = null;
          reject(error instanceof Error ? error : new Error(String(error)));
        });
        return;
      }

      request.onerror = () => {
        // A tab left open across a deploy still asks for the schema version it
        // shipped with, and IndexedDB refuses to open a lower version. Retry
        // without a version so that tab keeps working on the stores it already
        // knows until the user reloads.
        if (!retriedWithoutVersion && request.error?.name === "VersionError") {
          retriedWithoutVersion = true;
          const retry = indexedDB.open(DB_NAME);
          retry.onerror = request.onerror;
          retry.onblocked = request.onblocked;
          retry.onsuccess = request.onsuccess;
          retry.onupgradeneeded = request.onupgradeneeded;
          request = retry;
          return;
        }
        finish(() => {
          this.initPromise = null;
          reject(request.error ?? new Error("Offline database failed to open"));
        });
      };
      request.onblocked = () => {
        finish(() => {
          this.initPromise = null;
          reject(new Error("Offline database upgrade blocked by another open tab"));
        });
      };
      request.onsuccess = () => {
        const db = request.result;
        // Release this connection when another tab wants to upgrade, so a
        // future deploy cannot deadlock on the open we are holding now.
        db.onversionchange = () => {
          db.close();
          if (this.db === db) this.db = null;
        };
        // The deadline already fired, but the open did finish. Keep the
        // connection: the caller that gave up will be back, and handing it a
        // database that is already open is the difference between a page
        // that loads and a page that shows zeros until it is refreshed.
        if (settled) {
          if (this.db) {
            // Another connection is already in use. Keep the one we have.
            db.close();
          } else {
            this.db = db;
          }
          this.initPromise = null;
          return;
        }
        finish(() => {
          this.db = db;
          this.initPromise = null;
          resolve();
        });
      };

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        const oldVersion = (event as IDBVersionChangeEvent).oldVersion;

        const stores = [
          "students",
          "classes",
          "student_wallets",
          "subjects",
          // Cached and read by offline-hooks but never given a store, so every
          // read threw NotFoundError: Failed to execute 'transaction' on
          // 'IDBDatabase'. The academic term is the one that matters most --
          // without it the app cannot tell which term it is in while offline.
          "academic_terms",
          "homework",
          "homework_submissions",
          // Same story: read through the offline cache by hooks/attendance.ts
          // with no store to read from.
          "dorms",
          "dorm_students",
          "dorm_attendance",
          "attendance",
          "period_attendance",
          "grades",
          "fee_payments",
          "fee_structure",
          "fee_adjustments",
          "messages",
          "events",
          "timetable",
          "teacher_timetable",
          "users",
          "staff",
          "staff_attendance",
          "lesson_plans",
          "canteen_orders",
          "canteen_items",
          "canteen_sales",
          "inventory",
          "behavior_logs",
          "counseling_sessions",
          "health_records",
          "leave_requests",
          "transport_routes",
          "transport_students",
          "teacher_substitutions",
          "promotion_history",
          "student_promotions",
          "student_transfers",
          "audit_log",
          "report_cards",
          "dashboard_cache",
          "sync_queue",
          "sync_metadata",
        ];

        stores.forEach((storeName) => {
          // IndexedDB cannot change a store's keyPath/autoIncrement in place —
          // the options must be deleted and recreated. Only v9 had the invalid
          // sync_queue key. Recreating it on every later upgrade erases pending
          // changes teachers saved while offline.
          if (
            storeName === "sync_queue" &&
            shouldRecreateSyncQueueStore(oldVersion, db.objectStoreNames.contains(storeName))
          ) {
            db.deleteObjectStore(storeName);
          }

          if (!db.objectStoreNames.contains(storeName)) {
            const options = storeOptions(storeName);

            if (storeName === "sync_metadata") {
              const store = db.createObjectStore(storeName, {
                keyPath: options.keyPath,
              });
              store.createIndex("table", "table", { unique: true });
            } else {
              const store = db.createObjectStore(storeName, {
                keyPath: options.keyPath,
                ...(options.autoIncrement ? { autoIncrement: true } : {}),
              });
              store.createIndex("school_id", "school_id", { unique: false });
              store.createIndex("created_at", "created_at", { unique: false });

              if (storeName === "attendance") {
                store.createIndex("student_id", "student_id", {
                  unique: false,
                });
                store.createIndex("date", "date", { unique: false });
                store.createIndex("class_id", "class_id", { unique: false });
              }

              if (storeName === "period_attendance") {
                store.createIndex("student_id", "student_id", {
                  unique: false,
                });
                store.createIndex("date", "date", { unique: false });
                store.createIndex("class_id", "class_id", { unique: false });
                store.createIndex("period", "period", { unique: false });
              }

              if (storeName === "grades") {
                store.createIndex("student_id", "student_id", {
                  unique: false,
                });
                store.createIndex("subject_id", "subject_id", {
                  unique: false,
                });
                store.createIndex("class_id", "class_id", { unique: false });
              }

              if (storeName === "fee_payments") {
                store.createIndex("student_id", "student_id", {
                  unique: false,
                });
              }

              if (storeName === "student_wallets") {
                store.createIndex("student_id", "student_id", { unique: false });
              }
            }
          } else if (storeName === "student_wallets") {
            const store = (event.target as IDBOpenDBRequest).transaction?.objectStore(storeName);
            if (store && !store.indexNames.contains("student_id")) {
              store.createIndex("student_id", "student_id", { unique: false });
            }
          }
        });
      };
    });

    return this.initPromise;
  }

  private async ensureDb(): Promise<IDBDatabase> {
    if (!this.db) await this.init();
    return this.db!;
  }

  // Save data locally and queue for sync
  async save(table: string, data: Record<string, unknown>): Promise<Record<string, unknown>> {
    const db = await this.ensureDb();
    const identity = getOfflineIdentity();
    const id = String(data.id || newOfflineId());
    const updatedAt = new Date().toISOString();
    const rawWalletDeduction = table === "canteen_sales" ? data.pending_wallet_deduction : undefined;
    const walletDeduction = rawWalletDeduction as { student_id?: unknown; amount?: unknown } | undefined;
    const hasWalletDeduction = rawWalletDeduction !== undefined;
    if (
      hasWalletDeduction &&
      (typeof walletDeduction?.student_id !== "string" ||
        !walletDeduction.student_id ||
        !Number.isFinite(Number(walletDeduction.amount)) ||
        Number(walletDeduction.amount) <= 0)
    ) {
      throw new Error("This wallet sale is missing a valid student or amount. Reconnect and try again.");
    }
    const walletStudentId = hasWalletDeduction ? String(walletDeduction!.student_id) : null;
    const walletAmount = hasWalletDeduction ? Number(walletDeduction!.amount) : 0;

    return new Promise((resolve, reject) => {
      const storeNames: string[] = [table, "sync_queue"];
      if (hasWalletDeduction) storeNames.push("student_wallets");
      const transaction = db.transaction(storeNames, "readwrite");
      const store = transaction.objectStore(table);
      const syncStore = transaction.objectStore("sync_queue");
      const walletStore = hasWalletDeduction ? transaction.objectStore("student_wallets") : null;
      const existingRequest = store.get(id);
      let savedRecord: Record<string, unknown> | undefined;
      let failure: Error | null = null;

      const failTransaction = (message: string) => {
        failure = new Error(message);
        try {
          transaction.abort();
        } catch {
          reject(failure);
        }
      };

      const applyWalletAdjustments = (pending: OfflineRecord | undefined) => {
        if (!walletStore) return;
        const oldDeduction =
          pending?.table === "canteen_sales"
            ? (pending.data?.pending_wallet_deduction as { student_id?: unknown; amount?: unknown } | undefined)
            : undefined;
        const adjustments = new Map<string, number>();
        if (typeof oldDeduction?.student_id === "string") {
          const oldAmount = Number(oldDeduction.amount);
          if (Number.isFinite(oldAmount) && oldAmount > 0) {
            adjustments.set(oldDeduction.student_id, (adjustments.get(oldDeduction.student_id) ?? 0) + oldAmount);
          }
        }
        if (walletStudentId) {
          adjustments.set(walletStudentId, (adjustments.get(walletStudentId) ?? 0) - walletAmount);
        }

        const entries = Array.from(adjustments.entries()).filter(([, amount]) => amount !== 0);
        const applyAt = (index: number) => {
          if (index >= entries.length) return;
          const [studentId, adjustment] = entries[index];
          const request = walletStore.index("student_id").get(studentId);
          request.onsuccess = () => {
            const wallet = request.result as Record<string, unknown> | undefined;
            if (!wallet) {
              failTransaction(
                "This learner's wallet is not saved on this device. Connect to the internet before charging it.",
              );
              return;
            }
            const currentBalance = Number(wallet.balance ?? 0);
            const safeBalance = Number.isFinite(currentBalance) ? currentBalance : 0;
            const nextBalance = safeBalance + adjustment;
            if (adjustment < 0 && nextBalance < -0.000001) {
              failTransaction("The saved wallet balance is too low for this sale. Connect and refresh the balance.");
              return;
            }
            walletStore.put({ ...wallet, balance: Math.max(0, nextBalance), updated_at: updatedAt });
            applyAt(index + 1);
          };
          request.onerror = () => failTransaction("Could not update the saved wallet balance. Please try again.");
        };
        applyAt(0);
      };

      existingRequest.onsuccess = () => {
        savedRecord = mergeOfflineRecord(
          existingRequest.result as Record<string, unknown> | undefined,
          data,
          id,
          updatedAt,
        );
        store.put(savedRecord);

        const queueRequest = syncStore.getAll();
        queueRequest.onsuccess = () => {
          const pending = findPendingWrite(
            queueRequest.result as OfflineRecord[],
            table,
            id,
            identity.userId,
            identity.schoolId,
          );
          if (pending) {
            const updatedPending: OfflineRecord = {
              ...pending,
              data: savedRecord!,
              attempts: 0,
              status: "pending",
              owner_user_id: identity.userId,
              owner_school_id: identity.schoolId,
            };
            delete updatedPending.reason;
            delete updatedPending.last_attempt_at;
            syncStore.put(updatedPending);
            applyWalletAdjustments(pending);
            return;
          }

          // Keep only the latest snapshot for repeated edits made before the
          // connection returns. Preserve `create` when the row itself is new.
          syncStore.add({
            table,
            owner_user_id: identity.userId,
            owner_school_id: identity.schoolId,
            data: savedRecord!,
            action: data.id ? "update" : "create",
            timestamp: Date.now(),
            synced: false,
            attempts: 0,
            status: "pending",
          });
          applyWalletAdjustments(undefined);
        };
      };

      transaction.oncomplete = () => {
        this.queueSync().catch(() => {});
        announceQueueChange();
        resolve(savedRecord || mergeOfflineRecord(undefined, data, id, updatedAt));
      };
      transaction.onerror = () => {
        failure ??= transaction.error instanceof Error ? transaction.error : new Error("Could not save offline work.");
      };
      transaction.onabort = () => reject(failure ?? transaction.error ?? new Error("Could not save offline work."));
    });
  }

  // Get a single record from local storage
  async get(table: string, id: string): Promise<Record<string, unknown> | null> {
    const db = await this.ensureDb();

    return new Promise((resolve, reject) => {
      const transaction = db.transaction([table], "readonly");
      const store = transaction.objectStore(table);
      const request = store.get(id);

      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  }

  // Get all data from a table with optional filters
  async getAll(table: string, filters?: Record<string, unknown>): Promise<Record<string, unknown>[]> {
    const db = await this.ensureDb();

    return new Promise((resolve, reject) => {
      const transaction = db.transaction([table], "readonly");
      const store = transaction.objectStore(table);
      const filterEntries = Object.entries(filters ?? {});
      const indexedFilter = filterEntries.find(
        ([key, value]) => store.indexNames.contains(key) && (typeof value === "string" || typeof value === "number"),
      );
      const request = indexedFilter
        ? store.index(indexedFilter[0]).getAll(IDBKeyRange.only(indexedFilter[1]))
        : store.getAll();

      request.onsuccess = () => {
        let results = request.result || [];

        if (filterEntries.length > 0) {
          results = results.filter((item) => {
            return filterEntries.every(([key, value]) => item[key] === value);
          });
        }

        resolve(results);
      };
      request.onerror = () => reject(request.error);
    });
  }

  // Delete data locally and queue for sync
  async delete(table: string, id: string): Promise<void> {
    const db = await this.ensureDb();
    const identity = getOfflineIdentity();

    return new Promise((resolve, reject) => {
      const transaction = db.transaction([table, "sync_queue"], "readwrite");
      const store = transaction.objectStore(table);
      const syncStore = transaction.objectStore("sync_queue");

      // Capture the record's updated_at BEFORE deleting it locally so the sync
      // step can detect a delete that races a newer edit from another device.
      // Without it a queued delete silently destroys the other device's change.
      const getRequest = store.get(id);

      getRequest.onsuccess = () => {
        const localUpdatedAt = (getRequest.result as Record<string, unknown> | undefined)?.updated_at as
          | string
          | undefined;

        store.delete(id);

        // A create/update queued for this row must not replay after the delete:
        // the server would briefly resurrect a row the user removed. Drop those
        // pending writes, and keep a single delete item if one is already
        // queued rather than stacking duplicates.
        const queueRequest = syncStore.getAll();
        queueRequest.onsuccess = () => {
          const pending = (queueRequest.result as OfflineRecord[]).filter(
            (entry) =>
              entry.table === table &&
              entry.data?.id === id &&
              !entry.synced &&
              entry.owner_user_id === identity.userId &&
              entry.owner_school_id === identity.schoolId,
          );

          let queuedDelete: OfflineRecord | undefined;
          for (const entry of pending) {
            if (entry.id == null) continue;
            if (entry.action === "delete") {
              queuedDelete = entry;
              continue;
            }
            syncStore.delete(entry.id);
          }

          if (queuedDelete) {
            queuedDelete.data = { id, ...(localUpdatedAt ? { updated_at: localUpdatedAt } : {}) };
            queuedDelete.timestamp = Date.now();
            queuedDelete.attempts = 0;
            queuedDelete.status = "pending";
            delete queuedDelete.last_attempt_at;
            queuedDelete.owner_user_id = identity.userId;
            queuedDelete.owner_school_id = identity.schoolId;
            delete queuedDelete.reason;
            syncStore.put(queuedDelete);
          } else {
            try {
              syncStore.add({
                table,
                owner_user_id: identity.userId,
                owner_school_id: identity.schoolId,
                data: { id, ...(localUpdatedAt ? { updated_at: localUpdatedAt } : {}) },
                action: "delete",
                timestamp: Date.now(),
                synced: false,
                attempts: 0,
                status: "pending",
              });
            } catch (queueErr) {
              logger.warn("Failed to enqueue offline delete for sync", { table, queueErr });
            }
          }
        };
      };

      transaction.oncomplete = () => {
        this.queueSync().catch(() => {});
        resolve();
      };
      transaction.onerror = () => reject(transaction.error);
    });
  }

  /**
   * Drop cached server rows for every table, keeping pending work.
   *
   * Sign-out on a shared staff phone must not leave one school's roster,
   * fees and marks sitting in IndexedDB for the next teacher. Queued writes
   * (and their payloads) stay in `sync_queue`: they are the user's unsent
   * work and are only replayed under an authorised session.
   */
  async clearCachedData(): Promise<void> {
    const db = await this.ensureDb();
    const protectedStores = new Set(["sync_queue"]);
    const names = Array.from(db.objectStoreNames).filter((name) => !protectedStores.has(name));
    if (names.length === 0) return;

    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(names, "readwrite");
      for (const name of names) transaction.objectStore(name).clear();
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  }

  // Store data fetched from server into cache
  async cacheFromServer(table: string, data: Record<string, unknown>[]): Promise<void> {
    try {
      const db = await this.ensureDb();

      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction(
          table === "teacher_timetable" || table === "student_wallets"
            ? [table, "sync_metadata", "sync_queue"]
            : [table, "sync_metadata"],
          "readwrite",
        );
        const store = transaction.objectStore(table);
        const metaStore = transaction.objectStore("sync_metadata");

        if (table === "student_wallets") {
          const queueStore = transaction.objectStore("sync_queue");
          const queueRequest = queueStore.getAll();
          queueRequest.onsuccess = () => {
            const rows = reconcileCachedWalletRows(data, queueRequest.result as OfflineRecord[]);
            rows.forEach((item) => {
              if (item.id) store.put(item);
            });
          };
        } else {
          data.forEach((item) => {
            if (item.id) store.put(item);
          });
        }

        if (table === "teacher_timetable") {
          const queueStore = transaction.objectStore("sync_queue");
          const queueRequest = queueStore.getAll();
          queueRequest.onsuccess = () => {
            const queuedRows = (queueRequest.result as OfflineRecord[]).filter(
              (pending) => pending.table === table && !pending.synced && pending.data?.id,
            );
            const queuedIds = new Set(queuedRows.map((pending) => String(pending.data.id)));
            const getRequest = store.getAll();
            getRequest.onsuccess = () => {
              const incomingIds = new Set(data.map((row) => String(row.id || "")));
              for (const cachedRow of getRequest.result as Record<string, unknown>[]) {
                if (
                  cachedRow.school_id &&
                  data.some((row) => row.school_id === cachedRow.school_id) &&
                  !incomingIds.has(String(cachedRow.id)) &&
                  !queuedIds.has(String(cachedRow.id))
                ) {
                  store.delete(String(cachedRow.id));
                }
              }
              for (const pending of queuedRows) {
                if (pending.action === "delete") store.delete(String(pending.data.id));
                else store.put(pending.data);
              }
            };
          };
        }

        metaStore.put({
          table,
          last_synced: Date.now(),
          record_count: data.length,
        });

        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
      });
    } catch (error) {
      logger.warn(`Could not cache server data for ${table}; server data remains available`, error);
    }
  }

  /**
   * Remove stale, unqueued rows outside the teacher's newly downloaded class
   * set. Keep pending writes so a selection change never discards user work.
   */
  async pruneCachedTableToClassSelection(
    table: string,
    schoolId: string,
    classIds: string[],
    studentIds: string[],
  ): Promise<void> {
    const db = await this.ensureDb();
    if (!db.objectStoreNames.contains(table)) return;
    const identity = getOfflineIdentity();

    return new Promise((resolve, reject) => {
      const transaction = db.transaction([table, "sync_queue"], "readwrite");
      const store = transaction.objectStore(table);
      const queueStore = transaction.objectStore("sync_queue");
      const rowsRequest = store.getAll();
      const queueRequest = queueStore.getAll();
      let rowsReady = false;
      let queueReady = false;
      let rows: Record<string, unknown>[] = [];
      let queue: OfflineRecord[] = [];
      const prune = () => {
        if (!rowsReady || !queueReady) return;
        const queuedIds = new Set(
          queue
            .filter(
              (item) =>
                item.table === table &&
                !item.synced &&
                item.owner_user_id === identity.userId &&
                item.owner_school_id === identity.schoolId,
            )
            .map((item) => String(item.data?.id ?? "")),
        );
        for (const row of rows) {
          const rowId = typeof row.id === "string" ? row.id : "";
          if (
            rowId &&
            !queuedIds.has(rowId) &&
            isOutsideOfflineClassSelection(table, row, schoolId, classIds, studentIds)
          ) {
            store.delete(rowId);
          }
        }
      };
      rowsRequest.onsuccess = () => {
        rows = rowsRequest.result as Record<string, unknown>[];
        rowsReady = true;
        prune();
      };
      queueRequest.onsuccess = () => {
        queue = queueRequest.result as OfflineRecord[];
        queueReady = true;
        prune();
      };
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
  }

  // Get all cached data from a table (alias for getAll, for clarity)
  async getAllFromCache(table: string, filters?: Record<string, unknown>): Promise<Record<string, unknown>[]> {
    return this.getAll(table, filters);
  }

  // Get the age of cached data in milliseconds
  async getCacheAge(table: string): Promise<number | null> {
    const db = await this.ensureDb();

    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["sync_metadata"], "readonly");
      const store = transaction.objectStore("sync_metadata");
      const request = store.get(table);

      request.onsuccess = () => {
        const meta = request.result;
        if (!meta || !meta.last_synced) {
          resolve(null);
        } else {
          resolve(Date.now() - meta.last_synced);
        }
      };
      request.onerror = () => reject(request.error);
    });
  }

  // Get last synced timestamp for a table
  async getLastSynced(table: string): Promise<number | null> {
    const db = await this.ensureDb();

    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["sync_metadata"], "readonly");
      const store = transaction.objectStore("sync_metadata");
      const request = store.get(table);

      request.onsuccess = () => {
        const meta = request.result;
        resolve(meta?.last_synced || null);
      };
      request.onerror = () => reject(request.error);
    });
  }

  // Get last synced timestamps for all tables
  async getAllLastSynced(): Promise<Record<string, number>> {
    const db = await this.ensureDb();

    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["sync_metadata"], "readonly");
      const store = transaction.objectStore("sync_metadata");
      const request = store.getAll();

      request.onsuccess = () => {
        const result: Record<string, number> = {};
        for (const meta of request.result || []) {
          if (meta.last_synced) {
            result[meta.table] = meta.last_synced;
          }
        }
        resolve(result);
      };
      request.onerror = () => reject(request.error);
    });
  }

  /**
   * What is actually saved on this phone, table by table.
   *
   * Counting the stores (rather than trusting the last batch size written to
   * sync_metadata) is what makes the sync centre honest: an offline payment
   * queued but never fetched from the server still counts as saved work.
   */
  async getCacheSummary(): Promise<Array<{ table: string; last_synced: number; record_count: number }>> {
    const db = await this.ensureDb();

    const metadata = await new Promise<Array<{ table?: string; last_synced?: number }>>((resolve, reject) => {
      const transaction = db.transaction(["sync_metadata"], "readonly");
      const request = transaction.objectStore("sync_metadata").getAll();
      request.onsuccess = () => resolve((request.result || []) as Array<{ table?: string; last_synced?: number }>);
      request.onerror = () => reject(request.error);
    });

    const lastSyncedByTable = new Map<string, number>();
    for (const entry of metadata) {
      if (typeof entry.table === "string" && typeof entry.last_synced === "number") {
        lastSyncedByTable.set(entry.table, entry.last_synced);
      }
    }

    const tables = Array.from(db.objectStoreNames).filter((name) => name !== "sync_queue" && name !== "sync_metadata");

    const counts = await Promise.all(
      tables.map(
        (table) =>
          new Promise<number>((resolve) => {
            try {
              const transaction = db.transaction([table], "readonly");
              const request = transaction.objectStore(table).count();
              request.onsuccess = () => resolve(request.result || 0);
              request.onerror = () => resolve(0);
            } catch {
              resolve(0);
            }
          }),
      ),
    );

    return tables
      .map((table, index) => ({
        table,
        last_synced: lastSyncedByTable.get(table) ?? 0,
        record_count: counts[index],
      }))
      .filter((entry) => entry.record_count > 0 || entry.last_synced > 0)
      .sort((a, b) => b.last_synced - a.last_synced || b.record_count - a.record_count);
  }

  // Get pending sync items
  async getPendingSync(): Promise<OfflineRecord[]> {
    const db = await this.ensureDb();
    const identity = getOfflineIdentity();
    if (!identity.userId || !identity.schoolId) return [];

    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["sync_queue"], "readwrite");
      const store = transaction.objectStore("sync_queue");
      const request = store.getAll();

      request.onsuccess = () => {
        const all = (request.result || []) as OfflineRecord[];
        const now = Date.now();
        for (const item of all) {
          if (
            !item.synced &&
            item.status === "syncing" &&
            item.owner_user_id === identity.userId &&
            item.owner_school_id === identity.schoolId &&
            now - (item.last_attempt_at ?? item.timestamp) > 120_000
          ) {
            item.status = "pending";
            store.put(item);
          }
        }
        const items = all.filter(
          (item) =>
            !item.synced &&
            item.attempts < MAX_RETRY_ATTEMPTS &&
            item.owner_user_id === identity.userId &&
            item.owner_school_id === identity.schoolId,
        );
        resolve(items);
      };
      request.onerror = () => reject(request.error);
    });
  }

  async getFailedSync(): Promise<OfflineRecord[]> {
    const db = await this.ensureDb();
    const identity = getOfflineIdentity();
    if (!identity.userId || !identity.schoolId) return [];

    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["sync_queue"], "readonly");
      const store = transaction.objectStore("sync_queue");
      const request = store.getAll();

      request.onsuccess = () => {
        const items = (request.result || []).filter(
          (item) =>
            !item.synced &&
            item.attempts >= MAX_RETRY_ATTEMPTS &&
            item.owner_user_id === identity.userId &&
            item.owner_school_id === identity.schoolId,
        );
        resolve(items);
      };
      request.onerror = () => reject(request.error);
    });
  }

  /** Return a short, account-scoped history of writes the server accepted. */
  async getRecentSynced(limit = 30): Promise<OfflineRecord[]> {
    const db = await this.ensureDb();
    const identity = getOfflineIdentity();
    if (!identity.userId || !identity.schoolId) return [];

    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["sync_queue"], "readonly");
      const request = transaction.objectStore("sync_queue").getAll();
      request.onsuccess = () => {
        const cutoff = Date.now() - 24 * 60 * 60 * 1000;
        const items = ((request.result || []) as OfflineRecord[])
          .filter(
            (item) =>
              item.synced &&
              typeof item.synced_at === "number" &&
              item.synced_at >= cutoff &&
              item.owner_user_id === identity.userId &&
              item.owner_school_id === identity.schoolId,
          )
          .sort((a, b) => (b.synced_at ?? 0) - (a.synced_at ?? 0))
          .slice(0, Math.max(0, Math.min(100, limit)));
        resolve(items);
      };
      request.onerror = () => reject(request.error);
    });
  }

  /** Count pending work owned by another account without exposing its rows. */
  async getQuarantinedSyncCount(): Promise<number> {
    const db = await this.ensureDb();
    const identity = getOfflineIdentity();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["sync_queue"], "readonly");
      const request = transaction.objectStore("sync_queue").getAll();
      request.onsuccess = () => {
        resolve(
          (request.result || []).filter(
            (item) =>
              !item.synced &&
              (!identity.userId ||
                !identity.schoolId ||
                item.owner_user_id !== identity.userId ||
                item.owner_school_id !== identity.schoolId),
          ).length,
        );
      };
      request.onerror = () => reject(request.error);
    });
  }

  // Mark item as synced
  async markSynced(id: number): Promise<void> {
    const db = await this.ensureDb();

    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["sync_queue"], "readwrite");
      const store = transaction.objectStore("sync_queue");
      const request = store.get(id);

      request.onsuccess = () => {
        const item = request.result;
        if (item) {
          item.synced = true;
          item.status = "synced";
          item.synced_at = Date.now();
          store.put(item);
        }
        announceQueueChange();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  }

  /** Clear the local-only pending label after the server confirms a payment. */
  async clearPaymentPendingLabel(paymentId: string): Promise<void> {
    const db = await this.ensureDb();
    if (!db.objectStoreNames.contains("fee_payments")) return;

    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["fee_payments"], "readwrite");
      const store = transaction.objectStore("fee_payments");
      const request = store.get(paymentId);
      request.onsuccess = () => {
        const payment = request.result as Record<string, unknown> | undefined;
        if (payment?.offline_sync_status === "pending") {
          delete payment.offline_sync_status;
          store.put(payment);
        }
      };
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
  }

  // Increment retry attempts for a sync item
  async incrementAttempts(id: number, reason?: string): Promise<void> {
    const db = await this.ensureDb();

    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["sync_queue"], "readwrite");
      const store = transaction.objectStore("sync_queue");
      const request = store.get(id);

      request.onsuccess = () => {
        const item = request.result;
        if (item) {
          item.attempts = (item.attempts || 0) + 1;
          item.last_attempt_at = Date.now();
          item.status = item.attempts >= MAX_RETRY_ATTEMPTS ? "failed" : "pending";
          if (reason) item.reason = reason.slice(0, 500);
          store.put(item);
        }
        announceQueueChange();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  }

  async markSyncing(id: number): Promise<void> {
    const db = await this.ensureDb();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["sync_queue"], "readwrite");
      const store = transaction.objectStore("sync_queue");
      const request = store.get(id);
      request.onsuccess = () => {
        const item = request.result as OfflineRecord | undefined;
        if (item && !item.synced) {
          item.status = "syncing";
          item.last_attempt_at = Date.now();
          delete item.reason;
          store.put(item);
        }
      };
      transaction.oncomplete = () => {
        announceQueueChange();
        resolve();
      };
      transaction.onerror = () => reject(transaction.error);
    });
  }

  // Keep a conflicted item visible instead of silently dropping it: cap its
  // retries so it surfaces in Sync Center with the reason, and the local copy
  // stays in cache so the user can review before deciding to discard it.
  async markConflicted(id: number, reason: string): Promise<void> {
    const db = await this.ensureDb();

    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["sync_queue"], "readwrite");
      const store = transaction.objectStore("sync_queue");
      const request = store.get(id);

      request.onsuccess = () => {
        const item = request.result;
        if (item) {
          item.synced = false;
          item.attempts = MAX_RETRY_ATTEMPTS;
          item.status = "conflict";
          item.last_attempt_at = Date.now();
          item.reason = reason;
          store.put(item);
        }
        announceQueueChange();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  }

  // Re-apply the local version of a conflicted item. Bumps the local
  // updated_at to "now" so the server-wins guard lets it through on the next
  // sync, and clears the retry cap/reason that kept it parked.
  async retrySyncItem(id: number): Promise<void> {
    const db = await this.ensureDb();

    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["sync_queue"], "readwrite");
      const store = transaction.objectStore("sync_queue");
      const request = store.get(id);

      request.onsuccess = () => {
        const item = request.result as OfflineRecord | undefined;
        if (item) {
          item.synced = false;
          item.attempts = 0;
          item.status = "pending";
          delete item.reason;
          item.data = { ...item.data, updated_at: new Date().toISOString() };
          store.put(item);
        }
        announceQueueChange();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  }

  // Remove a sync queue item
  async removeSyncItem(id: number): Promise<void> {
    const db = await this.ensureDb();

    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["sync_queue"], "readwrite");
      const store = transaction.objectStore("sync_queue");
      const request = store.delete(id);

      request.onsuccess = () => {
        announceQueueChange();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  }

  // Clear sync queue
  async clearSyncQueue(): Promise<void> {
    const db = await this.ensureDb();

    return new Promise((resolve, reject) => {
      const transaction = db.transaction(["sync_queue"], "readwrite");
      const store = transaction.objectStore("sync_queue");
      const request = store.clear();

      request.onsuccess = () => {
        announceQueueChange();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  }

  // Ask the browser to fire a background-sync event once the device reconnects.
  // Fire-and-forget: if Background Sync is unavailable, the shared sync store
  // (src/lib/useSyncStatus.ts) still pushes the queue when the connection
  // comes back.
  private async queueSync(): Promise<void> {
    try {
      if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
      const reg = await navigator.serviceWorker.ready;
      const syncManager = (reg as unknown as { sync?: { register(tag: string): Promise<void> } }).sync;
      if (syncManager) {
        await syncManager.register("sync-queue");
      }
    } catch {
      // Background Sync not supported / registration failed — safe to ignore.
    }
  }

  // Check if online
  isOnline(): boolean {
    return typeof navigator !== "undefined" ? navigator.onLine : true;
  }

  // offlineDB.save() stamps every record with updated_at, and callers pass
  // client-only flags alongside the row. Sending any of these to PostgREST
  // makes it reject the write with PGRST204 (unknown column), so strip them
  // before the record enters the sync queue.
  // (canteen_sales does its own deletes inline and is left untouched.)
  private stripSyncKeys(data: Record<string, unknown>): Record<string, unknown> {
    return stripLocalOnlySyncKeys(data);
  }

  // The server row may have a different id from the copy made offline, so drop
  // the older copies of that slot and keep the server's.
  private async replaceCachedSlot(item: OfflineRecord, keys: string[], saved: Record<string, unknown>): Promise<void> {
    const db = await this.ensureDb();
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction([item.table, "sync_queue"], "readwrite");
      const store = transaction.objectStore(item.table);
      const queueRequest = transaction.objectStore("sync_queue").getAll();
      queueRequest.onsuccess = () => {
        const waiting = (queueRequest.result as OfflineRecord[])
          .filter((entry) => entry.table === item.table && !entry.synced && entry.id !== item.id)
          .map((entry) => entry.data as Record<string, unknown>);
        const cachedRequest = store.getAll();
        cachedRequest.onsuccess = () => {
          const result = reconcileReplayedSlot(cachedRequest.result, waiting, saved, keys);
          for (const id of result.remove) store.delete(id);
          if (result.store) store.put(saved);
        };
      };
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  }

  // Sync a single item to server
  private async syncSingleItem(item: OfflineRecord): Promise<SyncItemResult> {
    try {
      const { supabase } = await import("@/lib/supabase");
      const data = item.data as Record<string, unknown>;
      const rowId = data?.id as string | undefined;
      const localUpdatedAt = data?.updated_at as string | undefined;
      const { row: serverShape, onConflict } = toServerWrite(item.table, data);
      // The id is still needed to look the row up, even where the write omits it.
      const payload = onConflict && rowId ? { ...serverShape, id: rowId } : serverShape;

      // Server-wins conflict policy for mutable records when updated_at is
      // available. The row is fetched whole so a replay can first check whether
      // the previous attempt already committed: a lost response leaves the
      // queue item pending, and the server's updated_at trigger then reads as
      // "newer" even though the write landed. Comparing the fields we sent
      // against the row that is there avoids parking synced work as a conflict.
      if (
        rowId &&
        localUpdatedAt &&
        item.table !== "attendance" &&
        item.table !== "grades" &&
        item.table !== "canteen_sales"
      ) {
        const { data: serverRow, error: lookupError } = await supabase
          .from(item.table)
          .select("*")
          .eq("id", rowId)
          .maybeSingle();

        // A failed lookup is a connection problem, not evidence of a conflict.
        // Let the write itself decide and retry normally.
        if (!lookupError) {
          const server = serverRow as Record<string, unknown> | null;

          if (item.action === "delete") {
            // Already gone (hard delete) or already soft-deleted: the queued
            // delete has nothing left to do.
            if (!server || server.deleted_at != null) return { status: "synced" };
          } else if (payloadMatchesServerRow(payload, server)) {
            // The write committed on a previous attempt; only the response was
            // lost. Do not apply it a second time or call it a conflict.
            return { status: "synced" };
          }

          const serverUpdatedAt = server?.updated_at as string | undefined;

          if (serverUpdatedAt && new Date(serverUpdatedAt).getTime() > new Date(localUpdatedAt).getTime()) {
            return {
              status: "conflict",
              reason: `${item.table}:${rowId} server newer than offline mutation`,
            };
          }
        }
      }

      if (item.action === "delete") {
        const deleteId = (item.data as Record<string, unknown>).id as string;
        const query = supabase.from(item.table);
        const { error } = SOFT_DELETE_TABLES.has(item.table)
          ? await query.update({ deleted_at: new Date().toISOString() }).eq("id", deleteId)
          : await query.delete().eq("id", deleteId);
        if (error) throw error;
      } else if (item.table === "attendance") {
        const { error } = await supabase
          .from("attendance")
          .upsert(this.stripSyncKeys(item.data), { onConflict: "student_id,date,period_number" });
        if (error) throw error;
      } else if (item.table === "grades") {
        const { error } = await supabase.from("grades").upsert(this.stripSyncKeys(item.data), {
          onConflict: "student_id,subject_id,assessment_type,term,academic_year",
        });
        if (error) throw error;
      } else if (item.table === "report_cards") {
        const { error } = await supabase
          .from("report_cards")
          .upsert(this.stripSyncKeys(item.data), { onConflict: "student_id,academic_year,term" });
        if (error) throw error;
      } else if (item.table === "canteen_sales") {
        const data = { ...(item.data as Record<string, unknown>) };
        // Columns the canteen_sales table doesn't have / client-only flags
        delete data.updated_at;
        delete data.pending_wallet_deduction;
        const rowId = data.id as string | undefined;
        const pendingWallet = (item.data as Record<string, unknown>).pending_wallet_deduction as
          | { student_id?: string; amount?: number }
          | undefined;

        // Wallet sale creation and deduction share one server transaction. The
        // stable sale id makes a replay safe if the response is lost.
        if (pendingWallet?.student_id && pendingWallet.amount != null && rowId) {
          const { error } = await supabase.rpc("record_canteen_wallet_sale", {
            p_sale_id: rowId,
            p_school_id: data.school_id,
            p_student_id: pendingWallet.student_id,
            p_amount: pendingWallet.amount,
            p_items: data.items ?? [],
            p_created_at: data.created_at,
          });
          if (error) throw error;
          return { status: "synced" };
        }

        // Sale ids are client-generated; guard against double-insert when a
        // previous attempt inserted the row but failed on the wallet step.
        if (rowId) {
          const { data: existing } = await supabase.from("canteen_sales").select("id").eq("id", rowId).maybeSingle();
          if (!existing) {
            const { error } = await supabase.from("canteen_sales").insert(data);
            if (error) throw error;
          }
        } else {
          const { error } = await supabase.from("canteen_sales").insert(data);
          if (error) throw error;
        }

        return { status: "synced" };
      } else if (onConflict) {
        const { data: saved, error } = await supabase
          .from(item.table)
          .upsert(serverShape, { onConflict })
          .select("*")
          .single();
        if (error) throw error;
        try {
          await this.replaceCachedSlot(item, onConflict.split(","), saved as Record<string, unknown>);
        } catch (cacheError) {
          // The server has the mark; a later download repairs the local copy.
          logger.warn("Could not refresh the saved register after sync", cacheError);
        }
      } else if (item.action === "update") {
        const { id, ...updateData } = payload as Record<string, unknown> & { id: string };
        const { error } = await supabase.from(item.table).update(updateData).eq("id", id);
        if (error) throw error;
      } else {
        // Most tables have no updated_at column, so a raw insert failed with
        // PGRST204 and the row never reached the server. Strip the local-only
        // keys. Offline creates have client-generated UUIDs, so upsert by id
        // also makes replay safe if the server saved the row but its response
        // never reached the device.
        const query = supabase.from(item.table);
        const { error } = payload.id
          ? item.table === "audit_log"
            ? // The audit trail is append-only: a replay may add the event but
              // must never rewrite it, and there is no UPDATE policy to allow
              // a merge. Ignore the duplicate id instead.
              await query.upsert(payload, { onConflict: "id", ignoreDuplicates: true })
            : await query.upsert(payload, { onConflict: "id" })
          : await query.insert(payload);
        if (error) throw error;
      }
      return { status: "synced" };
    } catch (err) {
      const reason =
        err instanceof Error
          ? err.message
          : typeof err === "object" && err !== null
            ? String(
                (err as { message?: unknown }).message ?? (err as { error?: unknown }).error ?? JSON.stringify(err),
              )
            : String(err);
      return {
        status: "failed",
        reason: reason || "Unknown sync error",
      };
    }
  }

  // Sync all pending data to server with retry logic
  // apiUrl parameter is accepted for backward compatibility but unused (uses supabase directly)
  async syncToServer(_apiUrl?: string): Promise<{ success: number; failed: number; errors: string[] }> {
    const pending = await this.getPendingSync();
    let success = 0;
    let failed = 0;
    const errors: string[] = [];

    for (const item of pending) {
      const itemId = item.id as unknown as number;
      await this.markSyncing(itemId);
      const result = await this.syncSingleItem(item);

      if (result.status === "synced") {
        await this.markSynced(itemId);
        if (item.table === "fee_payments" && typeof item.data?.id === "string") {
          try {
            await this.clearPaymentPendingLabel(item.data.id);
            if (typeof window !== "undefined") window.dispatchEvent(new Event(FEE_PAYMENT_SYNCED_EVENT));
          } catch (error) {
            // The server accepted the payment; keep the UI conservative if the
            // local cache could not be refreshed and let a later pull repair it.
            logger.warn("Could not refresh local fee payment status after sync", error);
          }
        }
        success++;
      } else if (result.status === "conflict") {
        await this.markConflicted(itemId, result.reason || "server copy is newer");
        errors.push(
          `Conflict on ${item.table} (id: ${item.data?.id}): the server has a newer version. ` +
            (item.action === "delete"
              ? `Your offline delete was NOT applied because another device changed the record afterwards. ` +
                `Review it in Sync Center before deciding.`
              : `Your offline change was kept locally and NOT overwritten — review it in Sync Center before deciding.`),
        );
      } else {
        await this.incrementAttempts(itemId, result.reason);
        const newAttempts = (item.attempts || 0) + 1;
        if (newAttempts >= MAX_RETRY_ATTEMPTS) {
          errors.push(`Failed to sync ${item.table} (id: ${item.data?.id}) after ${MAX_RETRY_ATTEMPTS} attempts`);
        } else if (result.reason) {
          errors.push(`Temporary sync failure for ${item.table} (id: ${item.data?.id}): ${result.reason}`);
        }
        failed++;
      }
    }

    return { success, failed, errors };
  }

  // Bulk sync: sync all pending, then re-fetch cache from server for given tables
  async refreshAll(tables: string[]): Promise<{ synced: number; errors: string[] }> {
    const errors: string[] = [];

    // First push local changes
    const syncResult = await this.syncToServer();
    errors.push(...syncResult.errors);

    // Then pull fresh data from server into cache
    try {
      const { supabase } = await import("@/lib/supabase");
      for (const table of tables) {
        if (missingTables.has(table)) continue;
        try {
          const { data, error } = await supabase.from(table).select("*");
          if (error) {
            if (error.code === MISSING_TABLE_CODE) {
              missingTables.add(table);
              continue;
            }
            throw error;
          }
          if (data) {
            await this.cacheFromServer(table, data as Record<string, unknown>[]);
          }
        } catch (e: unknown) {
          const msg = e instanceof Error ? e.message : `Failed to refresh ${table}`;
          errors.push(msg);
        }
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Failed to import supabase";
      errors.push(msg);
    }

    return { synced: syncResult.success, errors };
  }

  /**
   * Download whole tables into the offline store, a page at a time.
   *
   * `refreshAll` asks PostgREST for one page (the default 1,000 rows), which
   * was enough for a small school but silently left the rest of a large one
   * unavailable offline. This walks pages up to a per-table cap so the core
   * registers, classes, fee structure and canteen catalogue are all present
   * before the connection is lost. It is deliberately bounded: a phone should
   * not try to mirror years of attendance history.
   */
  async warmTables(
    tables: string[],
    options: {
      pageSize?: number;
      maxRows?: number;
      schoolId?: string;
      classIds?: string[];
      academicYear?: string;
      term?: number;
      today?: string;
      recentPaymentsSince?: string;
      signal?: AbortSignal;
      onProgress?: (table: string, rows: number, total: number | null, complete: boolean) => void;
    } = {},
  ): Promise<{ tables: number; rows: number; errors: string[] }> {
    const pageSize = Math.min(Math.max(options.pageSize ?? 500, 1), 1000);
    const maxRows = Math.max(options.maxRows ?? 2000, pageSize);
    const errors: string[] = [];
    let warmedTables = 0;
    let rows = 0;

    try {
      const { supabase } = await import("@/lib/supabase");
      // teacher_timetable is related to a school through classes.class_id; it
      // has no school_id column of its own. Resolve the class scope once.
      let timetableClassIds: string[] | null = null;
      if (options.schoolId && tables.includes("teacher_timetable")) {
        const result = await supabase.from("classes").select("id").eq("school_id", options.schoolId);
        if (result.error) {
          errors.push(`teacher_timetable: ${result.error.message ?? "could not resolve school classes"}`);
          timetableClassIds = [];
        } else {
          timetableClassIds = (result.data ?? []).map((row) => String(row.id));
        }
      }
      const selectedClassIds = [...new Set((options.classIds ?? []).filter(Boolean))];
      const selectedStudentIds: string[] | null = selectedClassIds.length > 0 ? [] : null;
      const studentScopedTables = new Set([
        "student_wallets",
        "attendance",
        "period_attendance",
        "grades",
        "fee_payments",
        "report_cards",
        "behavior_logs",
        "homework_submissions",
        "transport_students",
        "dorm_students",
        "dorm_attendance",
        "student_transfers",
        "student_promotions",
        "promotion_history",
      ]);
      const classScopedTables = new Set(["teacher_timetable", "homework", "teacher_substitutions"]);
      const tablesToWarm = selectedClassIds.length > 0 ? [...new Set(["students", ...tables])] : tables;
      for (const table of tablesToWarm) {
        if (missingTables.has(table)) continue;
        if (table !== "students" && selectedStudentIds?.length === 0 && studentScopedTables.has(table)) {
          await this.pruneCachedTableToClassSelection(
            table,
            options.schoolId ?? "",
            selectedClassIds,
            selectedStudentIds,
          );
          warmedTables += 1;
          options.onProgress?.(table, 0, 0, true);
          continue;
        }
        if (
          table === "teacher_timetable" &&
          options.schoolId &&
          timetableClassIds !== null &&
          !timetableClassIds.length
        ) {
          warmedTables += 1;
          options.onProgress?.(table, 0, 0, true);
          continue;
        }
        let offset = 0;
        let tableRows = 0;
        let lastBatchLength = 0;
        let cursor: string | number | null = null;
        let tableFailed = false;

        const tableCap = table === "students" || table === "classes" || table === "student_wallets" ? 10000 : maxRows;
        let total: number | null = null;
        while (tableRows < tableCap) {
          if (options.signal?.aborted) throw new Error("Preparation cancelled");
          const to = Math.min(offset + pageSize - 1, tableCap - 1);
          try {
            const result = await runBackgroundWork(async () => {
              const controller = new AbortController();
              const cancel = () => controller.abort();
              options.signal?.addEventListener("abort", cancel, { once: true });
              const timeout = setTimeout(cancel, 20_000);
              try {
                let query = supabase.from(table).select("*", { count: "exact" });
                if (selectedClassIds.length > 0 && table === "students") query = query.in("class_id", selectedClassIds);
                else if (selectedClassIds.length > 0 && table === "classes") query = query.in("id", selectedClassIds);
                else if (selectedClassIds.length > 0 && classScopedTables.has(table))
                  query = query.in("class_id", selectedClassIds);
                else if (selectedStudentIds && studentScopedTables.has(table))
                  query = query.in("student_id", selectedStudentIds);
                else if (options.schoolId && table === "teacher_timetable")
                  query = query.in("class_id", timetableClassIds ?? []);
                if (options.schoolId && table !== "teacher_timetable") query = query.eq("school_id", options.schoolId);
                if ((table === "attendance" || table === "period_attendance") && options.today)
                  query = query.eq("date", options.today);
                if (table === "grades" && options.academicYear) {
                  query = query.eq("academic_year", options.academicYear);
                  if (options.term) query = query.eq("term", options.term);
                }
                if (table === "fee_payments" && options.recentPaymentsSince)
                  query = query.gte("payment_date", options.recentPaymentsSince);
                // Stable paging matters even while another phone inserts records.
                if (cursor !== null) query = query.gt("id", cursor);
                query = query.order("id", { ascending: true }).range(0, to - offset);
                return await query.abortSignal(controller.signal);
              } finally {
                clearTimeout(timeout);
                options.signal?.removeEventListener("abort", cancel);
              }
            }, options.signal);
            if (options.signal?.aborted) throw new Error("Preparation cancelled");
            if (total === null) total = result.count;

            if (result.error) {
              if (result.error.code === MISSING_TABLE_CODE) missingTables.add(table);
              errors.push(`${table}: ${result.error.message ?? "could not download"}`);
              tableFailed = true;
              break;
            }

            const batch = (result.data as Record<string, unknown>[] | null) ?? [];
            lastBatchLength = batch.length;
            if (batch.length > 0) {
              if (table === "students" && selectedStudentIds) {
                selectedStudentIds.push(...batch.map((row) => String(row.id)).filter(Boolean));
              }
              const cacheRows =
                table === "teacher_timetable" && options.schoolId
                  ? batch.map((row) => ({ ...row, school_id: options.schoolId }))
                  : batch;
              await this.cacheFromServer(table, cacheRows);
            }
            tableRows += batch.length;
            rows += batch.length;
            const complete = total !== null && tableRows >= total;
            options.onProgress?.(table, tableRows, total, complete);
            if (complete || batch.length === 0) break;
            cursor = batch[batch.length - 1]?.id as string | number;
            offset += batch.length;
          } catch (error) {
            errors.push(`${table}: ${error instanceof Error ? error.message : "could not download"}`);
            tableFailed = true;
            break;
          }
        }

        // Reaching a safety cap is not a successful preparation. Previously
        // this left a partial table in cache but no error, so the warmer marked
        // the whole device ready and skipped another attempt for 24 hours.
        // If the server cannot provide an exact count, conservatively call a
        // full final page incomplete rather than claiming unverified coverage.
        const reachedCapWithoutCompleteCoverage =
          tableRows >= tableCap && (total === null ? lastBatchLength > 0 : tableRows < total);
        if (reachedCapWithoutCompleteCoverage) {
          tableFailed = true;
          errors.push(
            `${table}: downloaded ${tableRows} of ${total ?? "an unknown number of"} records; narrow the class selection and download again`,
          );
          options.onProgress?.(table, tableRows, total, false);
        }

        if (!tableFailed) {
          if (selectedClassIds.length > 0 && options.schoolId) {
            await this.pruneCachedTableToClassSelection(
              table,
              options.schoolId,
              selectedClassIds,
              selectedStudentIds ?? [],
            );
          }
          warmedTables += 1;
          options.onProgress?.(table, tableRows, total, total !== null && tableRows >= total);
        }
      }
    } catch (error) {
      errors.push(error instanceof Error ? error.message : "Could not start the offline download");
    }

    return { tables: warmedTables, rows, errors };
  }

  // Conflict resolution: server data wins, overwrite local cache
  async resolveConflicts(table: string, serverData: Record<string, unknown>[]): Promise<void> {
    await this.cacheFromServer(table, serverData);
  }
}

// Singleton instance
export const offlineDB = new OfflineDB();

// React hook for offline status
export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    setIsOnline(navigator.onLine);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  return isOnline;
}
