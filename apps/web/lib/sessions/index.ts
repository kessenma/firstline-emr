// apps/web/lib/sessions/index.ts
//
// Staff sessions: one row in `staff_sessions` per web, phone or command-line
// sign-in (db/schema/staffSessions.ts). Every session token a sign-in issues
// carries the row's id as `sid`.
// Plan: docs/features/sessions/plan.md.
//
// Phase 0: rows are written and phones note their last activity. A sign-in
// whose row cannot be written fails with SESSION_NOT_STARTED and signs no
// token (plan, Q25).
//
// Phase 1 (now): every reader of a session token asks checkStaffSession, so a
// token whose row has ended (sign-out, an admin, a password change, denial, a
// two-step reset) or that names no row is refused. Ended rows are swept 30
// days after their end. A phone's token from before sessions gets its row at
// its next contact (Q31, ./adoption.ts).
//
// Every place that signs a session token starts or carries a session
// (signers.guard.test.ts lists them).

import { errorSummary } from "@/lib/errorSummary";
import {
  ACTIVITY_NOTE_EVERY_MS,
  clientAddress,
  deviceLabel,
  isStaffSessionId,
  STAFF_SESSION_KINDS,
  staffSessionExpiry,
  statedNumber,
  type StaffSessionEndReason,
  type StaffSessionKind,
} from "./rules";
import type { StaffSessionAdoption } from "./adoption";

