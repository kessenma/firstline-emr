// GET and POST /api/user-notifications with a stand-in database: the list is
// always the caller's own (a `userId` in the query is not read, as in
// /api/user-notifications/[userId]), and linking a notice to an account is an
// admin's job.
//
// No database: "@/db" is a recorder that answers every read with no rows.

import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { CLINICIAN } from "@firstline/shared/user";

const DOCTOR = {
  isAuth: true,
  userId: "aaaaaaaa-0000-4000-8000-0000000000d1",
  email: "doctor@example.test",
  accountType: CLINICIAN,
  isAdmin: false,
  doctorSpecialty: [],
};
const ADMIN = { ...DOCTOR, userId: "aaaaaaaa-0000-4000-8000-0000000000a1", email: "admin@example.test", isAdmin: true };
const OTHER = "aaaaaaaa-0000-4000-8000-0000000000e2";
const NOTICE = "aaaaaaaa-0000-4000-8000-0000000000f3";

let current: unknown = DOCTOR;

const fake = routeDb({
  answer: () => [],
  answerWrite: (w) => (w.op === "insert" ? [{ id: "link", ...(w.values as object) }] : []),
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => current);
mock.module("@/lib/dal", () => dal.module);

const realError = console.error;
afterAll(() => {
  console.error = realError;
  fake.handOver();
  dal.handOver();
});

beforeEach(() => {
  current = DOCTOR;
  fake.reset();
  console.error = () => {};
});

async function call(method: "GET" | "POST", query = "", body?: unknown) {
  const { NextRequest } = await import("next/server");
  const mod = await import("@/app/api/user-notifications/route");
  const req = new NextRequest(`http://localhost:3456/api/user-notifications${query}`, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { "content-type": "application/json" } }),
  });
  const res: Response = await mod[method](req);
  return { status: res.status, body: (await res.json()) as any };
}

/** Every account id the route's reads were filtered by. */
function accountsRead(): unknown[] {
  return fake.reads.flatMap((r) => r.params).filter((p) => p === DOCTOR.userId || p === ADMIN.userId || p === OTHER);
}

describe("GET /api/user-notifications", () => {
  test("no session: 401", async () => {
    current = null;
    expect((await call("GET")).status).toBe(401);
  });

  test("lists the caller's own notices", async () => {
    const r = await call("GET");
    expect(r.status).toBe(200);
    expect(fake.reads.length).toBeGreaterThan(0);
    expect(new Set(accountsRead())).toEqual(new Set([DOCTOR.userId]));
  });

  test("another account's id in the query is not read: still the caller's own", async () => {
    const r = await call("GET", `?userId=${OTHER}&read=false`);
    expect(r.status).toBe(200);
    expect(accountsRead()).not.toContain(OTHER);
    expect(new Set(accountsRead())).toEqual(new Set([DOCTOR.userId]));
  });

  test("an admin also gets their own here (others' are on the admin route)", async () => {
    current = ADMIN;
    const r = await call("GET", `?userId=${OTHER}`);
    expect(r.status).toBe(200);
    expect(new Set(accountsRead())).toEqual(new Set([ADMIN.userId]));
  });
});

describe("POST /api/user-notifications", () => {
  test("someone who isn't an admin: 403, nothing written", async () => {
    const r = await call("POST", "", { userId: OTHER, notificationId: NOTICE });
    expect(r.status).toBe(403);
    expect(fake.writes).toEqual([]);
    const self = await call("POST", "", { notificationId: NOTICE });
    expect(self.status).toBe(403);
    expect(fake.writes).toEqual([]);
  });

  test("an admin links a notice to an account", async () => {
    current = ADMIN;
    const r = await call("POST", "", { userId: OTHER, notificationId: NOTICE });
    expect(r.status).toBe(201);
    const insert = fake.writes.find((w) => w.op === "insert" && w.table === "user_notifications");
    expect(insert?.values).toMatchObject({ userId: OTHER, notificationId: NOTICE, read: false });
  });
});
