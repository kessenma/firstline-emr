// Which specialties have a clinician (the patient list's specialty picker asks): the answer
// names staff, so the route answers a signed-in staff member only. No database: "@/db" is a
// recorder, "@/lib/dal" a stand-in with a session set per test; both hand back to the real
// modules once this file is done.

import { afterAll, afterEach, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { CLINICIAN } from "@firstline/shared/user";

let session: unknown = null;
const dal = dalStandIn(() => session);
mock.module("@/lib/dal", () => dal.module);

const fake = routeDb({
  answer: (table) =>
    table === "users"
      ? [{ id: "u2", email: "made-up@example.test", firstName: "Made-up", lastName: "Clinician", doctorSpecialty: ["Spine"] }]
      : [],
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);

afterEach(() => {
  session = null;
  fake.reset();
});

afterAll(() => {
  fake.handOver();
  dal.handOver();
});

const staff = { isAuth: true, userId: "u1", accountType: CLINICIAN, isAdmin: false };
const url = "http://localhost/api/doctors/available-specialties";
const ask = () =>
  new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ specialty: "Spine" }),
  });

describe("/api/doctors/available-specialties", () => {
  test("refuses a request without a staff session and reads nothing", async () => {
    const { GET, POST } = await import("@/app/api/doctors/available-specialties/route");
    expect((await GET(new Request(url))).status).toBe(401);
    expect((await POST(ask())).status).toBe(401);
    expect(fake.reads).toEqual([]);
  });

  test("answers a signed-in staff member", async () => {
    session = staff;
    const { GET, POST } = await import("@/app/api/doctors/available-specialties/route");
    const list = await GET(new Request(url));
    expect(list.status).toBe(200);
    expect(await list.json()).toEqual({ availableSpecialties: ["Spine"], doctorCount: 1 });
    const one = await POST(ask());
    expect(one.status).toBe(200);
    expect((await one.json()).doctors).toEqual([{ id: "u2", name: "Made-up Clinician" }]);
  });
});
