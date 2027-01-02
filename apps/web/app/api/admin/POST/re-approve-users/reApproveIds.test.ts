// POST /api/admin/POST/re-approve-users refuses a list with no real account id in it (empty,
// blank or not an id) with 400 and approves nobody; before, `[""]` answered 200 "re-approved"
// while nothing changed. A real id is approved.
//
// No database: "@/db" is a recorder answering one denied account.

import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { CLINICIAN } from "@firstline/shared/user";

const ADMIN = {
  isAuth: true,
  userId: "aaaaaaaa-0000-4000-8000-0000000000a1",
  email: "admin@example.test",
  accountType: CLINICIAN,
  isAdmin: true,
  doctorSpecialty: [],
};
const DENIED = "aaaaaaaa-0000-4000-8000-0000000000d1";

const fake = routeDb({
  answer: (table) => (table === "users" ? [{ id: DENIED, authorized: false, denialDate: new Date() }] : []),
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => ADMIN);
mock.module("@/lib/dal", () => dal.module);

afterAll(() => {
  fake.handOver();
  dal.handOver();
});
beforeEach(() => fake.reset());

async function reApprove(body: unknown) {
  const { NextRequest } = await import("next/server");
  const { POST } = await import("@/app/api/admin/POST/re-approve-users/route");
  const res = await POST(
    new NextRequest("http://localhost:3456/api/admin/POST/re-approve-users", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "content-type": "application/json" },
    }),
  );
  return res.status;
}

const userWrites = () => fake.writes.filter((w) => w.table === "users");

describe("re-approve users", () => {
  for (const [label, userIds] of [
    ["no list", undefined],
    ["an empty list", []],
    ["an empty id", [""]],
    ["a blank id", ["   "]],
    ["something that is not an id", ["undefined"]],
    ["a real id next to an empty one", [DENIED, ""]],
  ] as const) {
    test(`${label}: 400, nobody approved`, async () => {
      expect(await reApprove({ userIds })).toBe(400);
      expect(userWrites()).toEqual([]);
    });
  }

  test("a real id is approved", async () => {
    expect(await reApprove({ userIds: [DENIED] })).toBe(200);
    expect(userWrites().length).toBeGreaterThan(0);
    expect(userWrites()[0].params).toContain(DENIED);
  });
});
