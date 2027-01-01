// GET /api/admin/GET/new-users: New Signups lists the accounts still waiting (authorized is
// null). A denied account (authorized = false) belongs to Denied users; it showed in both, and
// approving it from New Signups undid the denial. The statistics count the same way.
//
// No database: "@/db" is a recorder (lib/testing/routeDb.ts) that answers the users reads as
// the database would for the filter the route asks for. The filter is told apart by the bound
// values: `authorized = false` binds `false`; `authorized is null` binds nothing.

import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { join } from "node:path";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";

const ADMIN = {
  isAuth: true,
  userId: "aaaaaaaa-0000-4000-8000-0000000000a1",
  email: "admin@example.test",
  accountType: "Triage",
  isAdmin: true,
};

const PEOPLE = [
  { id: "aaaaaaaa-0000-4000-8000-0000000000b1", firstName: "Waiting", authorized: null },
  { id: "aaaaaaaa-0000-4000-8000-0000000000b2", firstName: "Denied", authorized: false },
];

const fake = routeDb({
  answer(table, params) {
    if (table !== "users") return [];
    const withDenied = params.includes(false);
    const rows = PEOPLE.filter((p) => p.authorized === null || (withDenied && p.authorized === false));
    // The count read and the list read share the filter: each row carries the count too.
    return rows.map((r) => ({ ...r, value: rows.length }));
  },
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => ADMIN);
mock.module("@/lib/dal", () => dal.module);

const realConsole = { log: console.log, error: console.error };
beforeEach(() => {
  fake.reset();
  console.log = () => {};
  console.error = () => {};
});
afterAll(() => {
  Object.assign(console, realConsole);
  fake.handOver();
  dal.handOver();
});

describe("GET /api/admin/GET/new-users", () => {
  test("lists and counts only the accounts still waiting", async () => {
    const { NextRequest } = await import("next/server");
    const mod = await import(`${join(import.meta.dir, "route.ts")}?newSignups`);
    const res: Response = await mod.GET(new NextRequest("http://localhost:3456/api/admin/GET/new-users?page=1&limit=20"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { users: { firstName: string }[]; totalPages: number };
    expect(body.users.map((u) => u.firstName)).toEqual(["Waiting"]);
    expect(body.totalPages).toBe(1);
    // The read asked for waiting accounts only (nothing bound for `authorized = false`).
    expect(fake.reads.filter((r) => r.table === "users").every((r) => !r.params.includes(false))).toBe(true);
  });
});
