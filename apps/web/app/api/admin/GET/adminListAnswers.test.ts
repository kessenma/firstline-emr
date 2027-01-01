// The keys two admin lists really send, checked against what their screens read
// (the shared types MissionRequestRow and ExistingAdminRow in @firstline/shared/admin).
//
//   GET /api/admin/GET/mission-requests  → { requests: MissionRequestRow[] }
//   GET /api/admin/GET/existing-admins   → { admins: ExistingAdminRow[] }
//
// The stand-in database answers each select with one row holding exactly the keys the
// route asked for, so the answer's keys are the route's own select list.
import { afterAll, describe, expect, mock, test } from "bun:test";
import * as schemaModule from "@/db/schema";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { sharedDbStandIn } from "@/lib/testing/routeDb";
import { missionRequestUserName } from "@firstline/shared/admin";

const ADMIN = {
  isAuth: true,
  userId: "aaaaaaaa-0000-4000-8000-0000000000a1",
  email: "admin@example.test",
  firstName: "Ada",
  lastName: "Admin",
  accountType: "Triage",
  isAdmin: true,
  doctorSpecialty: [],
};

function selectBuilder(fields: Record<string, unknown> | undefined) {
  const row = Object.fromEntries(Object.keys(fields ?? {}).map((k) => [k, `v:${k}`]));
  const b: Record<string, unknown> = {};
  for (const m of ["from", "where", "innerJoin", "leftJoin", "orderBy", "limit", "offset"]) {
    b[m] = () => b;
  }
  b.then = (resolve: (v: unknown) => unknown) => Promise.resolve([row]).then(resolve);
  return b;
}
const fakeDb = {
  select: (fields?: Record<string, unknown>) => selectBuilder(fields),
  execute: async () => ({ rows: [] }),
};
const standIn = sharedDbStandIn(fakeDb);
mock.module("@/db", () => ({ ...schemaModule, ...standIn.connStandIn }));
mock.module("@/db/connection", () => standIn.connStandIn);
const dal = dalStandIn(() => ADMIN);
mock.module("@/lib/dal", () => dal.module);

const realLog = console.log;
console.log = () => {};
afterAll(() => {
  console.log = realLog;
  standIn.handOver();
  dal.handOver();
});

async function get(path: string) {
  const { NextRequest } = await import("next/server");
  const mod = await import(`@/app${path}/route`);
  const res: Response = await mod.GET(new NextRequest(`http://localhost:3456${path}`));
  return { status: res.status, body: (await res.json()) as Record<string, unknown[]> };
}

describe("mission-requests answer", () => {
  test("rows carry userFirstName and userLastName (no userName), as MissionRequestRow says", async () => {
    const { status, body } = await get("/api/admin/GET/mission-requests");
    expect(status).toBe(200);
    const keys = Object.keys(body.requests[0] as object).sort();
    expect(keys).toEqual(
      [
        "id", "userId", "missionId", "status", "reviewedBy", "reviewedAt", "reviewNotes",
        "createdAt", "userFirstName", "userLastName", "userEmail", "userAccountType",
        "missionName", "missionCountry",
      ].sort(),
    );
    expect(missionRequestUserName(body.requests[0] as never)).toBe("v:userFirstName v:userLastName");
  });
});

describe("existing-admins answer", () => {
  test("rows carry adminStartDate (no createdAt), as ExistingAdminRow says", async () => {
    const { status, body } = await get("/api/admin/GET/existing-admins");
    expect(status).toBe(200);
    const keys = Object.keys(body.admins[0] as object).sort();
    expect(keys).toEqual(["id", "userId", "firstName", "lastName", "email", "adminStartDate"].sort());
  });
});
