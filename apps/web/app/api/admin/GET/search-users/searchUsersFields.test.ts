// GET /api/admin/GET/search-users answers the fields the Existing Users table shows for a search
// result (approval date, specialties, countries), like GET existing-users does for the list.
// The admin management search reads id and email from the same answer.
//
// No database: a stand-in records the columns the route selects and answers one row.

import { afterAll, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { sharedDbStandIn } from "@/lib/testing/routeDb";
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

let selected: string[] = [];
const fakeDb = {
  select(fields: Record<string, unknown>) {
    selected = Object.keys(fields ?? {});
    const row = Object.fromEntries(selected.map((k) => [k, `value of ${k}`]));
    const b: Record<string, unknown> = {};
    for (const m of ["from", "where", "limit", "orderBy"]) b[m] = () => b;
    b.then = (resolve: (v: unknown) => unknown) => Promise.resolve([row]).then(resolve);
    return b;
  },
};
const standIn = sharedDbStandIn(fakeDb);
mock.module("@/db", () => ({ ...schemaModule, ...standIn.connStandIn }));
mock.module("@/db/connection", () => standIn.connStandIn);
const dal = dalStandIn(() => ADMIN);
mock.module("@/lib/dal", () => dal.module);

afterAll(() => {
  standIn.handOver();
  dal.handOver();
});

describe("search users", () => {
  test("a result carries what the Existing Users table shows", async () => {
    const { NextRequest } = await import("next/server");
    const { GET } = await import("@/app/api/admin/GET/search-users/route");
    const res = await GET(new NextRequest("http://localhost:3456/api/admin/GET/search-users?email=nora"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { users: Record<string, unknown>[] };
    for (const key of ["id", "email", "firstName", "lastName", "accountType", "approvalDate", "doctorSpecialty", "countries"]) {
      expect(selected).toContain(key);
      expect(body.users[0]).toHaveProperty(key);
    }
  });
});
