// apps/web/lib/sessions/index.ts
//
// Staff sessions: one row in `staff_sessions` per web, phone or command-line
// sign-in (db/schema/staffSessions.ts). Every session token a sign-in issues
// carries the row's id as `sid`.
// Plan: docs/features/sessions/plan.md.
//
// Phase 0 (now): rows are written and phones note their last activity;
// nothing is refused because of a row. A sign-in whose row cannot be written
// fails with SESSION_NOT_STARTED and signs no token (plan, Q25).
//
// Every place that signs a session token starts or carries a session
// (signers.guard.test.ts lists them).

import { errorSummary } from "@/lib/errorSummary";
import {
  ACTIVITY_NOTE_EVERY_MS,
  clientAddress,
  deviceLabel,
  isStaffSessionId,
  staffSessionExpiry,
  statedNumber,
  type StaffSessionEndReason,
  type StaffSessionKind,
} from "./rules";

export * from "./rules";

export interface StaffSession {
  id: string;
  userId: string;
  kind: StaffSessionKind;
  createdAt: Date;
  lastActiveAt: Date;
  expiresAt: Date;
  idleMinutes: number | null;
  endedAt: Date | null;
  endReason: StaffSessionEndReason | null;
  deviceLabel: string | null;
  lastIp: string | null;
  appVersion: string | null;
  dataShape: number | null;
}

export type NewStaffSession = Omit<StaffSession, "id" | "endedAt" | "endReason">;

/** Where rows live: Postgres, or a Map in tests. */
export interface StaffSessionStore {
  /** Writes the row and answers its new id. */
  insert(row: NewStaffSession): Promise<string>;
  read(id: string): Promise<StaffSession | null>;
  /** Ends an open row (plan D9: the first reason wins). True when this call ended it. */
  end(id: string, reason: StaffSessionEndReason, now: Date): Promise<boolean>;
  /** Moves `last_active_at` of an open phone row last moved before `before`. */
  notePhoneActivity(id: string, now: Date, before: Date): Promise<boolean>;
}

type Pool = { query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> };

// The pool is loaded when first used, so nothing here connects at import time
// and route tests' database stand-ins are not touched by the import.
async function pool(): Promise<Pool> {
  const { getPool } = await import("@/db/connection");
  return getPool() as unknown as Pool;
}

const COLUMNS = `id, user_id, kind, created_at, last_active_at, expires_at, idle_minutes,
  ended_at, end_reason, device_label, last_ip, app_version, data_shape`;

function fromRow(r: Record<string, unknown>): StaffSession {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    kind: r.kind as StaffSessionKind,
    createdAt: r.created_at as Date,
    lastActiveAt: r.last_active_at as Date,
    expiresAt: r.expires_at as Date,
    idleMinutes: (r.idle_minutes as number | null) ?? null,
    endedAt: (r.ended_at as Date | null) ?? null,
    endReason: (r.end_reason as StaffSessionEndReason | null) ?? null,
    deviceLabel: (r.device_label as string | null) ?? null,
    lastIp: (r.last_ip as string | null) ?? null,
    appVersion: (r.app_version as string | null) ?? null,
    dataShape: (r.data_shape as number | null) ?? null,
  };
}

const postgresStore: StaffSessionStore = {
  async insert(row) {
    const { rows } = await (await pool()).query(
      `insert into staff_sessions
         (user_id, kind, created_at, last_active_at, expires_at, idle_minutes,
          device_label, last_ip, app_version, data_shape)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       returning id`,
      [
        row.userId,
        row.kind,
        row.createdAt,
        row.lastActiveAt,
        row.expiresAt,
        row.idleMinutes,
        row.deviceLabel,
        row.lastIp,
        row.appVersion,
        row.dataShape,
      ],
    );
    return String(rows[0].id);
  },
  async read(id) {
    const { rows } = await (await pool()).query(
      `select ${COLUMNS} from staff_sessions where id = $1`,
      [id],
    );
    return rows[0] ? fromRow(rows[0]) : null;
  },
  async end(id, reason, now) {
    const { rows } = await (await pool()).query(
      `update staff_sessions set ended_at = $2, end_reason = $3
        where id = $1 and ended_at is null
       returning id`,
      [id, now, reason],
    );
    return rows.length > 0;
  },
  async notePhoneActivity(id, now, before) {
    // Writes nothing (and no WAL) when the row was moved recently, has ended
    // or is not a phone's: a browser's activity comes only from input (D4).
    const { rows } = await (await pool()).query(
      `update staff_sessions set last_active_at = $2
        where id = $1 and kind = 'phone' and ended_at is null and last_active_at < $3
       returning id`,
      [id, now, before],
    );
    return rows.length > 0;
  },
};

