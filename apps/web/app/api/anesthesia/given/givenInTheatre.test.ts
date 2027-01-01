// app/api/anesthesia/given/givenInTheatre.test.ts
// Who GET /api/anesthesia/given answers, caller by caller, and what the answer holds.
//
// The route adds no rule of its own: the chart rule decides (denyUnlessChartAccess). These tests
// run the real route and the real rule over a stand-in database, so a change to either shows
// here. Made-up people only; the dose numbers stand for "what someone typed".

import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { FEATURE_OFF_CODE } from "@firstline/shared/beta-features";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";

/** Ids in the shape of a UUID, built here so the file holds no long literal. */
const uuid = (d: string) => [8, 4, 4, 4, 12].map((n) => d.repeat(n)).join("-");
const PATIENT = uuid("1"); // in Orthopedics, on an organization's server (no demo space)
const NOBODY = uuid("2"); // no such patient
const VISITOR_A_COPY = uuid("3"); // a demo visitor's own copy of a chart
const VISITOR_B_COPY = uuid("4"); // another visitor's copy
const CASE_NEW = uuid("5");
const CASE_OLD = uuid("6");
const CASE_PLANNED = uuid("7");
const SPACE_A = "space-a";
const SPACE_B = "space-b";

const person = (n: string, over: Record<string, unknown>) => ({
  isAuth: true,
  userId: uuid(n),
  email: `made-up-${n}@example.test`,
  isAdmin: false,
  doctorSpecialty: [] as string[],
  ...over,
});
const people = {
  triage: person("a", { accountType: TRIAGE }),
  inSpecialty: person("b", { accountType: CLINICIAN, doctorSpecialty: ["Orthopedics"] }),
  onCareTeam: person("c", { accountType: CLINICIAN, doctorSpecialty: ["Cardiology"] }),
  withoutChart: person("d", { accountType: CLINICIAN, doctorSpecialty: ["Cardiology"] }),
  admin: person("e", { accountType: CLINICIAN, doctorSpecialty: ["Cardiology"], isAdmin: true }),
  visitorA: person("f", { accountType: CLINICIAN, doctorSpecialty: ["Orthopedics"], demoSpace: SPACE_A }),
  unknownKind: person("9", { accountType: "Made-up kind" }),
};

const when = (clock: string) => new Date(`2026-03-03T${clock}:00.000Z`);
const patientRow = (id: string, demoSpace: string | null) => ({
  id,
  specialties: ["Orthopedics"],
  careTeam: [],
  firstName: "Made-up",
  lastName: "Patient",
  demoSpace,
});
const caseRow = (id: string, patientId: string, clock: string, status: string) => ({
  id,
  patientId,
  operation: `Made-up operation ${clock}`,
  status,
  skippedSteps: [],
  createdAt: when(clock),
  receivedAt: when(clock),
  updatedAt: when(clock),
});
const doseRow = (id: string, caseId: string, clock: string, over: Record<string, unknown> = {}) => ({
  id,
  caseId,
  patientId: PATIENT,
  happenedAt: when(clock),
  enteredAt: when(clock),
  receivedAt: when(clock),
  updatedAt: when(clock),
  authorId: people.inSpecialty.userId,
  authorName: "Dr Made-up Charter",
  deviceId: "device-1",
  status: "final",
  struckAt: null,
  drug: "Ketamine",
  drugKey: "ketamine",
  strength: null,
  dose: 50,
  unit: "mg",
  route: "IV",
  ...over,
});

let current: unknown = null;
let featureOn = true;

