// Web sessions end when the account's web session version moves on (password
// change or reset), with a stand-in database.
import { beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";

const ID = "dddddddd-4444-4444-8444-444444444444";
const state: { row: { webSessionVersion: number } | undefined; fail: boolean } = {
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
mock.module("@/db/connection", () => ({ db: fakeDb }));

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
