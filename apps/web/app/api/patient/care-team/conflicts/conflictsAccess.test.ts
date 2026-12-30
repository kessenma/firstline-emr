// GET /api/patient/care-team/conflicts follows the same rule as sync
// (apps/powersync-server/config/sync-rules.yaml, `user_care_team` and `global`): admins and triage
// get every conflict (the admin section and the triage dashboard's count), anyone else only the
// open conflicts on patients whose care team they are on.
//
// No database: "@/db" is a recorder that answers each table from the rows below.

import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";

const P1 = "bbbbbbbb-0000-4000-8000-000000000001";
const P2 = "bbbbbbbb-0000-4000-8000-000000000002";

const ADMIN = {
  isAuth: true,
  userId: "aaaaaaaa-0000-4000-8000-0000000000a1",
  email: "admin@example.test",
  accountType: CLINICIAN,
  isAdmin: true,
  doctorSpecialty: [],
};
const NURSE = { ...ADMIN, userId: "aaaaaaaa-0000-4000-8000-0000000000b1", accountType: TRIAGE, isAdmin: false };
const DOCTOR = { ...ADMIN, userId: "aaaaaaaa-0000-4000-8000-0000000000d1", isAdmin: false };

const CONFLICTS = [
  { id: "c1", patientId: P1, conflictingUserIds: [], status: "unresolved", patientFirstName: "A" },
  { id: "c2", patientId: P2, conflictingUserIds: [], status: "unresolved", patientFirstName: "B" },
];

let current: unknown = ADMIN;
let careTeamOf: string[] = [];

const fake = routeDb({
  answer(table, params) {
    if (table === "patient_care_team") return careTeamOf.map((patientId) => ({ patientId }));
    if (table === "care_team_conflicts") {
      const named = CONFLICTS.filter((c) => params.includes(c.patientId));
      // A read filtered by patient gets those patients' rows; an unfiltered one gets all.
      const filtered = params.some((p) => p === P1 || p === P2);
      return (filtered ? named : CONFLICTS).map((c) => ({ ...c }));
    }
    return [];
  },
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => current);
mock.module("@/lib/dal", () => dal.module);

const realError = console.error;
afterAll(() => {
  console.error = realError;
  fake.handOver();
  dal.handOver();
});

async function list(status?: string) {
  const { NextRequest } = await import("next/server");
  const { GET } = await import("@/app/api/patient/care-team/conflicts/route");
  const qs = status ? `?status=${status}` : "";
  const res = await GET(new NextRequest(`http://localhost:3456/api/patient/care-team/conflicts${qs}`));
  const body = (await res.json()) as { conflicts?: { id: string }[] };
  return { status: res.status, ids: (body.conflicts ?? []).map((c) => c.id).sort() };
}

beforeEach(() => {
  current = ADMIN;
  careTeamOf = [];
  fake.reset();
  console.error = () => {};
});

describe("care team conflicts list", () => {
  test("no session: 401", async () => {
    current = null;
    expect((await list()).status).toBe(401);
  });

  test("an admin gets every conflict", async () => {
    expect(await list("unresolved")).toEqual({ status: 200, ids: ["c1", "c2"] });
  });

  test("triage gets every conflict (the dashboard's count)", async () => {
    current = NURSE;
    expect(await list("unresolved")).toEqual({ status: 200, ids: ["c1", "c2"] });
  });

  test("a doctor gets only the conflicts on patients whose care team they are on", async () => {
    current = DOCTOR;
    careTeamOf = [P1];
    expect(await list("unresolved")).toEqual({ status: 200, ids: ["c1"] });
    const conflictReads = fake.reads.filter((r) => r.table === "care_team_conflicts");
    expect(conflictReads.length).toBe(1);
    expect(conflictReads[0].params).toContain(P1);
    expect(conflictReads[0].params).not.toContain(P2);
  });

  test("a doctor on no care team gets none, and the conflicts table is not read", async () => {
    current = DOCTOR;
    expect(await list()).toEqual({ status: 200, ids: [] });
    expect(fake.reads.some((r) => r.table === "care_team_conflicts")).toBe(false);
  });

  test("a doctor gets only open conflicts, as sync gives them", async () => {
    current = DOCTOR;
    careTeamOf = [P1];
    expect(await list("resolved")).toEqual({ status: 200, ids: [] });
  });
});
