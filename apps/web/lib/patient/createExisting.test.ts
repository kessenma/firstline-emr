// A create with an id that exists follows the edit rules (lib/patient/createExisting.ts).
//
// The two create routes are called against a fake database as the patient's creator, a
// doctor on the care team, a nurse (Triage), an admin and a doctor outside the specialty and
// the team. For an id that is already a patient's, nobody's create writes anything: the
// creator's same create gets the create's answer again, a caller the edit route would refuse
// gets that refusal, everyone else is told the patient exists. A new id creates as before.
//
// No database: "@/db" is replaced by a recorder, "@/lib/dal" by a fixed session. The same
// cases on real rows: createExisting.db.test.ts.

import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb, type RecordedWrite } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";
import { holdsSameFields, PATIENT_EXISTS_MESSAGE } from "./createExisting";
import { PATIENT_NOT_FOUND } from "./chartAccessDb";

const EXISTING = "11111111-1111-4111-8111-111111111111";
const UNUSED = "22222222-2222-4222-8222-222222222222";

type Viewer = {
  isAuth: true;
  userId: string;
  email: string;
  accountType: string;
  isAdmin: boolean;
  doctorSpecialty: string[];
};

const person = (n: number, accountType: string, isAdmin = false): Viewer => ({
  isAuth: true,
  userId: `aaaaaaaa-0000-4000-8000-00000000000${n}`,
  email: `person${n}@example.test`,
  accountType,
  isAdmin,
  doctorSpecialty: ["Orthopedics"],
});

const users = {
  creator: person(1, CLINICIAN),
  teamDoctor: person(2, CLINICIAN),
  nurse: person(3, TRIAGE),
  admin: person(4, CLINICIAN, true),
  outsideDoctor: person(5, CLINICIAN),
};

let currentUser: Viewer | null = null;
/** Who is on the stored patient's care team. */
let team: string[] = [];
/** The owner of the draft whose id is the stored patient's (null: no such draft). */
let draftOwner: string | null = null;

function storedRow() {
  return {
    id: EXISTING,
    firstName: "Made-up",
    lastName: "Person",
    dob: new Date("1990-01-02T00:00:00.000Z"),
    phone: { countryCode: "+1", phoneNumber: "5550100" },
    language: "English",
    priority: "Not Selected",
    status: "Pre-Op / Not Cleared",
    hospital: null,
    specialties: ["Cardiology"],
    careTeam: [],
    allergies: "Made-up allergy",
    createdById: users.creator.userId,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  };
}

/** The create that made the stored patient, as a phone's upload sends it. */
const sameCreate = {
  id: EXISTING,
  firstName: "Made-up",
  lastName: "Person",
  dob: "1990-01-02",
  phone: JSON.stringify({ phoneNumber: "5550100", countryCode: "+1" }),
  language: "English",
  status: "Pre-Op / Not Cleared",
  priority: "Not Selected",
  createdById: users.creator.userId,
};

const fake = routeDb({
  answer(table, params) {
    const about = (id: string) => params.includes(id);
    if (table === "patients") return about(EXISTING) ? [storedRow()] : [];
    if (table === "patient_care_team") {
      return about(EXISTING) ? team.map((userId) => ({ userId, removedAt: null })) : [];
    }
    if (table === "patient_drafts") {
      const mine = draftOwner !== null && about(draftOwner);
      if (mine && about(EXISTING)) return [{ ...storedRow(), createdById: draftOwner, specialties: null }];
      if (mine && about(UNUSED)) {
        return [{ ...storedRow(), id: UNUSED, createdById: draftOwner, specialties: null, allergies: null }];
      }
    }
    return [];
  },
  answerWrite(write: RecordedWrite) {
    if (write.op === "insert" && write.table === "patients") {
      return [{ ...(write.values as Record<string, unknown>), specialties: null }];
    }
    return [];
  },
});

mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => currentUser);
mock.module("@/lib/dal", () => dal.module);

