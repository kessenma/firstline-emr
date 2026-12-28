// GET /api/messages/unread-count/[userId] with a stand-in database: the caller's own unread
// message count only (another id is 403, as in the notification routes).
//
// No database: "@/db" is a recorder that answers the count row.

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

let current: unknown = DOCTOR;

const fake = routeDb({ answer: (table) => (table === "user_messages" ? [{ unreadCount: 3 }] : []) });
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => current);
mock.module("@/lib/dal", () => dal.module);

afterAll(() => {
  fake.handOver();
  dal.handOver();
});

beforeEach(() => {
  current = DOCTOR;
  fake.reset();
});

async function call(id: string) {
  const { NextRequest } = await import("next/server");
  const mod = await import("@/app/api/messages/unread-count/[userId]/route");
  const res: Response = await mod.GET(new NextRequest(`http://localhost:3456/api/messages/unread-count/${id}`));
  return { status: res.status, body: (await res.json()) as any };
}

describe("GET /api/messages/unread-count/[userId]", () => {
  test("no session: 401", async () => {
    current = null;
    expect((await call(DOCTOR.userId)).status).toBe(401);
  });

  test("the caller's own id: their count", async () => {
    const r = await call(DOCTOR.userId);
    expect(r).toEqual({ status: 200, body: { unreadCount: 3 } });
    expect(fake.reads.flatMap((x) => x.params)).toEqual([DOCTOR.userId]);
  });

  test("another account's id: 403, nothing read", async () => {
    const r = await call(OTHER);
    expect(r.status).toBe(403);
    expect(fake.reads).toEqual([]);
  });

  test("an admin gets 403 for another account too", async () => {
    current = { ...DOCTOR, isAdmin: true };
    expect((await call(OTHER)).status).toBe(403);
    expect(fake.reads).toEqual([]);
  });
});
