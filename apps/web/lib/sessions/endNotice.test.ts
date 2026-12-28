// The code the server leaves for the web sign-in page when it ends a browser's
// session (sessions plan, Phase 1): set from the NextAuth jwt callback and the
// sign-out event, only known codes, short-lived, readable by the page.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";

const ID = "f1f1f1f1-4444-4444-8444-444444444444";
const written: { name: string; value: string; options: Record<string, unknown> }[] = [];
let canSet = true;
mock.module("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
    getAll: () => [],
    set: (name: string, value: string, options: Record<string, unknown>) => {
      if (!canSet) throw new Error("Cookies can only be modified in a Server Action or Route Handler");
      written.push({ name, value, options });
    },
  }),
}));
mock.module("@/db/connection", () => ({
  db: { query: { users: { findFirst: async () => ({ webSessionVersion: 0, accountType: "Triage", admin: null }) } } },
  pool: {},
  getPool: () => ({}),
  testConnection: async () => true,
}));

let notice: typeof import("./endNotice");
let sessions: typeof import("@/lib/testing/sessionTokens");
let authOptions: typeof import("@/lib/auth").authOptions;
beforeAll(async () => {
  notice = await import("./endNotice");
  sessions = await import("@/lib/testing/sessionTokens");
  ({ authOptions } = (await import("@/lib/auth.ts?notice")) as typeof import("@/lib/auth"));
});
afterAll(() => sessions.stopTestSessions());
beforeEach(() => {
  written.length = 0;
  canSet = true;
});

describe("the sign-in page's session end cookie", () => {
  test("holds a code, for five minutes, readable by the page, for the whole site", async () => {
    await notice.leaveSessionEndNotice("ENDED_BY_ADMIN");
    expect(written).toEqual([
      {
        name: "firstline-session-ended",
        value: "ENDED_BY_ADMIN",
        options: { path: "/", maxAge: 300, sameSite: "lax", httpOnly: false, secure: false },
      },
    ]);
  });

  test("nothing but a known code is written, and no response to write to is no error", async () => {
    await notice.leaveSessionEndNotice("anything" as never);
    expect(written).toEqual([]);
    canSet = false;
    await notice.leaveSessionEndNotice("SIGNED_OUT");
    expect(written).toEqual([]);
  });

  test("the jwt callback leaves the ended session's code; an open session leaves none", async () => {
    const jwt = authOptions.callbacks!.jwt! as (args: Record<string, unknown>) => Promise<unknown>;
    const sid = sessions.testSessionId(ID, "web");
    await jwt({ token: { id: ID, wv: 0, sid } });
    expect(written).toEqual([]);
    const { endStaffSession } = await import("@/lib/sessions");
    await endStaffSession(sid, "ended_by_admin");
    await expect(jwt({ token: { id: ID, wv: 0, sid } })).rejects.toThrow();
    expect(written.map((w) => w.value)).toEqual(["ENDED_BY_ADMIN"]);
    written.length = 0;
    await expect(jwt({ token: { id: ID, wv: 0 } })).rejects.toThrow();
    expect(written.map((w) => w.value)).toEqual(["SESSION_EXPIRED"]);
  });

  test("the sign-out event leaves SIGNED_OUT", async () => {
    const event = authOptions.events!.signOut! as (m: unknown) => Promise<void>;
    await event({ token: { id: ID, sid: sessions.testSessionId(ID, "web") } });
    expect(written.map((w) => w.value)).toEqual(["SIGNED_OUT"]);
  });
});
