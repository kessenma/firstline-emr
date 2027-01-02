// Admin Privacy Settings (/api/admin/{GET,POST}/privacy-settings) with a
// stand-in database: only admins read or change them, a change stores only the
// keys sent on the organisation profile row, wrong values are refused, and the
// phone learns `blockScreenshots` from the public profile.
//
// No database: "@/db" is a recorder that keeps the profile row in memory.

import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb, type RecordedWrite } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { CLINICIAN } from "@firstline/shared/user";

const ADMIN = { isAuth: true, userId: "aaaaaaaa-0000-4000-8000-0000000000a1", email: "admin@example.test", accountType: "Triage", isAdmin: true, doctorSpecialty: [] };
const DOCTOR = { ...ADMIN, userId: "aaaaaaaa-0000-4000-8000-0000000000d1", email: "doctor@example.test", accountType: CLINICIAN, isAdmin: false };

let current: unknown = ADMIN;
let row: Record<string, unknown> | undefined;

const fake = routeDb({
  answer(table) {
    if (table === "query:organizationProfile") return row ? [{ ...row }] : [];
    return [];
  },
  answerWrite(w: RecordedWrite) {
    // The upsert of the single profile row: keep what was written.
    if (w.table === "organization_profile" && w.op === "insert") {
      const { id: _id, ...values } = w.values as Record<string, unknown>;
      row = { id: 1, ...(row ?? {}), ...values };
    }
    return [];
  },
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => current);
mock.module("@/lib/dal", () => dal.module);

const realConsole = { info: console.info, error: console.error };
afterAll(() => {
  Object.assign(console, realConsole);
  fake.handOver();
  dal.handOver();
});

async function call(method: "GET" | "POST", body?: unknown) {
  const { NextRequest } = await import("next/server");
  const mod = await import(`@/app/api/admin/${method}/privacy-settings/route`);
  const req = new NextRequest(`http://localhost:3456/api/admin/${method}/privacy-settings`, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { "content-type": "application/json" } }),
  });
  const res: Response = await mod[method](req);
  return { status: res.status, body: (await res.json()) as any };
}

beforeEach(async () => {
  current = ADMIN;
  row = undefined;
  fake.reset();
  console.info = () => {};
  console.error = () => {};
  (await import("@/lib/org/profile")).invalidateOrgProfile();
});

describe("privacy settings routes", () => {
  test("a fresh server answers the defaults", async () => {
    const r = await call("GET");
    expect(r.status).toBe(200);
    expect(r.body.settings).toEqual({ pushDetailLevel: "minimal", blockScreenshots: true, leadsDeletePatients: false });
  });

  test("an admin changes one setting; the others stay", async () => {
    row = { id: 1, pushDetailLevel: "full", blockScreenshots: true, leadsDeletePatients: false };
    const r = await call("POST", { blockScreenshots: false });
    expect(r.status).toBe(200);
    expect(r.body.settings).toEqual({ pushDetailLevel: "full", blockScreenshots: false, leadsDeletePatients: false });
    const [w] = fake.writes.filter((x) => x.table === "organization_profile");
    const values = w.values as Record<string, unknown>;
    expect(values.blockScreenshots).toBe(false);
    expect("pushDetailLevel" in values).toBe(false);
    expect(values.updatedBy).toBe(ADMIN.userId);
  });

  test("leads may delete, and push detail, are saved too", async () => {
    const r = await call("POST", { leadsDeletePatients: true, pushDetailLevel: "standard" });
    expect(r.status).toBe(200);
    expect(r.body.settings.leadsDeletePatients).toBe(true);
    expect(r.body.settings.pushDetailLevel).toBe("standard");
  });

  test("wrong values are refused and nothing is written", async () => {
    for (const body of [{ pushDetailLevel: "everything" }, { blockScreenshots: "off" }, {}, null]) {
      fake.reset();
      const r = await call("POST", body);
      expect(r.status).toBe(400);
      expect(fake.writes).toEqual([]);
    }
  });

  test("only admins read or change them", async () => {
    current = DOCTOR;
    expect((await call("GET")).status).toBe(403);
    expect((await call("POST", { blockScreenshots: false })).status).toBe(403);
    current = null;
    // Signed out: 401 (the admin rule, lib/org/http.ts).
    expect((await call("GET")).status).toBe(401);
    expect(fake.writes).toEqual([]);
  });

  test("the public profile tells phones whether to block screenshots", async () => {
    const { getOrgProfile, toPublicProfile } = await import("@/lib/org/profile");
    expect(toPublicProfile(await getOrgProfile()).blockScreenshots).toBe(true);
    row = { id: 1, blockScreenshots: false, leadsDeletePatients: true, pushDetailLevel: "full" };
    (await import("@/lib/org/profile")).invalidateOrgProfile();
    const pub = toPublicProfile(await getOrgProfile()) as unknown as Record<string, unknown>;
    expect(pub.blockScreenshots).toBe(false);
    // The other two stay server-side.
    expect("leadsDeletePatients" in pub).toBe(false);
    expect("pushDetailLevel" in pub).toBe(false);
  });
});
