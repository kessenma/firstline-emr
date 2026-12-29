// Route tests for the chart access rule (lib/patient/chartAccess.ts).
//
// Every route that reads or writes one patient's chart is called as four staff
// members against a fake database: a doctor on the care team, a nurse (Triage),
// a doctor outside the specialty and the team, and an admin who is a doctor.
// A refused call must answer 404 (403 with the join prompt for the chart's own
// GET) without reading or writing anything beyond the access check; an allowed
// call must get past the check (it touches chart tables). A missing patient
// answers 404 to everyone.
//
// No database: "@/db" is replaced by a recorder, "@/lib/dal" by a fixed session.

import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { sharedDbStandIn } from "@/lib/testing/routeDb";
import {
  mayDeletePatient,
  PATIENT_DELETE_REFUSED,
  PATIENT_DELETE_REFUSED_LEADS,
} from "@/lib/patient/patientDeletion";
import * as schemaModule from "@/db/schema";
import { CLINICIAN } from "@firstline/shared/user";

const dialect = new PgDialect();

const PATIENT = "11111111-1111-4111-8111-111111111111";
const MISSING = "22222222-2222-4222-8222-222222222222";
const SUB = "33333333-3333-4333-8333-333333333333";

type Viewer = {
  isAuth: true;
  userId: string;
  email: string;
  accountType: string;
  isAdmin: boolean;
  doctorSpecialty: string[];
};

const users: Record<string, Viewer> = {
  teamDoctor: {
    isAuth: true,
    userId: "aaaaaaaa-0000-4000-8000-000000000001",
    email: "team.doctor@example.test",
    accountType: CLINICIAN,
    isAdmin: false,
    doctorSpecialty: ["Orthopedics"],
  },
  nurse: {
    isAuth: true,
    userId: "aaaaaaaa-0000-4000-8000-000000000002",
    email: "nurse@example.test",
    accountType: "Triage",
    isAdmin: false,
    doctorSpecialty: [],
  },
  outsideDoctor: {
    isAuth: true,
    userId: "aaaaaaaa-0000-4000-8000-000000000003",
    email: "outside.doctor@example.test",
    accountType: CLINICIAN,
    isAdmin: false,
    doctorSpecialty: ["Orthopedics"],
  },
  adminDoctor: {
    isAuth: true,
    userId: "aaaaaaaa-0000-4000-8000-000000000004",
    email: "admin.doctor@example.test",
    accountType: CLINICIAN,
    isAdmin: true,
    doctorSpecialty: ["Orthopedics"],
  },
};

let currentUser: Viewer | null = null;
/** The organisation profile row (admin Privacy Settings); undefined = defaults. */
let orgProfileRow: Record<string, unknown> | undefined;
/** Tables other than the access check's own reads, plus every write. */
let touched: string[] = [];
/**
 * Entries written to the record of chart access (chart_access_log), kept apart from `touched`:
 * the record is written by the checks themselves, not by the route's own work.
 */
let recorded: { action: string; source: string; patientId: string; userId: string }[] = [];

// ---- fake database ---------------------------------------------------------

function patientRow() {
  return {
    specialties: ["Cardiology"],
    careTeam: [{ userId: users.teamDoctor.userId, email: users.teamDoctor.email, role: "surgeon" }],
    firstName: "Testa",
    lastName: "Patientson",
  };
}

function rowsFor(table: unknown, where: unknown): unknown[] {
  const text = where ? JSON.stringify(dialect.sqlToQuery(where as SQL).params) : "";
  if (tableName(table) === "patients") {
    return text.includes(PATIENT) || !text.includes(MISSING) ? [patientRow()] : [];
  }
  if (tableName(table) === "patient_care_team") {
    return text.includes(PATIENT) ? [{ userId: users.teamDoctor.userId }] : [];
  }
  if (tableName(table) === "chart_access_grants") {
    return text.includes(PATIENT) ? activeLooks : [];
  }
  return [];
}

/** 24-hour looks running on PATIENT (chart_access_grants rows the check reads). */
let activeLooks: { userId: string; expiresAt: Date }[] = [];

function tableName(table: unknown): string {
  const sym = Object.getOwnPropertySymbols(table ?? {}).find((s) =>
    String(s).includes("Name"),
  );
  return sym ? String((table as Record<symbol, unknown>)[sym]) : "?";
}