export * from "./rules";
export * from "./adoption";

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
  /** Writes a row with this id unless one exists (adopted phone tokens, Q31). */
  insertOnce(id: string, row: NewStaffSession): Promise<void>;
  read(id: string): Promise<StaffSession | null>;
  /** Ends an open row (plan D9: the first reason wins). True when this call ended it. */
  end(id: string, reason: StaffSessionEndReason, now: Date): Promise<boolean>;
  /** Moves `last_active_at` of an open phone row last moved before `before`. */
  notePhoneActivity(id: string, now: Date, before: Date): Promise<boolean>;
  /**
   * Ends every open row of these accounts whose kind is listed, except `keep`
   * (D9: rows that had ended keep their first reason). Answers how many it ended.
   */
  endForUsers(
    userIds: string[],
    kinds: readonly StaffSessionKind[],
    reason: StaffSessionEndReason,
    now: Date,
    keep: string | null,
  ): Promise<number>;
  /** Deletes rows that ended, or passed their absolute end, before `before`. */
  sweep(before: Date): Promise<number>;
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
  async insertOnce(id, row) {
    // Two first requests at once: the second insert does nothing.
    await (await pool()).query(
      `insert into staff_sessions
         (id, user_id, kind, created_at, last_active_at, expires_at, idle_minutes,
          device_label, last_ip, app_version, data_shape)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       on conflict (id) do nothing`,
      [
        id,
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
  async endForUsers(userIds, kinds, reason, now, keep) {
    if (userIds.length === 0 || kinds.length === 0) return 0;
    const { rows } = await (await pool()).query(
      `update staff_sessions set ended_at = $2, end_reason = $3
        where user_id = any($1::uuid[]) and ended_at is null
          and kind = any($4::varchar[]) and ($5::uuid is null or id <> $5::uuid)
       returning id`,
      [userIds, now, reason, [...kinds], keep],
    );
    return rows.length;
  },
  async sweep(before) {
    const { rows } = await (await pool()).query(
      `delete from staff_sessions where coalesce(ended_at, expires_at) < $1 returning id`,
      [before],
    );
    return rows.length;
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
    async insertOnce(id, row) {
      if (!rows.has(id)) rows.set(id, { ...row, id, endedAt: null, endReason: null });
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
    async endForUsers(userIds, kinds, reason, now, keep) {
      let ended = 0;
      for (const [id, row] of rows) {
        if (!userIds.includes(row.userId) || !kinds.includes(row.kind)) continue;
        if (row.endedAt || id === keep) continue;
        rows.set(id, { ...row, endedAt: now, endReason: reason });
        ended += 1;
      }
      return ended;
    },
    async sweep(before) {
      let deleted = 0;
      for (const [id, row] of rows) {
        if ((row.endedAt ?? row.expiresAt).getTime() < before.getTime()) {
          rows.delete(id);
          deleted += 1;
        }
      }
      return deleted;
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
  globalForSessions.__firstlineStaffSessionSweep = undefined;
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
    const id = await store().insert({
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
    sweepNowAndThen(now);
    return id;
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

/** Why a token's session is not accepted: a row's end reason, or `missing` (no id, no row, another account's row). */
export type StaffSessionRefusal = StaffSessionEndReason | "missing";

export type StaffSessionCheck =
  | { ok: true; session: StaffSession }
  | { ok: false; reason: StaffSessionRefusal };

/**
 * Whether the session a token names (`sid`) may be used by `userId` now
 * (plan, Phase 1): the token names a row, the row is this account's, it has
 * not ended and its absolute end has not passed (that ends it as `max_age`).
 * A token without `sid` is refused (Q6), except a phone's token from before
 * sessions (Q31): with `adoption` (from readSessionToken) its row is written
 * here the first time, once however many requests arrive together.
 *
 * A row that cannot be read is not accepted either: the error is thrown, so
 * the request fails as it does when the account cannot be read. So does an
 * adopted row that cannot be written, with SESSION_NOT_STARTED as the message
 * (the generic words of Q25), never a token without a session.
 */
export async function checkStaffSession(
  id: unknown,
  userId: string,
  now: Date = new Date(),
  adoption?: StaffSessionAdoption | null,
): Promise<StaffSessionCheck> {
  if (!isStaffSessionId(id)) return { ok: false, reason: "missing" };
  let row = await store().read(id);
  if (!row && adoption) row = await adoptPhoneSession(id, userId, adoption, now);
  if (!row || row.userId !== userId) return { ok: false, reason: "missing" };
  if (row.endedAt) return { ok: false, reason: row.endReason ?? "missing" };
  if (now.getTime() >= row.expiresAt.getTime()) {
    try {
      await store().end(id, "max_age", now);
    } catch (error) {
      console.error("[sessions] could not end a session:", errorSummary(error));
    }
    return { ok: false, reason: "max_age" };
  }
  return { ok: true, session: row };
}

/** Write the row of a phone's token from before sessions (./adoption.ts) and read it back. */
async function adoptPhoneSession(
  id: string,
  userId: string,
  adoption: StaffSessionAdoption,
  now: Date,
): Promise<StaffSession | null> {
  try {
    await store().insertOnce(id, {
      userId,
      kind: "phone",
      createdAt: adoption.createdAt,
      lastActiveAt: now,
      expiresAt: adoption.expiresAt,
      idleMinutes: null,
      deviceLabel: deviceLabel(null, "phone"),
      lastIp: null,
      appVersion: null,
      dataShape: null,
    });
    return await store().read(id);
  } catch (error) {
    console.error("[sessions] could not adopt a phone's session:", errorSummary(error));
    throw new Error(SESSION_NOT_STARTED);
  }
}

export interface EndStaffSessionsOf {
  /** Web, phone or both (default: every kind). */
  kinds?: readonly StaffSessionKind[];
  reason: StaffSessionEndReason;
  /** A session that stays open (the one making a password change). */
  keep?: string | null;
  now?: Date;
}

/**
 * End every open session of these accounts (plan D9, D10): an admin's
 * sign-out, a password change or reset, denial, a two-step reset. Answers how
 * many it ended. Errors are thrown; callers that also raise the version
 * numbers (the backstop) log them instead of failing what they did.
 */
export async function endStaffSessionsOf(
  userIds: string | string[],
  options: EndStaffSessionsOf,
): Promise<number> {
  // Account ids are UUIDs, like session ids.
  const ids = (Array.isArray(userIds) ? userIds : [userIds]).filter((id) => isStaffSessionId(id));
  if (ids.length === 0) return 0;
  const keep = isStaffSessionId(options.keep) ? options.keep : null;
  return store().endForUsers(
    ids,
    options.kinds ?? STAFF_SESSION_KINDS,
    options.reason,
    options.now ?? new Date(),
    keep,
  );
}

/**
 * Like endStaffSessionsOf, for callers whose own change already ends the
 * account's sessions through the version numbers (D10): a failure is logged
 * and the change stands.
 */
export async function endStaffSessionsAfter(
  userIds: string | string[],
  options: EndStaffSessionsOf,
): Promise<number> {
  try {
    return await endStaffSessionsOf(userIds, options);
  } catch (error) {
    console.error("[sessions] could not end sessions:", errorSummary(error));
    return 0;
  }
}

/** Rows are kept this long after they end (or pass their absolute end), then deleted. */
export const ENDED_SESSIONS_KEPT_DAYS = 30;

/** Delete rows that ended more than ENDED_SESSIONS_KEPT_DAYS ago. Answers how many. */
export async function sweepStaffSessions(now: Date = new Date()): Promise<number> {
  return store().sweep(new Date(now.getTime() - ENDED_SESSIONS_KEPT_DAYS * 24 * 60 * 60 * 1000));
}

/** The sweep runs at most this often per process, started by a sign-in (the web app has no job runner). */
const SWEEP_EVERY_MS = 24 * 60 * 60 * 1000;

function sweepNowAndThen(now: Date): void {
  const last = globalForSessions.__firstlineStaffSessionSweep;
  if (last !== undefined && now.getTime() - last < SWEEP_EVERY_MS && now.getTime() >= last) return;
  globalForSessions.__firstlineStaffSessionSweep = now.getTime();
  void sweepStaffSessions(now).catch((error) => {
    console.error("[sessions] could not sweep ended sessions:", errorSummary(error));
  });
}

// Process-wide, like the demo's activity note (lib/demo/activity.ts): a bundler
// may load this module more than once.
const globalForSessions = globalThis as unknown as {
  __firstlineStaffSessionActivity?: Map<string, number>;
  /** When this process last started the sweep of ended rows. */
  __firstlineStaffSessionSweep?: number;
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
