// The one admin check for API routes (plan D6): 401 with no session or an ended one, 403 for
// a signed-in person who isn't an admin. The web opens its "session ended" dialog on the 401
// and the phone asks the server about its session; a 403 leaves the sign-in alone.
// No database: "@/lib/dal" is a stand-in with a session set per test, and the routes below
// get a recording database that answers every read with no rows.

import { afterAll, afterEach, describe, expect, mock, test } from "bun:test";
import { join } from "node:path";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { CLINICIAN } from "@firstline/shared/user";

let session: unknown = null;
const dal = dalStandIn(() => session);
mock.module("@/lib/dal", () => dal.module);
const fake = routeDb({ answer: () => [] });
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);

const realConsole = { log: console.log, error: console.error };
console.log = () => {};
console.error = () => {};

afterEach(() => {
  session = null;
  fake.reset();
});

afterAll(() => {
  Object.assign(console, realConsole);
  fake.handOver();
  dal.handOver();
});

const staff = { isAuth: true, userId: "aaaaaaaa-0000-4000-8000-000000000001", accountType: CLINICIAN, isAdmin: false };
const admin = { ...staff, isAdmin: true };

// This file's own copy of each module: another test file may have loaded it under its stand-ins.
const own = (path: string) => import(`${join(import.meta.dir, path)}?adminRule`);

describe("requireAdmin(request)", () => {
  const ask = async () => {
    const { requireAdmin } = await own("http.ts");
    return requireAdmin(new Request("http://localhost/api/admin/GET/x"));
  };

  test("no session or an ended one: 401 with a sentence in error and message", async () => {
    const res = (await ask()) as Response;
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe("Your session has ended. Sign in again.");
    expect(body.message).toBe(body.error);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  test("signed in, not an admin: 403", async () => {
    session = staff;
    const res = (await ask()) as Response;
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe("Only an admin can do this.");
    expect(body.message).toBe(body.error);
  });

  test("an admin: the session itself", async () => {
    session = admin;
    expect(await ask()).toEqual(admin);
  });
});

// A few routes the two clients call, end to end through the route file: one that was on the
// helper already, one moved to it, a phone list route, a POST and a sync admin route.
const ROUTES: { path: string; method: "GET" | "POST" }[] = [
  { path: "../../app/api/admin/GET/beta-features/route.ts", method: "GET" },
  { path: "../../app/api/admin/GET/existing-admins/route.ts", method: "GET" },
  { path: "../../app/api/admin/GET/backups/route.ts", method: "GET" },
  { path: "../../app/api/admin/POST/approve-users/route.ts", method: "POST" },
  { path: "../../app/api/powersync/sync-stats/route.ts", method: "GET" },
];

describe.each(ROUTES)("$method $path", ({ path, method }) => {
  const call = async () => {
    const { NextRequest } = await import("next/server");
    const mod = await own(path);
    const req = new NextRequest("http://localhost:3456/api/x", {
      method,
      ...(method === "POST" ? { body: "{}", headers: { "content-type": "application/json" } } : {}),
    });
    return (await mod[method](req, { params: Promise.resolve({}) })) as Response;
  };

  test("signed out: 401, and nothing read or written", async () => {
    const res = await call();
    expect(res.status).toBe(401);
    expect(fake.writes).toEqual([]);
    expect(fake.reads).toEqual([]);
  });

  test("signed in, not an admin: 403, and nothing read or written", async () => {
    session = staff;
    const res = await call();
    expect(res.status).toBe(403);
    expect(fake.writes).toEqual([]);
    expect(fake.reads).toEqual([]);
  });
});