function selectBuilder() {
  let table: unknown;
  let where: unknown;
  const b: Record<string, unknown> = {};
  const chain = () => b;
  b.from = (t: unknown) => {
    table = t;
    return b;
  };
  b.where = (w: unknown) => {
    where = w;
    return b;
  };
  for (const m of ["limit", "orderBy", "leftJoin", "innerJoin", "groupBy", "offset", "for"]) {
    b[m] = chain;
  }
  b.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => {
    try {
      // The access check reads patients, patient_care_team and the running
      // 24-hour looks with the patient id in the filter; anything else is the
      // route's own work. The record's repeat check finds no earlier entry.
      if (tableName(table) === "chart_access_log") return Promise.resolve([]).then(resolve, reject);
      const own = ["patients", "patient_care_team", "chart_access_grants"].includes(tableName(table));
      const rows = own ? rowsFor(table, where) : [];
      if (!own) touched.push(`select:${tableName(table)}`);
      return Promise.resolve(rows).then(resolve, reject);
    } catch (e) {
      return Promise.reject(e).then(resolve, reject);
    }
  };
  return b;
}

function writeBuilder(kind: string, table: unknown) {
  const b: Record<string, unknown> = {};
  if (kind === "insert" && tableName(table) === "chart_access_log") {
    for (const m of ["returning", "onConflictDoNothing"]) b[m] = () => b;
    b.values = (v: (typeof recorded)[number]) => {
      recorded.push({ action: v.action, source: v.source, patientId: v.patientId, userId: v.userId });
      return b;
    };
    b.then = (resolve: (v: unknown) => unknown) => Promise.resolve([{ id: "entry" }]).then(resolve);
    return b;
  }
  touched.push(`${kind}:${tableName(table)}`);
  for (const m of ["values", "set", "where", "returning", "onConflictDoUpdate", "onConflictDoNothing"]) {
    b[m] = () => b;
  }
  b.then = (resolve: (v: unknown) => unknown) =>
    Promise.resolve(tableName(table) === "patients" ? [updatedPatientRow()] : []).then(resolve);
  return b;
}

/** What a patients update returns: a whole record, chart fields included. */
function updatedPatientRow() {
  return {
    id: PATIENT,
    firstName: "Testa",
    lastName: "Patientson",
    priority: "Urgent",
    status: "Pre-Op / Cleared",
    specialties: ["Cardiology"],
    hospital: "Made-up Hospital",
    allergies: "Made-up allergy",
    pmhx: "Made-up history",
    diagnosis: "Made-up diagnosis",
    currentMeds: "Made-up medicine",
    updatedAt: new Date(0).toISOString(),
  };
}

const CHART_ONLY_FIELDS = ["allergies", "pmhx", "diagnosis", "currentMeds", "firstName", "lastName"];

const queryProxy = new Proxy(
  {},
  {
    get: (_t, name) => ({
      findFirst: async () => {
        // The organisation's settings are not chart work.
        if (name === "organizationProfile") return orgProfileRow ? { ...orgProfileRow } : undefined;
        touched.push(`query:${String(name)}`);
        return undefined;
      },
      findMany: async () => {
        touched.push(`query:${String(name)}`);
        return [];
      },
    }),
  },
);

const fakeDb = {
  select: () => selectBuilder(),
  selectDistinct: () => selectBuilder(),
  insert: (t: unknown) => writeBuilder("insert", t),
  update: (t: unknown) => writeBuilder("update", t),
  delete: (t: unknown) => writeBuilder("delete", t),
  execute: async () => {
    touched.push("execute");
    return { rows: [] };
  },
  transaction: async (fn: (tx: unknown) => unknown) => fn(fakeDb),
  query: queryProxy,
};

// Patients and other tables are read through the real schema objects, so only
// the db handle and the session are replaced. The db stand-in is the one every
// route test shares (lib/testing/routeDb.ts); it hands over to the real module
// once this file is done (afterAll): later DB suites in the same run use the
// real pool.
const dbStandIn = sharedDbStandIn(fakeDb);
const connStandIn = dbStandIn.connStandIn;
mock.module("@/db", () => ({ ...schemaModule, ...connStandIn }));
mock.module("@/db/connection", () => connStandIn);
// A fixed session; other test files run the real session checks, so the
// stand-in hands over to the real module once this file is done.
const dal = dalStandIn(() => currentUser);
mock.module("@/lib/dal", () => dal.module);

