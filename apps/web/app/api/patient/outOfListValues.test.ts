// A value outside the database's list is a 400 that names the field, not a 500
// (docs/testing/sync-rig.md, F3): the care team's role (POST and PATCH
// /api/patient/care-team) and a patient's priority, status, baseline ambulation and a
// prescription's status (PATCH /api/patient/{id}). Nothing is written.
//
// No database: "@/db" is a recorder, "@/lib/dal" a fixed session. The recorder stores
// anything, so before the check these requests answered 200 here and 500 on Postgres.

import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { join } from "node:path";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { SURGICAL_STATUSES, TELEHEALTH_STATUSES } from "@firstline/shared/patient";

const PATIENT = "11111111-1111-4111-8111-111111111111";
const ROW = "55555555-5555-4555-8555-555555555551";
const RX = "77777777-7777-4777-8777-777777777777";
const admin = {
  isAuth: true,
  userId: "aaaaaaaa-0000-4000-8000-000000000004",
  email: "admin@example.test",
  accountType: "Triage",
  isAdmin: true,
  doctorSpecialty: [],
};
const patientRow = {
  id: PATIENT,
  firstName: "Testa",
  lastName: "Patientson",
  specialties: ["Cardiology"],
  careTeam: [],
  status: "Pre-Op / Not Cleared",
  priority: "Routine",
};
const teamRow = { id: ROW, patientId: PATIENT, userId: admin.userId, role: "triage", isLead: false, removedAt: null };

