// Risky edges of the admin routes (admin API fixes plan, P4):
//
// - forgot-password user search finds a person only by the whole email address, in any case,
//   so a part of one ("amira", "@demo.firstline.local") can't pick the wrong person;
// - a mission update names a date only when its day really changed (the phone's edit form
//   sends both dates on every save);
// - dates and ids that don't parse are a 400 that names the field, with nothing read or
//   written, not a database error and a 500.
//
// No database: "@/db" is a recorder that answers by table name and the filter's bound values
// (lib/testing/routeDb.ts), and "@/lib/dal" a stand-in with an admin session.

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
const MISSION_ID = "bbbbbbbb-0000-4000-8000-0000000000c1";

// Two people whose addresses share parts, so a partial match would find one of them.
const PEOPLE = [
  { id: "aaaaaaaa-0000-4000-8000-0000000000b1", email: "amira.haddad@clinic.example", firstName: "Amira", lastName: "Haddad" },
  { id: "aaaaaaaa-0000-4000-8000-0000000000b2", email: "amira@clinic.example", firstName: "Amira", lastName: "Said" },
];

/** The stored mission: dates kept as timestamps, as Postgres hands them back. */
function storedMission() {
  return {
    id: MISSION_ID,
    name: "Winter mission",
    country: "Jordan",
    city: "Amman",
    description: "Old words",
    status: "planned",
    startDate: new Date("2027-01-05T00:00:00.000Z"),
    endDate: new Date("2027-01-19T00:00:00.000Z"),
    hospitals: [],
    urls: [],
  };
}

const fake = routeDb({
  answer(table, params) {
    if (table === "users") {
      // Model the two ways of asking: an ILIKE pattern ("%x%") or an exact, case-free match.
      const asked = params.find((p) => typeof p === "string") as string | undefined;
      if (!asked) return [];
      const match = asked.startsWith("%") && asked.endsWith("%")
        ? (e: string) => e.toLowerCase().includes(asked.slice(1, -1).toLowerCase())
        : (e: string) => e.toLowerCase() === asked.toLowerCase();
      return PEOPLE.filter((p) => match(p.email)).slice(0, 1);
    }
    if (table === "missions") return [storedMission()];
    return [];
  },
  answerWrite(w) {
    if (w.table === "missions" && w.op === "update") return [{ ...storedMission(), ...(w.values as object) }];
    if (w.table === "missions" && w.op === "insert") return [{ ...storedMission(), ...(w.values as object) }];
    return [];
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

async function call(path: string, method: "GET" | "POST", body?: unknown, query = "") {
  const { NextRequest } = await import("next/server");
  // This file's own copy of the route: another test file may have loaded it under its stand-ins.
  const mod = await import(`${join(import.meta.dir, path, "route.ts")}?riskyEdges`);
  const req = new NextRequest(`http://localhost:3456/api/admin/${path}${query}`, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { "content-type": "application/json" } }),
  });
  const res: Response = await mod[method](req);
  return { status: res.status, body: (await res.json()) as any };
}

describe("GET /api/admin/GET/forgot-password/user-search", () => {
  const search = (email: string) =>
    call("GET/forgot-password/user-search", "GET", undefined, `?email=${encodeURIComponent(email)}`);

  test("a part of an address finds nobody", async () => {
    for (const part of ["amira", "@clinic.example", "haddad"]) {
      const res = await search(part);
      expect(`${part}: ${res.status}`).toBe(`${part}: 404`);
    }
  });

  test("the whole address, in another case and with spaces, finds that person and no other", async () => {
    const res = await search("  AMIRA@Clinic.Example ");
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(PEOPLE[1].id);
    expect(res.body.user.lastName).toBe("Said");
  });
});

describe("POST /api/admin/POST/update-mission", () => {
  const update = (body: Record<string, unknown>) => call("POST/update-mission", "POST", { missionId: MISSION_ID, ...body });

  test("the phone's save with unchanged dates names only what changed", async () => {
    // The phone sends the stored values back as it holds them.
    const res = await update({
      description: "New words",
      startDate: "2027-01-05T00:00:00.000Z",
      endDate: "2027-01-19",
    });
    expect(res.status).toBe(200);
    expect(res.body.changes).toEqual(["updated the description"]);
  });

  test("a moved, cleared or unchanged date is told apart", async () => {
    const res = await update({ startDate: "2027-01-06", endDate: "" });
    expect(res.body.changes).toEqual(["updated start date", "removed end date"]);
    const same = await update({ startDate: "2027-01-05", endDate: "2027-01-19T00:00:00.000Z" });
    expect(same.body.changes).toEqual([]);
  });

  test("a date or mission id that doesn't parse is a 400 naming the field, nothing read or written", async () => {
    for (const [body, field] of [
      [{ startDate: "next tuesday" }, "startDate"],
      [{ endDate: "2027-13-45" }, "endDate"],
      [{ missionId: "not-an-id" }, "missionId"],
    ] as const) {
      fake.reset();
      const res = await update(body);
      expect(`${field}: ${res.status} ${res.body.field}`).toBe(`${field}: 400 ${field}`);
      expect(fake.writes).toEqual([]);
      expect(fake.reads).toEqual([]);
    }
  });
});

describe("POST /api/admin/POST/create-mission", () => {
  test("a date that doesn't parse is a 400 naming the field, and nothing is made", async () => {
    const res = await call("POST/create-mission", "POST", { name: "Spring", country: "Jordan", startDate: "soon" });
    expect(res.status).toBe(400);
    expect(res.body.field).toBe("startDate");
    expect(fake.writes).toEqual([]);
  });
});

describe("POST /api/admin/POST/create-user", () => {
  test("a date of birth that doesn't parse is a 400 naming the field, and nobody is made", async () => {
    const res = await call("POST/create-user", "POST", {
      accountType: "Triage",
      email: "new.person@clinic.example",
      firstName: "New",
      lastName: "Person",
      gender: "Female",
      languages: ["Arabic"],
      dob: "31/31/1990",
    });
    expect(res.status).toBe(400);
    expect(res.body.field).toBe("dob");
    expect(fake.writes).toEqual([]);
    expect(fake.reads).toEqual([]);
  });
});

describe("notification lists filtered by id", () => {
  test("central notifications: a patient or user id that isn't an id is a 400, nothing read", async () => {
    for (const field of ["patientId", "userId"]) {
      fake.reset();
      const res = await call("GET/central-notifications", "GET", undefined, `?${field}=abc`);
      expect(`${field}: ${res.status} ${res.body.field}`).toBe(`${field}: 400 ${field}`);
      expect(fake.reads).toEqual([]);
    }
  });

  test("a person's notifications: a user id that isn't an id is a 400, nothing read", async () => {
    const res = await call("GET/user-notifications", "GET", undefined, "?userId=12");
    expect(res.status).toBe(400);
    expect(res.body.field).toBe("userId");
    expect(fake.reads).toEqual([]);
  });
});