async function post(path: "/api/patient" | "/api/patient/drafts/publish", body: unknown) {
  const mod =
    path === "/api/patient"
      ? await import("@/app/api/patient/route")
      : await import("@/app/api/patient/drafts/publish/route");
  const { NextRequest } = await import("next/server");
  const res: Response = await mod.POST(
    new NextRequest(`http://localhost:3456${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, body: (await res.json()) as Record<string, any> };
}

const written = () => fake.writes.map((w) => `${w.op}:${w.table}`);

const realConsole = { log: console.log, warn: console.warn, error: console.error };

beforeAll(() => {
  console.log = () => {};
  console.warn = () => {};
  console.error = () => {};
});

beforeEach(() => {
  fake.reset();
  team = [users.creator.userId, users.teamDoctor.userId];
  draftOwner = null;
});

afterAll(async () => {
  // The create's notice to triage is not awaited by the route: let it finish on the fake.
  await new Promise((resolve) => setTimeout(resolve, 20));
  console.log = realConsole.log;
  console.warn = realConsole.warn;
  console.error = realConsole.error;
  fake.handOver();
  dal.handOver();
});

describe("the same fields", () => {
  const stored = storedRow();

  test("what a create would write, compared with what the patient holds", () => {
    expect(holdsSameFields(stored, { firstName: "Made-up", lastName: "Person" })).toBe(true);
    expect(holdsSameFields(stored, { firstName: "Made-up", lastName: "Someone" })).toBe(false);
    expect(holdsSameFields(stored, { hospital: "Made-up Hospital" })).toBe(false);
    expect(holdsSameFields(stored, { allergies: null })).toBe(false);
  });

  test("a field the request leaves out is not compared, and neither is what the server sets", () => {
    expect(holdsSameFields(stored, { firstName: "Made-up", email: undefined })).toBe(true);
    expect(
      holdsSameFields(stored, { id: UNUSED, createdById: UNUSED, createdAt: new Date(), updatedAt: new Date() }),
    ).toBe(true);
  });

  test("dates by their moment, objects whatever their key order, text columns as text", () => {
    expect(holdsSameFields(stored, { dob: new Date("1990-01-02") })).toBe(true);
    expect(holdsSameFields(stored, { dob: new Date("1990-01-03") })).toBe(false);
    expect(holdsSameFields(stored, { dob: new Date("not a date") })).toBe(false);
    expect(holdsSameFields(stored, { phone: { phoneNumber: "5550100", countryCode: "+1" } })).toBe(true);
    expect(holdsSameFields(stored, { phone: { phoneNumber: "5550101", countryCode: "+1" } })).toBe(false);
    expect(holdsSameFields({ bmi: "22.5", isPatient: true }, { bmi: 22.5, isPatient: true })).toBe(true);
    expect(holdsSameFields({ bmi: "22.5" }, { bmi: 23 })).toBe(false);
    expect(holdsSameFields({ hospital: null }, { hospital: null })).toBe(true);
  });
});

describe("POST /api/patient with an id that exists", () => {
  test("signed out: 401", async () => {
    currentUser = null;
    const r = await post("/api/patient", sameCreate);
    expect(r.status).toBe(401);
    expect(fake.reads).toEqual([]);
    expect(written()).toEqual([]);
  });

  test("the creator's same create again: the create's answer, nothing written", async () => {
    currentUser = users.creator;
    const r = await post("/api/patient", sameCreate);
    expect(r.status).toBe(201);
    expect(r.body.message).toBe("Patient created successfully!");
    expect(r.body.patient.id).toBe(EXISTING);
    expect(r.body.patient.createdById).toBe(users.creator.userId);
    expect(written()).toEqual([]);
  });

  test("the creator with other fields: told the patient exists, nothing written", async () => {
    currentUser = users.creator;
    const r = await post("/api/patient", { ...sameCreate, lastName: "Someone" });
    expect(r.status).toBe(409);
    expect(r.body).toEqual({ error: PATIENT_EXISTS_MESSAGE, code: "patient_exists" });
    expect(written()).toEqual([]);
  });

  for (const who of ["teamDoctor", "nurse", "admin"] as const) {
    test(`${who} (can open the chart, did not create it): told the patient exists, nothing written`, async () => {
      currentUser = users[who];
      for (const body of [sameCreate, { ...sameCreate, lastName: "Someone", telegramChatId: "1" }]) {
        const r = await post("/api/patient", body);
        expect(r.status).toBe(409);
        expect(r.body).toEqual({ error: PATIENT_EXISTS_MESSAGE, code: "patient_exists" });
      }
      expect(written()).toEqual([]);
    });
  }

  test("a doctor outside the specialty and team: the edit route's 404, nothing written, no one added", async () => {
    currentUser = users.outsideDoctor;
    for (const body of [sameCreate, { ...sameCreate, lastName: "Someone" }, { id: EXISTING }]) {
      const r = await post("/api/patient", body);
      expect(r.status).toBe(404);
      expect(r.body).toEqual({ error: PATIENT_NOT_FOUND });
    }
    expect(written()).toEqual([]);
  });

  test("the creator, no longer able to open the chart: the same 404", async () => {
    currentUser = users.creator;
    team = [users.teamDoctor.userId];
    const r = await post("/api/patient", sameCreate);
    expect(r.status).toBe(404);
    expect(r.body).toEqual({ error: PATIENT_NOT_FOUND });
    expect(written()).toEqual([]);
  });

  test("the refusal comes before the request is looked at", async () => {
    currentUser = users.outsideDoctor;
    const r = await post("/api/patient", { id: EXISTING, gender: "not a gender", requireGender: true });
    expect(r.status).toBe(404);
  });
});

describe("POST /api/patient with a new id", () => {
  test("creates the patient for its creator and writes no other patient", async () => {
    currentUser = users.outsideDoctor;
    const r = await post("/api/patient", { ...sameCreate, id: UNUSED });
    expect(r.status).toBe(201);
    expect(r.body.patient.id).toBe(UNUSED);
    expect(r.body.patient.createdById).toBe(users.outsideDoctor.userId);
    // The patient, then the doctor who made it on its care team.
    expect(written().slice(0, 2)).toEqual(["insert:patients", "insert:patient_care_team"]);
    // Every write to patients is about the new one.
    const toPatients = fake.writes.filter((w) => w.table === "patients");
    expect(toPatients[0].op).toBe("insert");
    expect((toPatients[0].values as { id: string }).id).toBe(UNUSED);
    expect(toPatients.slice(1).every((w) => w.op === "update" && w.params.includes(UNUSED))).toBe(true);
  });

  test("no id: the same", async () => {
    currentUser = users.nurse;
    const { id: _id, ...noId } = sameCreate;
    const r = await post("/api/patient", noId);
    expect(r.status).toBe(201);
    expect(written()).toEqual(["insert:patients"]);
  });
});

describe("publishing a draft whose id is already a patient's", () => {
  test("its owner can't open that chart: the edit route's 404, the draft stays", async () => {
    currentUser = users.outsideDoctor;
    draftOwner = users.outsideDoctor.userId;
    const r = await post("/api/patient/drafts/publish", { draftId: EXISTING, lastName: "Someone" });
    expect(r.status).toBe(404);
    expect(r.body).toEqual({ error: PATIENT_NOT_FOUND });
    expect(written()).toEqual([]);
  });

  for (const who of ["creator", "nurse", "admin"] as const) {
    test(`its owner is ${who === "creator" ? "the patient's creator" : `the ${who}`}: told the patient exists, the draft stays`, async () => {
      currentUser = users[who];
      draftOwner = users[who].userId;
      const r = await post("/api/patient/drafts/publish", { draftId: EXISTING });
      expect(r.status).toBe(409);
      expect(r.body).toEqual({ error: PATIENT_EXISTS_MESSAGE, code: "patient_exists" });
      expect(written()).toEqual([]);
    });
  }

  test("a draft with an id of its own still becomes a patient", async () => {
    currentUser = users.nurse;
    draftOwner = users.nurse.userId;
    const r = await post("/api/patient/drafts/publish", { draftId: UNUSED });
    expect(r.status).toBe(201);
    expect(r.body.data.id).toBe(UNUSED);
    expect(written()).toEqual(["insert:patients", "delete:patient_drafts"]);
  });
});
