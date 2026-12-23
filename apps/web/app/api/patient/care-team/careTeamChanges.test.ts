// Route tests for care team changes (lib/patient/careTeamChanges.ts).
//
// Anyone signed in may put themselves on a care team and change or leave their
// own row; adding someone else, or changing or removing someone else's row, is
// for the patient's lead and admins. Settling which lead stays is for admins
// and the leads. No database: "@/db" is a recorder, "@/lib/dal" a fixed session.

import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { CLINICIAN } from "@firstline/shared/user";

const PATIENT = "11111111-1111-4111-8111-111111111111";
const OTHER_PATIENT = "44444444-4444-4444-8444-444444444444";
const LEAD_ROW = "55555555-5555-4555-8555-555555555551";
const MEMBER_ROW = "55555555-5555-4555-8555-555555555552";
const CONFLICT = "66666666-6666-4666-8666-666666666666";

const people = {
  lead: { isAuth: true, userId: "aaaaaaaa-0000-4000-8000-000000000001", email: "lead@example.test", accountType: CLINICIAN, isAdmin: false, doctorSpecialty: ["Cardiology"] },
  member: { isAuth: true, userId: "aaaaaaaa-0000-4000-8000-000000000002", email: "member@example.test", accountType: CLINICIAN, isAdmin: false, doctorSpecialty: ["Cardiology"] },
  nurse: { isAuth: true, userId: "aaaaaaaa-0000-4000-8000-000000000003", email: "nurse@example.test", accountType: "Triage", isAdmin: false, doctorSpecialty: [] },
  admin: { isAuth: true, userId: "aaaaaaaa-0000-4000-8000-000000000004", email: "admin@example.test", accountType: "Triage", isAdmin: true, doctorSpecialty: [] },
};

const rows = [
  { id: LEAD_ROW, patientId: PATIENT, userId: people.lead.userId, role: "surgeon", isLead: true, removedAt: null },
  { id: MEMBER_ROW, patientId: PATIENT, userId: people.member.userId, role: "consulting", isLead: false, removedAt: null },
];

