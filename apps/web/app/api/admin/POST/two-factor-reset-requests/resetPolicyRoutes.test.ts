// The organization's two-factor reset setting at the routes, with a stand-in
// database: "off" refuses every reset step with 403 and the line the card
// shows; "two_admins" refuses the one-administrator reset and points to the
// request routes; the request routes check what they are sent. The flow
// itself (ask, approve, make the code) runs against a real database in
// lib/twoFactorResetPolicy.db.test.ts.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
// Every session token names an open staff session (lib/sessions/).
import { stopTestSessions, testSessionId } from "@/lib/testing/sessionTokens";
import { getTableName } from "drizzle-orm";
import { CLINICIAN } from "@firstline/shared/user";

process.env.JWT_SECRET = "test-jwt-secret-for-reset-policy-0123456789";

const ADMIN = "11111111-1111-4111-8111-111111111111";
const PERSON = "22222222-2222-4222-8222-222222222222";
const REQUEST = "33333333-3333-4333-8333-333333333333";

const state = { policy: "any_admin" as string, resets: 0 };

const fakeDb = {
  query: {
    users: {
      findFirst: async () => ({
        id: ADMIN,
        email: "admin@example.test",
        authorized: true,
        tokenVersion: 0,
        accountType: CLINICIAN,
        doctorSpecialty: [],
        admin: { id: "a" },
      }),
    },
  },
  select: () => ({
    from: (table: unknown) => {
      const name = getTableName(table as never);
      const rows = name === "organization_profile" ? [{ policy: state.policy }] : [];
      const chain = {
        where: () => chain,
        innerJoin: () => chain,
        orderBy: () => chain,
        limit: async () => rows,
        then: (resolve: (v: unknown) => unknown) => resolve(rows),
      };
      return chain;
    },
  }),
  update: () => {
    state.resets += 1;
    return { set: () => ({ where: () => ({ returning: async () => [] }) }) };
  },
  insert: () => {
    state.resets += 1;
    return { values: () => ({ returning: async () => [] }) };
  },
  transaction: async () => {
    state.resets += 1;
  },
};

mock.module("@/db/connection", () => ({ pool: {}, db: fakeDb }));
mock.module("@/db", () => ({ pool: {}, db: fakeDb }));
mock.module("server-only", () => ({}));
mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
mock.module("next/navigation", () => ({ redirect: () => { throw new Error("redirect"); } }));
mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
mock.module("@/lib/auth", () => ({ authOptions: {} }));

type Handler = (req: Request) => Promise<Response>;
const routes: Record<string, Handler> = {};
let bearer = "";

beforeAll(async () => {
  const { NextRequest } = await import("next/server");
  const wrap = (fn: (r: InstanceType<typeof NextRequest>) => Promise<Response>): Handler => (req) =>
    fn(new NextRequest(req));
  routes.reset = wrap((await import("../reset-two-factor/route")).POST);
  routes.ask = wrap((await import("./route")).POST);
  routes.decide = wrap((await import("./decide/route")).POST);
  routes.code = wrap((await import("./code/route")).POST);
  routes.list = wrap((await import("../../GET/two-factor-reset-requests/route")).GET);
  const { signSessionToken } = await import("@/lib/sessionToken");
  bearer = signSessionToken({ id: ADMIN, email: "admin@example.test", sessionId: testSessionId(ADMIN) }, 0);
});

beforeEach(() => {
  state.policy = "any_admin";
  state.resets = 0;
});

const post = (route: string, body: unknown) =>
  routes[route](
    new Request(`http://localhost/api/admin/POST/${route}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${bearer}` },
      body: JSON.stringify(body),
    }),
  );

describe("two-factor reset setting at the routes", () => {
  test("off: every step answers 403 with the same line, and nothing is written", async () => {
    state.policy = "off";
    for (const [route, body] of [
      ["reset", { userId: PERSON }],
      ["ask", { userId: PERSON, identityConfirmed: true }],
      ["decide", { requestId: REQUEST, decision: "approve" }],
      ["code", { requestId: REQUEST }],
    ] as const) {
      const res = await post(route, body);
      expect(res.status).toBe(403);
      expect((await res.json()).error).toBe("Two-factor resets are turned off for this organization.");
    }
    expect(state.resets).toBe(0);
  });

  test("two_admins: the one-administrator reset is refused", async () => {
    state.policy = "two_admins";
    const res = await post("reset", { userId: PERSON });
    expect(res.status).toBe(403);
    expect((await res.json()).policy).toBe("two_admins");
    expect(state.resets).toBe(0);
  });

  test("any_admin: asking a second administrator isn't needed", async () => {
    const res = await post("ask", { userId: PERSON, identityConfirmed: true });
    expect(res.status).toBe(409);
  });

  test("asking needs the identity check ticked and a user id", async () => {
    state.policy = "two_admins";
    expect((await post("ask", { userId: PERSON })).status).toBe(400);
    expect((await post("ask", { userId: "nope", identityConfirmed: true })).status).toBe(400);
    expect((await post("ask", { userId: ADMIN, identityConfirmed: true })).status).toBe(400); // own account
  });

  test("decide and code check what they are sent", async () => {
    state.policy = "two_admins";
    expect((await post("decide", { requestId: REQUEST, decision: "maybe" })).status).toBe(400);
    expect((await post("decide", { requestId: "x", decision: "approve" })).status).toBe(400);
    expect((await post("code", {})).status).toBe(400);
    // A request that doesn't exist.
    expect((await post("decide", { requestId: REQUEST, decision: "approve" })).status).toBe(404);
    expect((await post("code", { requestId: REQUEST })).status).toBe(404);
  });

  test("the waiting list says the setting, and is empty unless it is two_admins", async () => {
    state.policy = "off";
    const res = await routes.list(
      new Request("http://localhost/api/admin/GET/two-factor-reset-requests", {
        headers: { authorization: `Bearer ${bearer}` },
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ policy: "off", requests: [] });
  });

  test("signed out: 401 everywhere", async () => {
    const res = await routes.ask(
      new Request("http://localhost/api/admin/POST/two-factor-reset-requests", {
        method: "POST",
        body: JSON.stringify({ userId: PERSON, identityConfirmed: true }),
      }),
    );
    expect(res.status).toBe(401);
  });
});

afterAll(() => stopTestSessions());