const fake = routeDb({
  answer(table, params) {
    if (table === "org_feature_flags") return [{ enabled: featureOn }];
    if (table === "patients") {
      if (params.includes(PATIENT)) return [patientRow(PATIENT, null)];
      if (params.includes(VISITOR_A_COPY)) return [patientRow(VISITOR_A_COPY, SPACE_A)];
      if (params.includes(VISITOR_B_COPY)) return [patientRow(VISITOR_B_COPY, SPACE_B)];
      return [];
    }
    if (table === "patient_care_team") return params.includes(PATIENT) ? [{ userId: people.onCareTeam.userId }] : [];
    if (table === "chart_access_grants") return [];
    if (table === "surgical_cases") {
      if (params.includes(PATIENT)) {
        return [
          caseRow(CASE_NEW, PATIENT, "14:00", "signed"),
          caseRow(CASE_OLD, PATIENT, "08:00", "signed"),
          caseRow(CASE_PLANNED, PATIENT, "18:00", "planned"),
        ];
      }
      if (params.includes(VISITOR_A_COPY)) return [caseRow(CASE_NEW, VISITOR_A_COPY, "14:00", "signed")];
      return [];
    }
    if (table === "case_doses") {
      if (params.includes(CASE_NEW)) {
        return [
          doseRow("dose-kept", CASE_NEW, "14:05"),
          doseRow("dose-struck", CASE_NEW, "14:06", { dose: 70, status: "entered_in_error", struckAt: when("14:07") }),
          doseRow("dose-typed", CASE_NEW, "14:20", { drug: "Made-up drug", drugKey: null, dose: 0.5, unit: "ml", route: null }),
        ];
      }
      if (params.includes(CASE_OLD)) return [doseRow("dose-old", CASE_OLD, "08:10", { drug: "Atropine", dose: 0.5 })];
      return [];
    }
    return [];
  },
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

async function given(who: unknown, patientId: string | null = PATIENT, options: { on?: boolean } = {}) {
  current = who;
  featureOn = options.on ?? true;
  fake.reset();
  const mod = await import("@/app/api/anesthesia/given/route");
  const { NextRequest } = await import("next/server");
  const query = patientId === null ? "" : `?patientId=${patientId}`;
  const res: Response = await mod.GET(new NextRequest(`http://localhost:3456/api/anesthesia/given${query}`));
  return { status: res.status, body: await res.json().catch(() => null) };
}
const readTables = () => fake.reads.map((r) => r.table);
const RECORD_TABLES = ["surgical_cases", "case_doses"];

describe("who is answered", () => {
  test("signed out: 401, and nothing is read", async () => {
    const r = await given(null);
    expect(r.status).toBe(401);
    expect(r.body).toEqual({ error: "Unauthorized" });
    expect(fake.reads).toEqual([]);
  });

  test("a triage account reads it", async () => {
    const r = await given(people.triage);
    expect(r.status).toBe(200);
    expect(r.body.cases).toHaveLength(2);
  });

  test("a clinician with the chart reads it: by specialty, or on the care team", async () => {
    for (const who of [people.inSpecialty, people.onCareTeam]) {
      const r = await given(who);
      expect(r.status).toBe(200);
      expect(r.body.cases).toHaveLength(2);
    }
  });

  test("a clinician without the chart gets the answer of a patient that does not exist", async () => {
    const closed = await given(people.withoutChart);
    const closedReads = readTables();
    const missing = await given(people.withoutChart, NOBODY);
    expect(closed.status).toBe(404);
    expect(closed).toEqual(missing);
    // Not a word of the record is read for a chart that stays closed.
    for (const table of RECORD_TABLES) expect(closedReads).not.toContain(table);
    expect(JSON.stringify(closed.body)).not.toContain("Made-up");
  });

  test("an admin reads it", async () => {
    const r = await given(people.admin);
    expect(r.status).toBe(200);
    expect(r.body.cases).toHaveLength(2);
  });

  test("an account of a kind nobody knows gets nothing, care team or not", async () => {
    const r = await given(people.unknownKind);
    expect(r.status).toBe(404);
    for (const table of RECORD_TABLES) expect(readTables()).not.toContain(table);
  });

  test("the feature off: refused for everyone, before the patient is looked at", async () => {
    for (const who of [people.triage, people.inSpecialty, people.admin]) {
      const r = await given(who, PATIENT, { on: false });
      expect(r.status).toBe(403);
      expect(r.body.code).toBe(FEATURE_OFF_CODE);
      // The module switches (surgery, which the record needs), then its Beta switch.
      expect(readTables()).toEqual(["org_modules", "org_feature_flags"]);
    }
    // Signed out stays 401 with the feature off: nothing says whether it is on.
    expect((await given(null, PATIENT, { on: false })).status).toBe(401);
  });

  test("a demo visitor reads their own copy of a chart", async () => {
    const r = await given(people.visitorA, VISITOR_A_COPY);
    expect(r.status).toBe(200);
    expect(r.body.cases).toHaveLength(1);
  });

  test("a demo visitor gets nothing of another visitor's copy, nor of the seeded clinic's chart", async () => {
    const missing = await given(people.visitorA, NOBODY);
    for (const patientId of [VISITOR_B_COPY, PATIENT]) {
      const r = await given(people.visitorA, patientId);
      expect(r).toEqual(missing);
      expect(r.status).toBe(404);
      for (const table of RECORD_TABLES) expect(readTables()).not.toContain(table);
    }
    // And the other way round: the clinic's own triage account does not open a visitor's copy.
    expect(await given(people.triage, VISITOR_A_COPY)).toEqual(await given(people.triage, NOBODY));
  });

  test("no patient id, or one that is not an id: 400, and no patient is looked up", async () => {
    for (const patientId of [null, "not-an-id", `${PATIENT}' or 1=1`]) {
      const r = await given(people.triage, patientId);
      expect(r.status).toBe(400);
      // The module switches (surgery, which the record needs), then its Beta switch.
      expect(readTables()).toEqual(["org_modules", "org_feature_flags"]);
    }
  });
});

describe("what the answer holds", () => {
  test("per case, the doses that are not struck, as charted; the planned case with none is left out", async () => {
    const r = await given(people.inSpecialty);
    expect(r.body).toEqual({
      cases: [
        {
          case: { id: CASE_NEW, operation: "Made-up operation 14:00", createdAt: when("14:00").toISOString() },
          doses: [
            { id: "dose-kept", happenedAt: when("14:05").toISOString(), enteredAt: when("14:05").toISOString(), status: "final", drug: "Ketamine", dose: 50, unit: "mg", route: "IV" },
            { id: "dose-typed", happenedAt: when("14:20").toISOString(), enteredAt: when("14:20").toISOString(), status: "final", drug: "Made-up drug", dose: 0.5, unit: "ml", route: null },
          ],
        },
        {
          case: { id: CASE_OLD, operation: "Made-up operation 08:00", createdAt: when("08:00").toISOString() },
          doses: [{ id: "dose-old", happenedAt: when("08:10").toISOString(), enteredAt: when("08:10").toISOString(), status: "final", drug: "Atropine", dose: 0.5, unit: "mg", route: "IV" }],
        },
      ],
    });
  });

  test("a struck dose is not sent at all", async () => {
    const r = await given(people.triage);
    expect(JSON.stringify(r.body)).not.toContain("dose-struck");
    expect(JSON.stringify(r.body)).not.toContain("entered_in_error");
  });

  test("it names no author and no device, and holds no total", async () => {
    const text = JSON.stringify((await given(people.triage)).body);
    for (const absent of ["authorName", "Dr Made-up Charter", "deviceId", "total", "patientId"]) expect(text).not.toContain(absent);
  });

  test("a patient with no case: an empty list", async () => {
    const r = await given(people.visitorA, VISITOR_A_COPY);
    expect(r.status).toBe(200);
    const none = await given({ ...people.visitorA, demoSpace: SPACE_B }, VISITOR_B_COPY);
    expect(none).toEqual({ status: 200, body: { cases: [] } });
  });
});

describe("what the route does besides answering", () => {
  test("it writes nothing but the record of chart access: one open for an answer, none for a refusal", async () => {
    await given(people.inSpecialty);
    expect(fake.writes).toEqual([]);
    expect(fake.chartAccess).toHaveLength(1);
    for (const who of [people.withoutChart, null]) {
      await given(who);
      expect(fake.writes).toEqual([]);
      expect(fake.chartAccess).toEqual([]);
    }
    await given(people.triage, PATIENT, { on: false });
    expect(fake.chartAccess).toEqual([]);
  });

  test("it answers a read only", async () => {
    const mod = (await import("@/app/api/anesthesia/given/route")) as Record<string, unknown>;
    expect(Object.keys(mod).filter((k) => ["GET", "POST", "PUT", "PATCH", "DELETE"].includes(k))).toEqual(["GET"]);
  });
});