// ---- route table -----------------------------------------------------------

type Case = {
  name: string;
  module: string;
  method: string;
  path: (patientId: string) => string;
  params?: (patientId: string) => Record<string, string>;
  body?: unknown;
  /** Status the chart GET answers a refused user (default 404). */
  refused?: number;
  /** Prescribing: past the chart rule, a nurse is refused by canPrescribe (403 not-allowed). */
  doctorsOnly?: boolean;
  /** What the record of chart access gets (default: an open for a read, else a change). */
  records?: "export";
};

const base = "http://localhost:3456";

const cases: Case[] = [
  { name: "chart GET", module: "@/app/api/patient/[id]/route", method: "GET", path: (p) => `/api/patient/${p}`, refused: 403 },
  { name: "chart PATCH (chart field)", module: "@/app/api/patient/[id]/route", method: "PATCH", path: (p) => `/api/patient/${p}`, body: { diagnosis: "Made-up diagnosis" } },
  // The patient's month names (PR-Q25): saved from Patient Info under the same rule.
  { name: "chart PATCH (month names)", module: "@/app/api/patient/[id]/route", method: "PATCH", path: (p) => `/api/patient/${p}`, body: { monthNames: "ar-levant" } },
  { name: "chart PATCH (rx order)", module: "@/app/api/patient/[id]/route", method: "PATCH", path: (p) => `/api/patient/${p}`, body: { rxOrderId: SUB, updatedRxOrder: { rxDispenserName: "X" } } },
  { name: "consents GET", module: "@/app/api/patient/[id]/consents/route", method: "GET", path: (p) => `/api/patient/${p}/consents` },
  { name: "export GET", module: "@/app/api/patient/[id]/export/route", method: "GET", path: (p) => `/api/patient/${p}/export?mode=full`, records: "export" },
  { name: "link code GET", module: "@/app/api/patient/[id]/generate-telegram-link-code/route", method: "GET", path: (p) => `/api/patient/${p}/generate-telegram-link-code` },
  { name: "link code POST", module: "@/app/api/patient/[id]/generate-telegram-link-code/route", method: "POST", path: (p) => `/api/patient/${p}/generate-telegram-link-code`, body: {} },
  { name: "media DELETE", module: "@/app/api/patient/[id]/media/[mediaId]/route", method: "DELETE", path: (p) => `/api/patient/${p}/media/${SUB}`, params: (p) => ({ id: p, mediaId: SUB }) },
  { name: "med orders GET", module: "@/app/api/patient/[id]/medications/med-order/route", method: "GET", path: (p) => `/api/patient/${p}/medications/med-order` },
  { name: "med orders POST", module: "@/app/api/patient/[id]/medications/med-order/route", method: "POST", path: (p) => `/api/patient/${p}/medications/med-order`, body: {} },
  { name: "rx orders GET", module: "@/app/api/patient/[id]/medications/rx-order/route", method: "GET", path: (p) => `/api/patient/${p}/medications/rx-order` },
  { name: "rx orders POST", module: "@/app/api/patient/[id]/medications/rx-order/route", method: "POST", path: (p) => `/api/patient/${p}/medications/rx-order`, body: {}, doctorsOnly: true },
  { name: "rx access log GET", module: "@/app/api/patient/[id]/medications/rx-order/[rxOrderId]/access-log/route", method: "GET", path: (p) => `/api/patient/${p}/medications/rx-order/${SUB}/access-log`, params: (p) => ({ id: p, rxOrderId: SUB }) },
  { name: "rx cancel POST", module: "@/app/api/patient/[id]/medications/rx-order/[rxOrderId]/cancel/route", method: "POST", path: (p) => `/api/patient/${p}/medications/rx-order/${SUB}/cancel`, params: (p) => ({ id: p, rxOrderId: SUB }), body: {} },
  { name: "rx send POST", module: "@/app/api/patient/[id]/medications/rx-order/[rxOrderId]/send-to-patient/route", method: "POST", path: (p) => `/api/patient/${p}/medications/rx-order/${SUB}/send-to-patient`, params: (p) => ({ id: p, rxOrderId: SUB }), body: {}, doctorsOnly: true },
  { name: "notes GET", module: "@/app/api/patient/[id]/notes/doctor-notes/route", method: "GET", path: (p) => `/api/patient/${p}/notes/doctor-notes` },
  { name: "notes POST", module: "@/app/api/patient/[id]/notes/doctor-notes/route", method: "POST", path: (p) => `/api/patient/${p}/notes/doctor-notes`, body: { note: "Made-up note" } },
  { name: "notes PATCH", module: "@/app/api/patient/[id]/notes/doctor-notes/route", method: "PATCH", path: (p) => `/api/patient/${p}/notes/doctor-notes`, body: { noteId: SUB, note: "Made-up note" } },
  { name: "notes DELETE", module: "@/app/api/patient/[id]/notes/doctor-notes/route", method: "DELETE", path: (p) => `/api/patient/${p}/notes/doctor-notes`, body: { noteId: SUB } },
  { name: "note edits GET", module: "@/app/api/patient/[id]/notes/[noteId]/edits/route", method: "GET", path: (p) => `/api/patient/${p}/notes/${SUB}/edits`, params: (p) => ({ id: p, noteId: SUB }) },
  { name: "photo upload POST", module: "@/app/api/patient/[id]/upload-photo/route", method: "POST", path: (p) => `/api/patient/${p}/upload-photo`, body: {} },
  { name: "older notes GET", module: "@/app/api/patient/notes/[id]/route", method: "GET", path: (p) => `/api/patient/notes/${p}` },
  { name: "older notes POST", module: "@/app/api/patient/notes/[id]/route", method: "POST", path: (p) => `/api/patient/notes/${p}`, body: { noteType: "x" } },
  { name: "older notes DELETE", module: "@/app/api/patient/notes/[id]/route", method: "DELETE", path: (p) => `/api/patient/notes/${p}?noteId=${SUB}` },
  { name: "call history GET", module: "@/app/api/video-call/patient/[patientId]/route", method: "GET", path: (p) => `/api/video-call/patient/${p}`, params: (p) => ({ patientId: p }) },
  { name: "call start POST", module: "@/app/api/video-call/start/route", method: "POST", path: () => `/api/video-call/start`, body: { patientId: PATIENT } },
  // Through checkPatientAccess (lib/clinical/access.ts): visits, vitals and labs, list items,
  // restore, FHIR export.
  { name: "visits GET", module: "@/app/api/patient/[id]/encounters/route", method: "GET", path: (p) => `/api/patient/${p}/encounters` },
  { name: "visits POST", module: "@/app/api/patient/[id]/encounters/route", method: "POST", path: (p) => `/api/patient/${p}/encounters`, body: {} },
  { name: "visit PATCH", module: "@/app/api/patient/[id]/encounters/[encId]/route", method: "PATCH", path: (p) => `/api/patient/${p}/encounters/${SUB}`, params: (p) => ({ id: p, encId: SUB }), body: {} },
  { name: "visit restore POST", module: "@/app/api/patient/[id]/encounters/[encId]/restore/route", method: "POST", path: (p) => `/api/patient/${p}/encounters/${SUB}/restore`, params: (p) => ({ id: p, encId: SUB }), body: {} },
  { name: "vitals and labs GET", module: "@/app/api/patient/[id]/observations/route", method: "GET", path: (p) => `/api/patient/${p}/observations` },
  { name: "vitals and labs POST", module: "@/app/api/patient/[id]/observations/route", method: "POST", path: (p) => `/api/patient/${p}/observations`, body: {} },
  { name: "observation PATCH", module: "@/app/api/patient/[id]/observations/[obsId]/route", method: "PATCH", path: (p) => `/api/patient/${p}/observations/${SUB}`, params: (p) => ({ id: p, obsId: SUB }), body: {} },
  { name: "observation DELETE", module: "@/app/api/patient/[id]/observations/[obsId]/route", method: "DELETE", path: (p) => `/api/patient/${p}/observations/${SUB}`, params: (p) => ({ id: p, obsId: SUB }) },
  { name: "observation restore POST", module: "@/app/api/patient/[id]/observations/[obsId]/restore/route", method: "POST", path: (p) => `/api/patient/${p}/observations/${SUB}/restore`, params: (p) => ({ id: p, obsId: SUB }), body: {} },
  { name: "list items GET", module: "@/app/api/patient/[id]/list-items/route", method: "GET", path: (p) => `/api/patient/${p}/list-items` },
  { name: "list items POST", module: "@/app/api/patient/[id]/list-items/route", method: "POST", path: (p) => `/api/patient/${p}/list-items`, body: {} },
  { name: "list item PATCH", module: "@/app/api/patient/[id]/list-items/[itemId]/route", method: "PATCH", path: (p) => `/api/patient/${p}/list-items/${SUB}`, params: (p) => ({ id: p, itemId: SUB }), body: {} },
  { name: "list item DELETE", module: "@/app/api/patient/[id]/list-items/[itemId]/route", method: "DELETE", path: (p) => `/api/patient/${p}/list-items/${SUB}`, params: (p) => ({ id: p, itemId: SUB }) },
  { name: "FHIR export GET", module: "@/app/api/patient/[id]/export/fhir/route", method: "GET", path: (p) => `/api/patient/${p}/export/fhir`, records: "export" },
  { name: "care team GET", module: "@/app/api/patient/care-team/route", method: "GET", path: (p) => `/api/patient/care-team?patientId=${p}` },
];