let current: unknown = null;
const fake = routeDb({
  answer(table, params) {
    if (table === "patients") {
      return params.includes(PATIENT)
        ? [{ specialties: ["Cardiology"], careTeam: [], firstName: "Testa", lastName: "Patientson" }]
        : [];
    }
    if (table === "patient_care_team") {
      const byId = rows.filter((r) => params.includes(r.id));
      if (byId.length) return byId;
      if (!params.includes(PATIENT)) return [];
      // The leads' query filters on is_lead = true.
      if (params.includes(true)) return rows.filter((r) => r.isLead);
      const user = rows.find((r) => params.includes(r.userId));
      if (user) return [user];
      return rows;
    }
    if (table === "care_team_conflicts") {
      return params.includes(CONFLICT)
        ? [{ id: CONFLICT, patientId: PATIENT, status: "unresolved", conflictingUserIds: [people.lead.userId] }]
        : [];
    }
    return [];
  },
  answerWrite: (w) => (w.table === "patient_care_team" ? [{ ...rows[0], ...(w.values as object) }] : []),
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

async function call(method: string, url: string, body?: unknown, module = "@/app/api/patient/care-team/route") {
  const mod = await import(module);
  const { NextRequest } = await import("next/server");
  const req = new NextRequest(`http://localhost:3456${url}`, {
    method,
    headers: body !== undefined ? { "content-type": "application/json" } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const res: Response = await mod[method](req);
  return { status: res.status, body: await res.json().catch(() => null) };
}

const careTeamWrites = () => fake.writes.filter((w) => w.table === "patient_care_team");

describe("care team POST", () => {
  test("anyone joins themselves (the phone's join sheet)", async () => {
    current = people.nurse;
    fake.reset();
    const r = await call("POST", "/api/patient/care-team", { patientId: PATIENT, userId: people.nurse.userId, role: "triage" });
    expect(r.status).toBe(200);
    expect(careTeamWrites().length).toBeGreaterThan(0);
  });

  test("a member who isn't lead can't add someone else: 403, nothing written", async () => {
    current = people.member;
    fake.reset();
    const r = await call("POST", "/api/patient/care-team", { patientId: PATIENT, userId: people.nurse.userId, role: "triage", isLead: true });
    expect(r.status).toBe(403);
    expect(r.body.error).toContain("lead or an admin");
    expect(fake.writes).toEqual([]);
  });

  for (const who of ["lead", "admin"] as const) {
    test(`the ${who} adds someone else`, async () => {
      current = people[who];
      fake.reset();
      const r = await call("POST", "/api/patient/care-team", { patientId: PATIENT, userId: people.nurse.userId, role: "triage" });
      expect(r.status).toBe(200);
      expect(careTeamWrites().length).toBeGreaterThan(0);
    });
  }

  test("an unknown patient: 404", async () => {
    current = people.nurse;
    fake.reset();
    const r = await call("POST", "/api/patient/care-team", { patientId: OTHER_PATIENT, userId: people.nurse.userId, role: "triage" });
    expect(r.status).toBe(404);
    expect(fake.writes).toEqual([]);
  });
});

describe("care team PATCH and DELETE", () => {
  test("a member yields or leaves their own row", async () => {
    current = people.member;
    fake.reset();
    expect((await call("PATCH", "/api/patient/care-team", { id: MEMBER_ROW, isLead: false })).status).toBe(200);
    expect((await call("DELETE", `/api/patient/care-team?id=${MEMBER_ROW}`)).status).toBe(200);
  });

  test("a member can't demote or remove the lead: 403, nothing written", async () => {
    current = people.member;
    fake.reset();
    const patch = await call("PATCH", "/api/patient/care-team", { id: LEAD_ROW, isLead: false });
    const del = await call("DELETE", `/api/patient/care-team?id=${LEAD_ROW}`);
    expect([patch.status, del.status]).toEqual([403, 403]);
    expect(fake.writes).toEqual([]);
  });

  test("someone outside the team can't change a row: 403", async () => {
    current = people.nurse;
    fake.reset();
    expect((await call("DELETE", `/api/patient/care-team?id=${MEMBER_ROW}`)).status).toBe(403);
    expect(fake.writes).toEqual([]);
  });

  for (const who of ["lead", "admin"] as const) {
    test(`the ${who} changes and removes someone else's row`, async () => {
      current = people[who];
      fake.reset();
      expect((await call("PATCH", "/api/patient/care-team", { id: MEMBER_ROW, role: "surgeon" })).status).toBe(200);
      expect((await call("DELETE", `/api/patient/care-team?id=${MEMBER_ROW}`)).status).toBe(200);
      expect(careTeamWrites().length).toBe(2);
    });
  }

  test("a row named with another patient's id: 404", async () => {
    current = people.admin;
    fake.reset();
    const r = await call("PATCH", "/api/patient/care-team", { id: MEMBER_ROW, patientId: OTHER_PATIENT, role: "x" });
    expect(r.status).toBe(404);
    expect(fake.writes).toEqual([]);
  });

  test("an unknown row: 404", async () => {
    current = people.admin;
    fake.reset();
    const r = await call("DELETE", "/api/patient/care-team?id=77777777-7777-4777-8777-777777777777");
    expect(r.status).toBe(404);
  });
});

describe("settling who leads", () => {
  const resolve = (who: keyof typeof people) => {
    current = people[who];
    fake.reset();
    return call(
      "POST",
      "/api/patient/care-team/resolve-conflict",
      { conflictId: CONFLICT, winnerUserId: people.lead.userId },
      "@/app/api/patient/care-team/resolve-conflict/route",
    );
  };

  test("a member who isn't lead: 403, nothing written", async () => {
    const r = await resolve("member");
    expect(r.status).toBe(403);
    expect(fake.writes).toEqual([]);
  });

  for (const who of ["lead", "admin"] as const) {
    test(`the ${who} settles it`, async () => {
      const r = await resolve(who);
      expect(r.status).toBe(200);
      expect(fake.writes.some((w) => w.table === "care_team_conflicts")).toBe(true);
    });
  }
});