/** The same rules over a Map, for tests. */
export function memoryStaffSessionStore(): StaffSessionStore & { rows: Map<string, StaffSession> } {
  const rows = new Map<string, StaffSession>();
  return {
    rows,
    async insert(row) {
      const id = crypto.randomUUID();
      rows.set(id, { ...row, id, endedAt: null, endReason: null });
      return id;
    },
    async read(id) {
      const row = rows.get(id);
      return row ? { ...row } : null;
    },
    async end(id, reason, now) {
      const row = rows.get(id);
      if (!row || row.endedAt) return false;
      rows.set(id, { ...row, endedAt: now, endReason: reason });
      return true;
    },
    async notePhoneActivity(id, now, before) {
      const row = rows.get(id);
      if (!row || row.kind !== "phone" || row.endedAt) return false;
      if (row.lastActiveAt.getTime() >= before.getTime()) return false;
      rows.set(id, { ...row, lastActiveAt: now });
      return true;
    },
  };
}

let storeInUse: StaffSessionStore | null = null;

/** Tests only: keep rows in `store` instead of Postgres (null: back to Postgres). */
export function _useStaffSessionStore(store: StaffSessionStore | null): void {
  if (process.env.NODE_ENV === "production") {
    throw new Error("The staff session store can't be replaced on a production server");
  }
  storeInUse = store;
  activityState().clear();
}

function store(): StaffSessionStore {
  return storeInUse ?? postgresStore;
}

type RequestHeaders = Parameters<typeof clientAddress>[0];

export interface StartStaffSession {
  userId: string;
  kind: StaffSessionKind;
  /** The sign-in request's headers: device label and address are read from them. */
  headers?: RequestHeaders;
  /** Phones: the data shape number the app stated at sign-in. */
  dataShape?: unknown;
  now?: Date;
}

/**
 * What a sign-in answers when its session row can't be written (plan, Q25).
 * Only a database in trouble gets there, so the words are the generic ones.
 */
export const SESSION_NOT_STARTED = "Something went wrong. Try again.";

/**
 * Write the row for a sign-in and answer its id, to be signed into every token
 * the sign-in issues (`sessionId` in signSessionToken). Answers null when the
 * row could not be written, after logging the kind of error: the caller then
 * fails the sign-in with SESSION_NOT_STARTED and signs nothing.
 */
export async function startStaffSession(input: StartStaffSession): Promise<string | null> {
  const now = input.now ?? new Date();
  try {
    return await store().insert({
      userId: input.userId,
      kind: input.kind,
      createdAt: now,
      lastActiveAt: now,
      expiresAt: staffSessionExpiry(now),
      // Browsers get an idle limit with the settings of Phase 2.
      idleMinutes: null,
      deviceLabel: deviceLabel(input.headers, input.kind),
      lastIp: clientAddress(input.headers),
      appVersion: null,
      dataShape: input.kind === "phone" ? statedNumber(input.dataShape) : null,
    });
  } catch (error) {
    console.error("[sessions] could not start a session:", errorSummary(error));
    return null;
  }
}

/** The row of a session id, or null (also for a value that is not a session id). */
export async function readStaffSession(id: unknown): Promise<StaffSession | null> {
  if (!isStaffSessionId(id)) return null;
  return store().read(id);
}

/** End a session once (plan D9). True when this call ended it, false when it had ended or is unknown. */
export async function endStaffSession(
  id: unknown,
  reason: StaffSessionEndReason,
  now: Date = new Date(),
): Promise<boolean> {
  if (!isStaffSessionId(id)) return false;
  return store().end(id, reason, now);
}

// Process-wide, like the demo's activity note (lib/demo/activity.ts): a bundler
// may load this module more than once.
const globalForSessions = globalThis as unknown as {
  __firstlineStaffSessionActivity?: Map<string, number>;
};

/** Session ids remembered for the throttle; the map starts over beyond this. */
const ACTIVITY_IDS_KEPT = 5_000;

function activityState(): Map<string, number> {
  if (!globalForSessions.__firstlineStaffSessionActivity) {
    globalForSessions.__firstlineStaffSessionActivity = new Map();
  }
  return globalForSessions.__firstlineStaffSessionActivity;
}

/**
 * A request with a phone's session token was accepted: note the phone's last
 * activity. At most one statement a minute per session and process; the row
 * itself is moved at most once a minute. Never makes the request wait or fail:
 * callers don't await it. The promise answers whether the row moved (tests).
 */
export function noteStaffSessionActivity(id: unknown, now: Date = new Date()): Promise<boolean> {
  if (!isStaffSessionId(id)) return Promise.resolve(false);
  const seen = activityState();
  const last = seen.get(id);
  if (last !== undefined && now.getTime() - last < ACTIVITY_NOTE_EVERY_MS && now.getTime() >= last) {
    return Promise.resolve(false);
  }
  if (seen.size >= ACTIVITY_IDS_KEPT) seen.clear();
  seen.set(id, now.getTime());
  return store()
    .notePhoneActivity(id, now, new Date(now.getTime() - ACTIVITY_NOTE_EVERY_MS))
    .catch((error) => {
      console.error("[sessions] could not note activity:", errorSummary(error));
      return false;
    });
}
