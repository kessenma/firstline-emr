// GET /api/powersync/sync-stats is for admins: the admin PowerSync section is its only caller
// (components/adminDashboard/sections/powersync/SyncStatsViewer.tsx).
//
// No database: the request never gets that far unless the caller is an admin, and the stand-in
// pool has no connect(), so an admin's request ends in the route's own 500.

import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";

const ADMIN = {
  isAuth: true,
  userId: "aaaaaaaa-0000-4000-8000-0000000000a1",
  email: "admin@example.test",
  accountType: CLINICIAN,
  isAdmin: true,
  doctorSpecialty: [],
};

let current: unknown = ADMIN;
const fake = routeDb({ answer: () => [] });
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
  current = ADMIN;
  console.error = () => {};
});

async function stats() {
  const { GET } = await import("@/app/api/powersync/sync-stats/route");
  const res = await GET(new Request("http://localhost:3456/api/powersync/sync-stats"));
  return res.status;
}

describe("sync stats", () => {
  test("no session: 401", async () => {
    current = null;
    expect(await stats()).toBe(401);
  });

  test("a doctor who is not an admin: 403", async () => {
    current = { ...ADMIN, isAdmin: false };
    expect(await stats()).toBe(403);
  });

  test("triage who is not an admin: 403", async () => {
    current = { ...ADMIN, accountType: TRIAGE, isAdmin: false };
    expect(await stats()).toBe(403);
  });

  test("an admin gets past the check", async () => {
    expect([401, 403]).not.toContain(await stats());
  });
});