async function call(c: Case, patientId: string): Promise<{ status: number; body: any }> {
  const mod = await import(c.module);
  const handler = mod[c.method];
  if (typeof handler !== "function") throw new Error(`${c.module} has no ${c.method}`);
  const { NextRequest } = await import("next/server");
  const url = base + c.path(patientId);
  let body = c.body;
  if (c.name === "call start POST") body = { patientId };
  const req = new NextRequest(url, {
    method: c.method,
    headers: body !== undefined ? { "content-type": "application/json" } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const params = c.params ? c.params(patientId) : { id: patientId };
  const res: Response = await handler(req, { params: Promise.resolve(params) });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, body: json };
}

const realConsole = { log: console.log, warn: console.warn, error: console.error };

beforeAll(() => {
  // Routes log a lot; keep the test output readable.
  console.log = () => {};
  console.warn = () => {};
  console.error = () => {};
});

afterAll(() => {
  console.log = realConsole.log;
  console.warn = realConsole.warn;
  console.error = realConsole.error;
  dbStandIn.handOver();
  dal.handOver();
});

describe("patient routes apply the chart access rule", () => {
  for (const c of cases) {
    describe(c.name, () => {
      test("signed out: 401", async () => {
        currentUser = null;
        touched = [];
        const r = await call(c, PATIENT);
        expect(r.status).toBe(401);
        expect(touched).toEqual([]);
      });

      test("doctor outside the specialty and team: refused, nothing read or written", async () => {
        currentUser = users.outsideDoctor;
        touched = [];
        recorded = [];
        const r = await call(c, PATIENT);
        expect(r.status).toBe(c.refused ?? 404);
        expect(touched).toEqual([]);
        expect(recorded).toEqual([]);
        if (c.refused === 403) {
          expect(r.body.chartAccess.reason).toBe("specialty-mismatch");
          expect(r.body.chartAccess.canLook).toBe(true);
          expect(r.body.patient).toEqual({ id: PATIENT, displayName: expect.any(String) });
        } else {
          expect(r.body.error).toBe("Patient Not Found");
        }
      });

      for (const who of ["teamDoctor", "nurse", "adminDoctor"] as const) {
        test(`${who}: gets past the check`, async () => {
          currentUser = users[who];
          touched = [];
          const r = await call(c, PATIENT);
          expect(r.status).not.toBe(401);
          if (c.doctorsOnly && who === "nurse") {
            expect(r.status).toBe(403);
            expect(r.body.reason).toBe("not-allowed");
            expect(touched.filter((t) => !t.startsWith("select:"))).toEqual([]);
            return;
          }
          expect(r.status).not.toBe(403);
          const passedGate = touched.length > 0 || r.body?.error !== "Patient Not Found";
          expect(passedGate).toBe(true);
        });
      }

      test("missing patient: 404 for an allowed user too", async () => {
        currentUser = users.nurse;
        touched = [];
        recorded = [];
        const r = await call(c, MISSING);
        expect(r.status).toBe(404);
        expect(recorded).toEqual([]);
      });

      test("an allowed call leaves one entry in the record of chart access", async () => {
        const expected = c.records ?? (c.method === "GET" || c.method === "HEAD" ? "open" : "change");
        for (const who of ["teamDoctor", "nurse", "adminDoctor"] as const) {
          if (c.doctorsOnly && who === "nurse") continue;
          currentUser = users[who];
          recorded = [];
          await call(c, PATIENT);
          expect(`${c.name} as ${who}: ${JSON.stringify(recorded)}`).toBe(
            `${c.name} as ${who}: ${JSON.stringify([
              { action: expected, source: "web", patientId: PATIENT, userId: users[who].userId },
            ])}`,
          );
        }
      });

      test("a 24-hour look lets its holder past the check, and only its holder", async () => {
        activeLooks = [
          { userId: users.outsideDoctor.userId, expiresAt: new Date(Date.now() + 3600_000) },
        ];
        try {
          currentUser = users.outsideDoctor;
          touched = [];
          const r = await call(c, PATIENT);
          expect(r.status).not.toBe(401);
          expect(r.body?.chartAccess?.reason).not.toBe("specialty-mismatch");
          const passedGate = touched.length > 0 || r.body?.error !== "Patient Not Found";
          expect(`${c.name}: ${passedGate}`).toBe(`${c.name}: true`);
          // Somebody else's look opens nothing for this doctor.
          activeLooks = [{ userId: users.teamDoctor.userId, expiresAt: new Date(Date.now() + 3600_000) }];
          touched = [];
          const other = await call(c, PATIENT);
          expect(other.status).toBe(c.refused ?? 404);
          expect(touched).toEqual([]);
        } finally {
          activeLooks = [];
        }
      });
    });
  }
});

describe("routes that stay open to a doctor outside the team", () => {
  test("joining the care team (take-case) is not refused by the rule", async () => {
    currentUser = users.outsideDoctor;
    touched = [];
    const r = await call(
      {
        name: "take-case",
        module: "@/app/api/patient/[id]/take-case/route",
        method: "POST",
        path: (p) => `/api/patient/${p}/take-case`,
        body: { role: "consulting" },
      },
      PATIENT,
    );
    expect(r.body?.error).not.toBe("Patient Not Found");
    expect(r.status).not.toBe(404);
    expect(touched).toContain("update:patient_care_team");
  });

  test("a dashboard edit (priority) on the chart PATCH is not refused", async () => {
    currentUser = users.outsideDoctor;
    touched = [];
    const r = await call(
      {
        name: "chart PATCH (dashboard)",
        module: "@/app/api/patient/[id]/route",
        method: "PATCH",
        path: (p) => `/api/patient/${p}`,
        body: { priority: "Urgent" },
      },
      PATIENT,
    );
    expect(r.body?.error).not.toBe("Patient Not Found");
  });

  // A dashboard edit stays open, but its answer carries only the row's fields
  // for a user who can't open the chart; the chart's team gets the record.
  const dashboardEdits: Case[] = [
    {
      name: "chart PATCH (dashboard)",
      module: "@/app/api/patient/[id]/route",
      method: "PATCH",
      path: (p) => `/api/patient/${p}`,
      body: { priority: "Urgent" },
    },
    {
      name: "triage PATCH",
      module: "@/app/api/patient/[id]/triage/route",
      method: "PATCH",
      path: (p) => `/api/patient/${p}/triage`,
      body: { specialty: "Cardiology" },
    },
  ];
  for (const c of dashboardEdits) {
    test(`${c.name}: a doctor outside the team gets only the row's fields`, async () => {
      currentUser = users.outsideDoctor;
      touched = [];
      recorded = [];
      const r = await call(c, PATIENT);
      expect(r.status).toBe(200);
      expect(touched).toContain("update:patients");
      // The chart stays closed to them, so the record of chart access gets nothing.
      expect(recorded).toEqual([]);
      expect(r.body.patient.id).toBe(PATIENT);
      expect(r.body.patient.priority).toBe("Urgent");
      for (const field of CHART_ONLY_FIELDS) expect(r.body.patient).not.toHaveProperty(field);
    });

    test(`${c.name}: the care-team doctor and the nurse get the record`, async () => {
      for (const who of ["teamDoctor", "nurse"] as const) {
        currentUser = users[who];
        touched = [];
        recorded = [];
        const r = await call(c, PATIENT);
        expect(r.status).toBe(200);
        expect(r.body.patient.allergies).toBe("Made-up allergy");
        expect(recorded.map((e) => e.action)).toEqual(["change"]);
      }
    });
  }

  test("a call from the phone (Bearer token) is recorded as from the phone", async () => {
    currentUser = users.teamDoctor;
    recorded = [];
    const mod = await import("@/app/api/patient/[id]/notes/doctor-notes/route");
    const { NextRequest } = await import("next/server");
    const req = new NextRequest(`${base}/api/patient/${PATIENT}/notes/doctor-notes`, {
      headers: { authorization: "Bearer made-up" },
    });
    await mod.GET(req, { params: Promise.resolve({ id: PATIENT }) });
    expect(recorded.map((e) => `${e.action}/${e.source}`)).toEqual(["open/phone"]);
  });

  test("the phone's DELETE of a patient the user can't open answers 404, not a delete", async () => {
    currentUser = users.outsideDoctor;
    touched = [];
    const r = await call(
      {
        name: "chart DELETE",
        module: "@/app/api/patient/[id]/route",
        method: "DELETE",
        path: (p) => `/api/patient/${p}`,
      },
      PATIENT,
    );
    expect(r.status).toBe(404);
    expect(touched).toEqual([]);
  });

  test("the chart DELETE of a missing patient keeps its idempotent 200", async () => {
    currentUser = users.nurse;
    touched = [];
    const r = await call(
      {
        name: "chart DELETE",
        module: "@/app/api/patient/[id]/route",
        method: "DELETE",
        path: (p) => `/api/patient/${p}`,
      },
      MISSING,
    );
    expect(r.status).toBe(200);
  });
});

describe("a patient's month names on the chart PATCH (PR-Q25)", () => {
  const save = (monthNames: unknown): Case => ({
    name: "chart PATCH (month names)",
    module: "@/app/api/patient/[id]/route",
    method: "PATCH",
    path: (p) => `/api/patient/${p}`,
    body: { monthNames },
  });

  for (const who of ["teamDoctor", "nurse", "adminDoctor"] as const) {
    test(`${who} (can open the chart) saves them, and puts them back to the default with null`, async () => {
      currentUser = users[who];
      for (const value of ["ar-levant", null]) {
        touched = [];
        const r = await call(save(value), PATIENT);
        expect(r.status).toBe(200);
        expect(touched).toContain("update:patients");
      }
    });
  }

  test("a value that is no set is refused with 400 before anything is written", async () => {
    currentUser = users.adminDoctor;
    for (const junk of ["levant", 7, { set: "ar" }]) {
      touched = [];
      const r = await call(save(junk), PATIENT);
      expect(r.status).toBe(400);
      expect(r.body.field).toBe("monthNames");
      expect(touched.filter((t) => !t.startsWith("select:"))).toEqual([]);
    }
  });

  test("a doctor outside the team is refused before the value is even read", async () => {
    currentUser = users.outsideDoctor;
    touched = [];
    const r = await call(save("levant"), PATIENT);
    expect(r.status).toBe(404);
    expect(touched).toEqual([]);
  });
});

describe("only admins delete a patient for good", () => {
  const chartDelete: Case = {
    name: "chart DELETE",
    module: "@/app/api/patient/[id]/route",
    method: "DELETE",
    path: (p) => `/api/patient/${p}`,
  };

  for (const who of ["nurse", "teamDoctor"] as const) {
    test(`${who} (can open the chart): 403 with a sentence, nothing deleted`, async () => {
      currentUser = users[who];
      touched = [];
      const r = await call(chartDelete, PATIENT);
      expect(r.status).toBe(403);
      expect(r.body.error).toBe(PATIENT_DELETE_REFUSED);
      expect(touched.filter((t) => !t.startsWith("select:"))).toEqual([]);
    });
  }

  test("an admin deletes the patient", async () => {
    currentUser = users.adminDoctor;
    touched = [];
    const r = await call(chartDelete, PATIENT);
    expect(r.status).toBe(200);
    expect(touched).toContain("delete:patients");
  });

  test("the rule: admins only unless leads are switched on", () => {
    expect(mayDeletePatient({ userId: "a", isAdmin: true })).toBe(true);
    expect(mayDeletePatient({ userId: "a", isAdmin: false }, ["a"])).toBe(false);
    expect(mayDeletePatient({ userId: "a", isAdmin: false }, ["a"], true)).toBe(true);
    expect(mayDeletePatient({ userId: "a", isAdmin: false }, [], true)).toBe(false);
  });

  describe("with \"Care team leads may delete patients\" switched on", () => {
    const setLeads = async (on: boolean | undefined) => {
      orgProfileRow = on === undefined ? undefined : { id: 1, leadsDeletePatients: on };
      (await import("@/lib/org/profile")).invalidateOrgProfile();
    };
    afterAll(() => setLeads(undefined));

    test("the lead (team doctor) deletes the patient", async () => {
      await setLeads(true);
      currentUser = users.teamDoctor;
      touched = [];
      const r = await call(chartDelete, PATIENT);
      expect(r.status).toBe(200);
      expect(touched).toContain("delete:patients");
    });

    test("a nurse who isn't the lead is still refused, with the sentence naming leads", async () => {
      await setLeads(true);
      currentUser = users.nurse;
      touched = [];
      const r = await call(chartDelete, PATIENT);
      expect(r.status).toBe(403);
      expect(r.body.error).toBe(PATIENT_DELETE_REFUSED_LEADS);
      expect(touched.filter((t) => !t.startsWith("select:"))).toEqual([]);
    });

    test("switched off again: the lead is refused", async () => {
      await setLeads(false);
      currentUser = users.teamDoctor;
      touched = [];
      const r = await call(chartDelete, PATIENT);
      expect(r.status).toBe(403);
      expect(r.body.error).toBe(PATIENT_DELETE_REFUSED);
    });
  });
});

describe("only triage, coordinators and admins change a patient's specialties", () => {
  // The fake patient's specialties are ["Cardiology"].
  const edits: Case[] = [
    {
      name: "chart PATCH",
      module: "@/app/api/patient/[id]/route",
      method: "PATCH",
      path: (p) => `/api/patient/${p}`,
      body: { specialties: ["Orthopedics"] },
    },
    {
      name: "triage PATCH (specialties)",
      module: "@/app/api/patient/[id]/triage/route",
      method: "PATCH",
      path: (p) => `/api/patient/${p}/triage`,
      body: { specialties: ["Orthopedics"] },
    },
    {
      name: "triage PATCH (specialty)",
      module: "@/app/api/patient/[id]/triage/route",
      method: "PATCH",
      path: (p) => `/api/patient/${p}/triage`,
      body: { specialty: "Orthopedics" },
    },
  ];
  for (const c of edits) {
    for (const who of ["teamDoctor", "outsideDoctor"] as const) {
      test(`${c.name}: ${who} is refused with 403 and nothing is written`, async () => {
        currentUser = users[who];
        touched = [];
        const r = await call(c, PATIENT);
        expect(r.status).toBe(403);
        expect(r.body.error).toContain("Only triage, coordinators and admins");
        expect(touched.filter((t) => !t.startsWith("select:"))).toEqual([]);
      });
    }
    for (const who of ["nurse", "adminDoctor"] as const) {
      test(`${c.name}: ${who} changes them`, async () => {
        currentUser = users[who];
        touched = [];
        const r = await call(c, PATIENT);
        expect(r.status).toBe(200);
        expect(touched).toContain("update:patients");
      });
    }
  }

  test("a coordinator changes them", async () => {
    currentUser = { ...users.nurse, accountType: "Coordinator" };
    touched = [];
    const r = await call(edits[1], PATIENT);
    expect(r.status).toBe(200);
  });

  test("a doctor sending the stored specialties back unchanged is not refused", async () => {
    currentUser = users.teamDoctor;
    touched = [];
    const r = await call({ ...edits[0], body: { specialties: ["Cardiology"], diagnosis: "x" } }, PATIENT);
    expect(r.status).toBe(200);
  });
});
