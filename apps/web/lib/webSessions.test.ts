// Web sessions end when the account's web session version moves on (password
// change or reset), with a stand-in database.
import { beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { CLINICIAN } from "@firstline/shared/user";

const ID = "dddddddd-4444-4444-8444-444444444444";
type Row = {
  webSessionVersion: number;
  accountType?: string | null;
  doctorSpecialty?: string[] | null;
  admin?: { id: string } | null;
};
const state: { row: Row | undefined; fail: boolean } = {
  row: { webSessionVersion: 0 },
  fail: false,
};

const fakeDb = {
  query: {
    users: {
      findFirst: async () => {
        if (state.fail) throw new Error("connection refused");
        return state.row;
      },
    },
  },
};
// The rest of the module for lib/auth.ts (the jwt callback test).
mock.module("@/db/connection", () => ({
  db: fakeDb,
  pool: {},
  getPool: () => ({}),
  testConnection: async () => true,
}));

let ws: typeof import("./webSessions");
beforeAll(async () => {
  ws = await import("./webSessions");
});
beforeEach(() => {
  state.row = { webSessionVersion: 0 };
  state.fail = false;
});

describe("web session version", () => {
  test("sessions issued before sessions carried a version count as 0", async () => {
    expect(ws.webSessionVersionOf({})).toBe(0);
    expect(await ws.webSessionIsCurrent(ID, {})).toBe(true);
  });

  test("a password change ends sessions issued before it", async () => {
    const before = { id: ID, wv: 0 };
    state.row = { webSessionVersion: 1 };
    expect(await ws.webSessionIsCurrent(ID, before)).toBe(false);
    await expect(ws.requireCurrentWebSession(before)).rejects.toBeInstanceOf(ws.WebSessionEndedError);
    // A session signed in after the change carries the new version.
    await expect(ws.requireCurrentWebSession({ id: ID, wv: 1 })).resolves.toBeUndefined();
  });

  test("an account that no longer exists has no web sessions", async () => {
    state.row = undefined;
    await expect(ws.requireCurrentWebSession({ id: ID, wv: 0 })).rejects.toBeInstanceOf(ws.WebSessionEndedError);
  });

  test("the user id may come from `sub`", async () => {
    state.row = { webSessionVersion: 2 };
    await expect(ws.requireCurrentWebSession({ sub: ID, wv: 1 })).rejects.toBeInstanceOf(ws.WebSessionEndedError);
  });

  test("a failed lookup keeps the session (routes read the account again anyway)", async () => {
    state.fail = true;
    expect(await ws.webSessionIsCurrent(ID, { wv: 5 })).toBe(true);
  });

  test("a token with a non-integer version counts as 0", async () => {
    state.row = { webSessionVersion: 0 };
    expect(await ws.webSessionIsCurrent(ID, { wv: "1" })).toBe(true);
    expect(await ws.webSessionIsCurrent(ID, { wv: 0.5 })).toBe(true);
  });
});

describe("the session's rights follow the database", () => {
  test("a removed admin's session loses the flag; a new admin's gains it", async () => {
    state.row = { webSessionVersion: 0, accountType: CLINICIAN, doctorSpecialty: ["Spine"], admin: null };
    expect(await ws.currentWebSessionRights({ id: ID, wv: 0 })).toEqual({
      isAdmin: false,
      accountType: CLINICIAN,
      doctorSpecialty: ["Spine"],
    });
    state.row = { webSessionVersion: 0, accountType: "Triage", doctorSpecialty: null, admin: { id: "a1" } };
    expect(await ws.currentWebSessionRights({ id: ID, wv: 0 })).toEqual({
      isAdmin: true,
      accountType: "Triage",
      doctorSpecialty: [],
    });
  });

  test("an ended session still ends; a failed read gives no rights to copy", async () => {
    state.row = { webSessionVersion: 3, admin: { id: "a1" } };
    await expect(ws.currentWebSessionRights({ id: ID, wv: 2 })).rejects.toBeInstanceOf(ws.WebSessionEndedError);
    state.fail = true;
    expect(await ws.currentWebSessionRights({ id: ID, wv: 2 })).toBeUndefined();
  });

  test("the NextAuth jwt callback copies them on every session read", async () => {
    // `?real`: other test files replace @/lib/auth for the whole run.
    const { authOptions } = (await import("./auth.ts?real")) as typeof import("./auth");
    const jwtCallback = authOptions.callbacks!.jwt! as (args: Record<string, unknown>) => Promise<Record<string, unknown>>;
    const cookie = { id: ID, wv: 0, isAdmin: true, accountType: CLINICIAN, doctorSpecialty: ["Spine"] };

    state.row = { webSessionVersion: 0, accountType: CLINICIAN, doctorSpecialty: ["Spine"], admin: null };
    const demoted = await jwtCallback({ token: { ...cookie } });
    expect(demoted.isAdmin).toBe(false);

    state.row = { webSessionVersion: 0, accountType: "Triage", doctorSpecialty: [], admin: { id: "a1" } };
    const promoted = await jwtCallback({ token: { ...cookie, isAdmin: false } });
    expect(promoted.isAdmin).toBe(true);
    expect(promoted.accountType).toBe("Triage");

    // A client's update() cannot set its own account type or specialties.
    const updated = await jwtCallback({
      token: { ...cookie },
      trigger: "update",
      session: { user: { accountType: CLINICIAN, doctorSpecialty: ["Hand"] } },
    });
    expect(updated.accountType).toBe("Triage");
    expect(updated.doctorSpecialty).toEqual([]);

    // Without the database the cookie's values stay (UI only; lib/dal.ts
    // refuses to answer without its own read).
    state.fail = true;
    const offline = await jwtCallback({ token: { ...cookie } });
    expect(offline.isAdmin).toBe(true);
  });
});
