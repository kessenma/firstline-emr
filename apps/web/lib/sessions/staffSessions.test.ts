// apps/web/lib/sessions/staffSessions.test.ts
// Starting, reading and ending staff sessions, and phones' last activity, over
// the in-memory store. The same over Postgres: staffSessions.db.test.ts.
import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import {
  ACTIVITY_NOTE_EVERY_MS,
  _useStaffSessionStore,
  checkStaffSession,
  endStaffSession,
  endStaffSessionsAfter,
  endStaffSessionsOf,
  sweepStaffSessions,
  memoryStaffSessionStore,
  noteStaffSessionActivity,
  readStaffSession,
  startStaffSession,
  type StaffSessionStore,
} from "./index";

const RANA = "44444444-4444-4444-8444-444444444444";
const T0 = new Date("2026-12-24T08:00:00Z");
const later = (ms: number) => new Date(T0.getTime() + ms);

let store: ReturnType<typeof memoryStaffSessionStore>;
beforeEach(() => {
  store = memoryStaffSessionStore();
  _useStaffSessionStore(store);
});
afterAll(() => _useStaffSessionStore(null));

describe("starting a session", () => {
  test("a phone sign-in writes one row with its kind, its end, the device and the stated number", async () => {
    const id = await startStaffSession({
      userId: RANA,
      kind: "phone",
      headers: new Headers({ "user-agent": "okhttp/4.12.0", "x-forwarded-for": "203.0.113.7" }),
      dataShape: 1,
      now: T0,
    });
    expect(store.rows.size).toBe(1);
    expect(await readStaffSession(id)).toEqual({
      id: id!,
      userId: RANA,
      kind: "phone",
      createdAt: T0,
      lastActiveAt: T0,
      expiresAt: new Date("2027-01-23T08:00:00Z"),
      idleMinutes: null,
      endedAt: null,
      endReason: null,
      deviceLabel: "Firstline on Android",
      lastIp: "203.0.113.7",
      appVersion: null,
      dataShape: 1,
    });
  });

  test("a browser sign-in keeps no data shape and has no idle limit yet", async () => {
    const id = await startStaffSession({ userId: RANA, kind: "web", dataShape: 4, now: T0 });
    expect(await readStaffSession(id)).toMatchObject({ kind: "web", dataShape: null, idleMinutes: null, deviceLabel: null });
  });

  test("each sign-in gets its own row", async () => {
    const a = await startStaffSession({ userId: RANA, kind: "phone" });
    const b = await startStaffSession({ userId: RANA, kind: "phone" });
    expect(a).not.toBe(b);
    expect(store.rows.size).toBe(2);
  });

  test("a row that can't be written answers null and says only the kind of error", async () => {
    const failing: StaffSessionStore = {
      ...store,
      insert: async () => {
        throw Object.assign(new Error(`insert failed for ${RANA} rana@example.test`), { code: "23503" });
      },
    };
    _useStaffSessionStore(failing);
    const errors = spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await startStaffSession({ userId: RANA, kind: "web" })).toBeNull();
      const logged = errors.mock.calls.map((c) => c.join(" ")).join("\n");
      expect(logged).toContain("could not start a session");
      expect(logged).toContain("23503");
      expect(logged).not.toContain("rana@example.test");
      expect(logged).not.toContain(RANA);
    } finally {
      errors.mockRestore();
    }
  });
});

describe("reading and ending", () => {
  test("ending is once: the first reason stays", async () => {
    const id = await startStaffSession({ userId: RANA, kind: "web", now: T0 });
    expect(await endStaffSession(id, "signed_out", later(1000))).toBe(true);
    expect(await endStaffSession(id, "ended_by_admin", later(2000))).toBe(false);
    expect(await readStaffSession(id)).toMatchObject({ endedAt: later(1000), endReason: "signed_out" });
  });

  test("an unknown id or a value that is no session id reads as nothing and ends nothing", async () => {
    expect(await readStaffSession(crypto.randomUUID())).toBeNull();
    for (const other of [undefined, null, "", "not-a-session", 12]) {
      expect(await readStaffSession(other)).toBeNull();
      expect(await endStaffSession(other, "signed_out")).toBe(false);
    }
  });
});

