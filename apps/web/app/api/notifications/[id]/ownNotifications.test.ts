// GET and PATCH /api/notifications/[id] with a stand-in database: GET lists the caller's own
// notifications only (the path id must be theirs, as in /api/user-notifications/[userId]);
// PATCH marks one of the caller's own notifications read.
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
const OTHER = "aaaaaaaa-0000-4000-8000-0000000000e2";
const NOTICE = "aaaaaaaa-0000-4000-8000-0000000000f3";

let current: unknown = DOCTOR;

const fake = routeDb({ answer: () => [], answerWrite: (w) => (w.op === "update" ? [{ id: NOTICE }] : []) });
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

async function call(method: "GET" | "PATCH", id: string) {
  const { NextRequest } = await import("next/server");
  const mod = await import("@/app/api/notifications/[id]/route");
  const req = new NextRequest(`http://localhost:3456/api/notifications/${id}`, { method });
  const res: Response = await mod[method](req, { params: Promise.resolve({ id }) });
  return { status: res.status, body: (await res.json()) as any };
}

describe("GET /api/notifications/[id]", () => {
  test("no session: 401", async () => {
    current = null;
    expect((await call("GET", DOCTOR.userId)).status).toBe(401);
  });

  test("the caller's own id: their notifications", async () => {
    const r = await call("GET", DOCTOR.userId);
    expect(r.status).toBe(200);
    expect(fake.reads.length).toBeGreaterThan(0);
    expect(fake.reads.flatMap((x) => x.params)).toContain(DOCTOR.userId);
  });

  test("another account's id: 403, nothing read", async () => {
    const r = await call("GET", OTHER);
    expect(r.status).toBe(403);
    expect(fake.reads).toEqual([]);
  });

  test("an admin gets 403 for another account too (the admin route lists others)", async () => {
    current = { ...DOCTOR, isAdmin: true };
    expect((await call("GET", OTHER)).status).toBe(403);
    expect(fake.reads).toEqual([]);
  });
});

describe("PATCH /api/notifications/[id]", () => {
  test("marks read only the caller's own row of that notification", async () => {
    await call("PATCH", NOTICE);
    const update = fake.writes.find((w) => w.op === "update");
    expect(update?.params).toContain(NOTICE);
    expect(update?.params).toContain(DOCTOR.userId);
  });
});