const fake = routeDb({
  answer(table, params) {
    if (table === "patients") return params.includes(PATIENT) ? [patientRow] : [];
    if (table === "patient_care_team") return params.includes(ROW) ? [teamRow] : [];
    if (table === "rx_orders") return params.includes(RX) ? [{ id: RX, patientId: PATIENT, rxOrderId: RX }] : [];
    return [];
  },
  answerWrite(w) {
    if (w.table === "patients") return [{ ...patientRow, ...(w.values as object) }];
    if (w.table === "patient_care_team") return [{ ...teamRow, ...(w.values as object) }];
    return [];
  },
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => admin);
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

// The two routes, loaded as this file's own copies (the query string): a route module that
// another test file loaded first keeps that file's session stand-in, which answers nobody
// once that file is done.
const CARE_TEAM_ROUTE = `${join(import.meta.dir, "care-team/route.ts")}?out-of-list`;
const PATIENT_ROUTE = `${join(import.meta.dir, "[id]/route.ts")}?out-of-list`;

async function send(module: string, method: "POST" | "PATCH", url: string, body: unknown, params?: Record<string, string>) {
  fake.reset();
  const mod = await import(module);
  const { NextRequest } = await import("next/server");
  const req = new NextRequest(`http://localhost:3456${url}`, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const res: Response = await mod[method](req, params ? { params: Promise.resolve(params) } : undefined);
  return { status: res.status, body: await res.json().catch(() => null), writes: [...fake.writes] };
}
const careTeam = (method: "POST" | "PATCH", body: unknown) =>
  send(CARE_TEAM_ROUTE, method, "/api/patient/care-team", body);
const patchPatient = (body: unknown) =>
  send(PATIENT_ROUTE, "PATCH", `/api/patient/${PATIENT}`, body, { id: PATIENT });
const written = (writes: { table: string; values?: unknown }[], table: string) =>
  writes.filter((w) => w.table === table).map((w) => w.values as Record<string, unknown>);

describe("care team role", () => {
  const { role } = schemaModule.patientCareTeam;

  for (const bad of ["Surgeon", "lead", 7]) {
    test(`joining as ${JSON.stringify(bad)}: 400 naming role, nothing written`, async () => {
      const r = await careTeam("POST", { patientId: PATIENT, userId: admin.userId, role: bad });
      expect(r.status).toBe(400);
      expect(r.body).toEqual({ error: `role must be one of: ${role.enumValues.join(", ")}`, field: "role" });
      expect(r.writes).toEqual([]);
    });
  }

  test("changing a row's role to a value outside the list: 400 naming role, nothing written", async () => {
    for (const bad of ["Surgeon", null]) {
      const r = await careTeam("PATCH", { id: ROW, role: bad });
      expect(r.status).toBe(400);
      expect(r.body.field).toBe("role");
      expect(r.writes).toEqual([]);
    }
  });

  test("every role of the database's list is taken, on join and on change", async () => {
    for (const good of role.enumValues) {
      const joined = await careTeam("POST", { patientId: PATIENT, userId: admin.userId, role: good });
      expect(joined.status).toBe(200);
      expect(written(joined.writes, "patient_care_team")[0].role).toBe(good);
      const changed = await careTeam("PATCH", { id: ROW, role: good });
      expect(changed.status).toBe(200);
      expect(written(changed.writes, "patient_care_team")[0].role).toBe(good);
    }
  });

  test("a change that names no role is as before", async () => {
    const r = await careTeam("PATCH", { id: ROW, isLead: 1 });
    expect(r.status).toBe(200);
    expect(written(r.writes, "patient_care_team")[0]).not.toHaveProperty("role");
  });
});

describe("patient priority, status and baseline ambulation", () => {
  const cases = [
    { field: "priority", bad: "not a priority" },
    { field: "status", bad: "Cleared" },
    { field: "baselineAmbu", bad: "Wheelchair" },
  ] as const;

  for (const { field, bad } of cases) {
    test(`${field} outside the list: 400 naming ${field}, nothing written`, async () => {
      for (const value of [bad, "", 3]) {
        const r = await patchPatient({ [field]: value });
        expect(r.status).toBe(400);
        expect(r.body).toEqual({
          error: `${field} must be one of: ${schemaModule.patients[field].enumValues.join(", ")}`,
          field,
        });
        expect(r.writes).toEqual([]);
      }
    });

    test(`every ${field} of the database's list is stored, and null clears it`, async () => {
      // Status: the values of the organization's set (org-modules D5). This stand-in server
      // has surgery on, so the surgical set; the telehealth values are refused below.
      const values = field === "status" ? SURGICAL_STATUSES : schemaModule.patients[field].enumValues;
      for (const value of [...values, null]) {
        const r = await patchPatient({ [field]: value });
        expect(r.status).toBe(200);
        expect(written(r.writes, "patients")[0][field]).toBe(value);
      }
    });
  }

  test("a status of the other set: 400 naming the patient's set, nothing written", async () => {
    for (const value of TELEHEALTH_STATUSES) {
      const r = await patchPatient({ status: value });
      expect(r.status).toBe(400);
      expect(r.body).toEqual({ error: `status must be one of: ${SURGICAL_STATUSES.join(", ")}`, field: "status" });
      expect(r.writes).toEqual([]);
    }
  });

  test("one bad field refuses the whole edit", async () => {
    const r = await patchPatient({ priority: "Urgent", status: "Cleared", dashboardNotes: "made-up note" });
    expect(r.status).toBe(400);
    expect(r.body.field).toBe("status");
    expect(r.writes).toEqual([]);
  });

  test("an edit that names none of them is as before", async () => {
    const r = await patchPatient({ dashboardNotes: "made-up note" });
    expect(r.status).toBe(200);
    expect(written(r.writes, "patients")[0].dashboardNotes).toBe("made-up note");
  });
});

describe("prescription status", () => {
  const rxEdit = (rxStatus: unknown) =>
    patchPatient({ rxOrderId: RX, updatedRxOrder: { rxDispenserName: "Made-up Pharmacy", rxStatus } });

  test("a status outside the list: 400 naming rxStatus, nothing written", async () => {
    const r = await rxEdit("done");
    expect(r.status).toBe(400);
    expect(r.body).toEqual({
      error: `rxStatus must be one of: ${schemaModule.rxOrders.rxStatus.enumValues.join(", ")}`,
      field: "rxStatus",
    });
    expect(r.writes).toEqual([]);
  });

  test("every status of the database's list is stored", async () => {
    for (const value of schemaModule.rxOrders.rxStatus.enumValues) {
      const r = await rxEdit(value);
      expect(r.status).toBe(200);
      expect(written(r.writes, "rx_orders")[0].rxStatus).toBe(value);
    }
  });
});