describe("a phone's last activity", () => {
  afterEach(() => _useStaffSessionStore(store));

  test("moves at most once a minute", async () => {
    const id = await startStaffSession({ userId: RANA, kind: "phone", now: T0 });
    // Signed in 10 s ago: the row is recent, nothing moves.
    expect(await noteStaffSessionActivity(id, later(10_000))).toBe(false);
    expect(await noteStaffSessionActivity(id, later(30_000))).toBe(false);
    expect((await readStaffSession(id))!.lastActiveAt).toEqual(T0);
    const t1 = later(10_000 + ACTIVITY_NOTE_EVERY_MS);
    expect(await noteStaffSessionActivity(id, t1)).toBe(true);
    expect((await readStaffSession(id))!.lastActiveAt).toEqual(t1);
    expect(await noteStaffSessionActivity(id, later(10_000 + ACTIVITY_NOTE_EVERY_MS + 20_000))).toBe(false);
    expect((await readStaffSession(id))!.lastActiveAt).toEqual(t1);
  });

  test("in one process a second request within the minute sends no statement", async () => {
    const id = await startStaffSession({ userId: RANA, kind: "phone", now: T0 });
    const calls = spyOn(store, "notePhoneActivity");
    await noteStaffSessionActivity(id, later(2 * ACTIVITY_NOTE_EVERY_MS));
    await noteStaffSessionActivity(id, later(2 * ACTIVITY_NOTE_EVERY_MS + 1000));
    expect(calls).toHaveBeenCalledTimes(1);
    calls.mockRestore();
  });

  test("never moves a browser's row, an ended row or an unknown one", async () => {
    const web = await startStaffSession({ userId: RANA, kind: "web", now: T0 });
    expect(await noteStaffSessionActivity(web, later(5 * ACTIVITY_NOTE_EVERY_MS))).toBe(false);
    expect((await readStaffSession(web))!.lastActiveAt).toEqual(T0);

    const ended = await startStaffSession({ userId: RANA, kind: "phone", now: T0 });
    await endStaffSession(ended, "ended_by_admin", later(1000));
    expect(await noteStaffSessionActivity(ended, later(5 * ACTIVITY_NOTE_EVERY_MS))).toBe(false);
    expect(await noteStaffSessionActivity(crypto.randomUUID(), later(5 * ACTIVITY_NOTE_EVERY_MS))).toBe(false);
    expect(await noteStaffSessionActivity("not-a-session")).toBe(false);
  });

  test("a store that fails is logged and refuses nothing", async () => {
    const id = await startStaffSession({ userId: RANA, kind: "phone", now: T0 });
    _useStaffSessionStore({
      ...store,
      notePhoneActivity: async () => {
        throw new Error("connection refused");
      },
    });
    const errors = spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await noteStaffSessionActivity(id, later(5 * ACTIVITY_NOTE_EVERY_MS))).toBe(false);
      expect(errors).toHaveBeenCalledTimes(1);
    } finally {
      errors.mockRestore();
    }
  });
});

describe("the store for tests", () => {
  test("can't be swapped in on a production server", () => {
    const env = process.env as Record<string, string | undefined>;
    const before = env.NODE_ENV;
    env.NODE_ENV = "production";
    try {
      expect(() => _useStaffSessionStore(memoryStaffSessionStore())).toThrow();
    } finally {
      env.NODE_ENV = before;
    }
  });
});

describe("the table's side lists", () => {
  test("left out of every backup, emptied by the demo reset except for visitors still in use", async () => {
    const { backupTablesFor } = await import("@/lib/backup/tables");
    for (const mode of ["clinical", "full_migration"]) expect(backupTablesFor(mode)).not.toContain("staff_sessions");
    const { WIPE_TABLES } = await import("@/lib/demo/resetPlan");
    expect(WIPE_TABLES as readonly string[]).toContain("staff_sessions");
    const { visitorAwareDeletes } = await import("@/lib/demo/visitors");
    expect(Object.keys(visitorAwareDeletes(T0))).toContain("staff_sessions");
  });
});

// Phase 1: what a token's check answers, ending an account's sessions, and the sweep.
describe("checking a token's session", () => {
  test("open: accepted, with the row", async () => {
    const id = await startStaffSession({ userId: RANA, kind: "phone", now: T0 });
    const check = await checkStaffSession(id, RANA, later(1000));
    expect(check.ok && check.session.id).toBe(id!);
  });

  test("no id, junk, an unknown id or another account's row: missing", async () => {
    const other = await startStaffSession({ userId: "55555555-5555-4555-8555-555555555555", kind: "web", now: T0 });
    for (const id of [undefined, null, 7, "not-a-session", crypto.randomUUID(), other]) {
      expect(await checkStaffSession(id, RANA, later(1000))).toEqual({ ok: false, reason: "missing" });
    }
  });

  test("ended: the row's reason", async () => {
    const id = await startStaffSession({ userId: RANA, kind: "web", now: T0 });
    await endStaffSession(id, "ended_by_admin", later(1000));
    expect(await checkStaffSession(id, RANA, later(2000))).toEqual({ ok: false, reason: "ended_by_admin" });
  });

  test("past its absolute end: ended now as max_age, and stays so", async () => {
    const id = await startStaffSession({ userId: RANA, kind: "phone", now: T0 });
    const after = later(31 * 24 * 3600 * 1000);
    expect(await checkStaffSession(id, RANA, after)).toEqual({ ok: false, reason: "max_age" });
    expect(store.rows.get(id!)).toMatchObject({ endedAt: after, endReason: "max_age" });
  });

  test("a row that can't be read throws, so nothing is accepted on it", async () => {
    const id = await startStaffSession({ userId: RANA, kind: "phone", now: T0 });
    store.read = async () => {
      throw new Error("connection refused");
    };
    await expect(checkStaffSession(id, RANA)).rejects.toThrow("connection refused");
  });
});

