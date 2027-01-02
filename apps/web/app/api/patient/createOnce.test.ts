// A patient create whose id the server already has (the phone sends a create again when the
// answer was lost). No database: "@/db" is a recorder, "@/lib/dal" a fixed session.
//
// - the caller created that patient: 201 with the stored patient as it is now (edited since),
//   and no write of any kind;
// - the id was free when the request was checked and taken when it was inserted (two identical
//   creates at once): answered like a repeat, with nothing written after the insert that lost.
//
// Everyone else gets the answers of lib/patient/createExisting.ts (its own tests).
// The same on a real Postgres, with timestamps, list rows and notices: createOnce.db.test.ts.

import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { join } from "node:path";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { CLINICIAN } from "@firstline/shared/user";

const KNOWN = "11111111-1111-4111-8111-111111111111";
const creator = { isAuth: true, userId: "aaaaaaaa-0000-4000-8000-000000000001", email: "creator@example.test", accountType: CLINICIAN, isAdmin: false, doctorSpecialty: ["Cardiology"] };
const other = { isAuth: true, userId: "aaaaaaaa-0000-4000-8000-000000000002", email: "other@example.test", accountType: CLINICIAN, isAdmin: false, doctorSpecialty: ["Cardiology"] };
const admin = { isAuth: true, userId: "aaaaaaaa-0000-4000-8000-000000000003", email: "admin@example.test", accountType: "Triage", isAdmin: true, doctorSpecialty: [] };

/** The patient as stored now: edited since the phone made it. */
const stored = {
  id: KNOWN,
  firstName: "Edited",
  lastName: "Since",
  status: "Pre-Op / Cleared",
  priority: "Urgent",
  dob: "1990-02-03T00:00:00.000Z",
  createdById: creator.userId,
  demoSpace: null,
  specialties: ["Cardiology"],
  careTeam: [{ userId: creator.userId, email: creator.email, role: "consulting" }],
};

let current: unknown = null;
/** How many reads of the patient answer "no such row" first (the id is taken in between). */
let freeFor = 0;
const fake = routeDb({
  answer(table, params) {
    if (table === "patients" && params.includes(KNOWN)) {
      if (freeFor > 0) {
        freeFor -= 1;
        return [];
      }
      return [stored];
    }
    if (table === "patient_care_team" && params.includes(KNOWN)) return [{ userId: creator.userId }];
    return [];
  },
  // The insert of an id that is taken changes nothing and hands back no row.
  answerWrite: (w) => (w.op === "insert" && w.table === "patients" ? [] : []),
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => current);
mock.module("@/lib/dal", () => dal.module);

const realConsole = { log: console.log, warn: console.warn, error: console.error };
beforeAll(() => {
  console.log = () => {};
  console.warn = () => {};
  console.error = () => {};
});
afterAll(() => {
  Object.assign(console, realConsole);
  fake.handOver();
  dal.handOver();
});
beforeEach(() => {
  fake.reset();
  freeFor = 0;
});

async function create(session: unknown, body: unknown) {
  current = session;
  // This file's own copy of the route: another file may have loaded it with its own session.
  const mod = await import(`${join(import.meta.dir, "route.ts")}?createOnce`);
  const { NextRequest } = await import("next/server");
  const res: Response = await mod.POST(
    new NextRequest("http://localhost:3456/api/patient", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  // The notice to triage is sent without waiting: give a stray one time to be recorded.
  await new Promise((resolve) => setTimeout(resolve, 30));
  return { status: res.status, body: (await res.json().catch(() => null)) as Record<string, any> };
}

const sent = { id: KNOWN, firstName: "Made-up", lastName: "Once", status: "Pre-Op / Not Cleared", priority: "Not Selected", listItems: [{ kind: "allergy", text: "made-up allergy" }] };

describe("POST /api/patient with an id the server already has", () => {
  test("the caller created it: 201 with the patient as stored, nothing written", async () => {
    const res = await create(creator, sent);
    expect(res.status).toBe(201);
    expect(res.body.message).toBe("Patient created successfully!");
    expect(`${res.body.patient.id} ${res.body.patient.firstName} ${res.body.patient.status} ${res.body.patient.priority}`).toBe(
      `${KNOWN} Edited Pre-Op / Cleared Urgent`,
    );
    expect(fake.writes).toEqual([]);
  });

  test("someone else created it: told the patient exists, nothing written, nothing of the patient in the answer", async () => {
    for (const who of [other, admin]) {
      const res = await create(who, sent);
      expect(`${res.status} ${JSON.stringify(res.body)}`).toBe(
        `409 ${JSON.stringify({ error: "A patient with this id already exists. Send changes to the patient's own address.", code: "patient_exists" })}`,
      );
      expect(fake.writes).toEqual([]);
    }
  });

  test("a patient nobody is recorded as creator of is someone else's", async () => {
    const before = stored.createdById;
    (stored as { createdById: string | null }).createdById = null;
    try {
      const res = await create(creator, sent);
      expect(`${res.status} ${res.body.code}`).toBe("409 patient_exists");
      expect(fake.writes).toEqual([]);
    } finally {
      stored.createdById = before;
    }
  });

  test("taken between the check and the insert: answered like a repeat, nothing written after the insert", async () => {
    freeFor = 1;
    const res = await create(creator, sent);
    expect(`${res.status} ${res.body.patient?.firstName}`).toBe("201 Edited");
    expect(fake.writes.map((w) => `${w.op} ${w.table}`)).toEqual(["insert patients"]);

    fake.reset();
    freeFor = 1;
    const refused = await create(other, sent);
    expect(`${refused.status} ${refused.body.code}`).toBe("409 patient_exists");
    expect(fake.writes.map((w) => `${w.op} ${w.table}`)).toEqual(["insert patients"]);
  });

  test("no session: 401 before anything is read", async () => {
    const res = await create(null, sent);
    expect(`${res.status} ${JSON.stringify(res.body)}`).toBe(`401 ${JSON.stringify({ error: "Unauthorized" })}`);
    expect(fake.reads).toEqual([]);
    expect(fake.writes).toEqual([]);
  });
});