describe("ending an account's sessions", () => {
  const SAMI = "66666666-6666-4666-8666-666666666666";

  test("every kind by default, other accounts untouched, ended rows keep their first reason", async () => {
    const web = (await startStaffSession({ userId: RANA, kind: "web", now: T0 }))!;
    const phone = (await startStaffSession({ userId: RANA, kind: "phone", now: T0 }))!;
    const earlier = (await startStaffSession({ userId: RANA, kind: "phone", now: T0 }))!;
    const someoneElse = (await startStaffSession({ userId: SAMI, kind: "phone", now: T0 }))!;
    await endStaffSession(earlier, "signed_out", later(1000));
    expect(await endStaffSessionsOf(RANA, { reason: "ended_by_admin", now: later(2000) })).toBe(2);
    expect(store.rows.get(web)).toMatchObject({ endReason: "ended_by_admin", endedAt: later(2000) });
    expect(store.rows.get(phone)).toMatchObject({ endReason: "ended_by_admin" });
    expect(store.rows.get(earlier)).toMatchObject({ endReason: "signed_out", endedAt: later(1000) });
    expect(store.rows.get(someoneElse)!.endedAt).toBeNull();
  });

  test("only the kinds asked for, and never the one kept", async () => {
    const web = (await startStaffSession({ userId: RANA, kind: "web", now: T0 }))!;
    const phone = (await startStaffSession({ userId: RANA, kind: "phone", now: T0 }))!;
    const kept = (await startStaffSession({ userId: RANA, kind: "phone", now: T0 }))!;
    expect(await endStaffSessionsOf(RANA, { kinds: ["phone"], reason: "ended_by_you", keep: kept })).toBe(1);
    expect(store.rows.get(web)!.endedAt).toBeNull();
    expect(store.rows.get(phone)).toMatchObject({ endReason: "ended_by_you" });
    expect(store.rows.get(kept)!.endedAt).toBeNull();
  });

  test("several accounts at once (denial); junk ids are skipped", async () => {
    await startStaffSession({ userId: RANA, kind: "web", now: T0 });
    await startStaffSession({ userId: SAMI, kind: "phone", now: T0 });
    expect(await endStaffSessionsOf([RANA, SAMI, "not-an-id"], { reason: "ended_by_admin" })).toBe(2);
    expect(await endStaffSessionsOf("not-an-id", { reason: "ended_by_admin" })).toBe(0);
  });

  test("endStaffSessionsAfter logs a failure and answers 0; endStaffSessionsOf throws it", async () => {
    await startStaffSession({ userId: RANA, kind: "web", now: T0 });
    store.endForUsers = async () => {
      throw new Error("connection refused");
    };
    await expect(endStaffSessionsOf(RANA, { reason: "ended_by_admin" })).rejects.toThrow();
    const errors = spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await endStaffSessionsAfter(RANA, { reason: "ended_by_admin" })).toBe(0);
      expect(String(errors.mock.calls[0][0])).toContain("could not end sessions");
    } finally {
      errors.mockRestore();
    }
  });
});

describe("the sweep of ended rows", () => {
  const day = 24 * 3600 * 1000;

  // Rows put straight into the store: a sign-in would start the sweep itself.
  const row = (createdAt: Date, endedAt: Date | null) => {
    const id = crypto.randomUUID();
    store.rows.set(id, {
      id, userId: RANA, kind: "web", createdAt, lastActiveAt: createdAt,
      expiresAt: new Date(createdAt.getTime() + 30 * day), idleMinutes: null, endedAt,
      endReason: endedAt ? "signed_out" : null, deviceLabel: null, lastIp: null, appVersion: null, dataShape: null,
    });
    return id;
  };

  test("rows ended, or past their end, more than 30 days ago go; the rest stay", async () => {
    row(later(-90 * day), later(-31 * day));
    row(later(-61 * day), null);
    const recent = row(later(-40 * day), later(-29 * day));
    const open = row(T0, null);
    expect(await sweepStaffSessions(T0)).toBe(2);
    expect([...store.rows.keys()].sort()).toEqual([recent, open].sort());
  });

  test("a sign-in starts it at most once a day per process", async () => {
    const sweep = spyOn(store, "sweep");
    await startStaffSession({ userId: RANA, kind: "web", now: T0 });
    await startStaffSession({ userId: RANA, kind: "web", now: later(60_000) });
    expect(sweep).toHaveBeenCalledTimes(1);
    await startStaffSession({ userId: RANA, kind: "web", now: later(day + 1) });
    expect(sweep).toHaveBeenCalledTimes(2);
  });
});
