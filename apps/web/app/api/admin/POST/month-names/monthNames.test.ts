// Month names per form (/api/admin/{GET,POST}/month-names, open-prs board PR-Q20) with a
// stand-in database: only admins read or change them, a change merges into what is stored and
// stores only what differs from the defaults, wrong values are refused with nothing written, and
// forms learn the setting from the public profile.
//
// No database: "@/db" is a recorder that keeps the profile row in memory.

import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb, type RecordedWrite } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { CLINICIAN } from "@firstline/shared/user";
import { DEFAULT_FORM_MONTH_NAMES, DEFAULT_MONTH_NAME_SETTINGS } from "@firstline/shared/patient-utils";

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
  const mod = await import(`@/app/api/admin/${method}/month-names/route`);
  const req = new NextRequest(`http://localhost:3456/api/admin/${method}/month-names`, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { "content-type": "application/json" } }),
  });
  const res: Response = await mod[method](req);
  return { status: res.status, body: (await res.json()) as any };
}

const written = () =>
  fake.writes.filter((x) => x.table === "organization_profile").map((x) => x.values as Record<string, unknown>);

beforeEach(async () => {
  current = ADMIN;
  row = undefined;
  fake.reset();
  console.info = () => {};
  console.error = () => {};
  (await import("@/lib/org/profile")).invalidateOrgProfile();
});

describe("month names routes", () => {
  test("a fresh server answers today's names for every form", async () => {
    const r = await call("GET");
    expect(r.status).toBe(200);
    expect(r.body.settings).toEqual(DEFAULT_MONTH_NAME_SETTINGS);
  });

  test("an admin picks the Levantine names for the intake form; only that is stored", async () => {
    const r = await call("POST", { patient_intake: { arabic: "ar-levant" } });
    expect(r.status).toBe(200);
    expect(r.body.settings.patient_intake).toEqual({ show: "names", arabic: "ar-levant", farsi: "fa" });
    expect(r.body.settings.profile).toEqual(DEFAULT_FORM_MONTH_NAMES);
    const [values] = written();
    expect(values.monthNames).toEqual({ patient_intake: { arabic: "ar-levant" } });
    expect(values.updatedBy).toBe(ADMIN.userId);
    // Only the month names column is written, nothing else on the row.
    expect(Object.keys(values).filter((k) => k !== "id").sort()).toEqual(["monthNames", "updatedAt", "updatedBy"]);
  });

  test("a change keeps what other forms and choices already hold", async () => {
    row = { id: 1, monthNames: { patient_intake: { arabic: "ar-levant" }, profile: { show: "numbers" } } };
    const r = await call("POST", { patient_intake: { farsi: "fa-af" } });
    expect(r.status).toBe(200);
    expect(written()[0].monthNames).toEqual({
      patient_intake: { arabic: "ar-levant", farsi: "fa-af" },
      profile: { show: "numbers" },
    });
    expect(r.body.settings.profile.show).toBe("numbers");
  });

  test("the Maghreb names (PR-Q24) are accepted for Arabic", async () => {
    for (const arabic of ["ar-dz", "ar-ma"] as const) {
      fake.reset();
      row = { id: 1, monthNames: {} };
      (await import("@/lib/org/profile")).invalidateOrgProfile();
      const r = await call("POST", { patient_intake: { arabic } });
      expect(r.status).toBe(200);
      expect(r.body.settings.patient_intake).toEqual({ show: "names", arabic, farsi: "fa" });
      expect(written()[0].monthNames).toEqual({ patient_intake: { arabic } });
    }
  });

  test("going back to the defaults stores {}", async () => {
    row = { id: 1, monthNames: { rx_valid_till: { show: "numbers" } } };
    const r = await call("POST", { rx_valid_till: { show: "names" } });
    expect(r.status).toBe(200);
    expect(written()[0].monthNames).toEqual({});
    expect(r.body.settings).toEqual(DEFAULT_MONTH_NAME_SETTINGS);
  });

  test("wrong values are refused and nothing is written", async () => {
    for (const body of [
      {},
      null,
      { no_such_form: { show: "numbers" } },
      { profile: { show: "letters" } },
      { patient_intake: { arabic: "fa-af" } },
      { patient_intake: { arabic: "ar-tn" } },
      { patient_intake: { arabic: "ar-maghreb" } },
      { patient_intake: { arabic: "ar-levant" }, profile: { colour: "red" } },
    ]) {
      fake.reset();
      const r = await call("POST", body);
      expect(r.status).toBe(400);
      expect(fake.writes).toEqual([]);
    }
  });

  test("only admins read or change them", async () => {
    current = DOCTOR;
    expect((await call("GET")).status).toBe(403);
    expect((await call("POST", { profile: { show: "numbers" } })).status).toBe(403);
    current = null;
    // Signed out: 401 (the admin rule, lib/org/http.ts).
    expect((await call("GET")).status).toBe(401);
    expect((await call("POST", { profile: { show: "numbers" } })).status).toBe(401);
    expect(fake.writes).toEqual([]);
  });

  test("forms learn the setting from the public profile, junk dropped", async () => {
    const { getOrgProfile, invalidateOrgProfile, toPublicProfile } = await import("@/lib/org/profile");
    expect(toPublicProfile(await getOrgProfile()).monthNames).toEqual(DEFAULT_MONTH_NAME_SETTINGS);
    row = { id: 1, monthNames: { patient_intake: { arabic: "ar-levant", farsi: "nope" }, later_form: { show: "numbers" } } };
    invalidateOrgProfile();
    const pub = toPublicProfile(await getOrgProfile());
    expect(pub.monthNames?.patient_intake).toEqual({ show: "names", arabic: "ar-levant", farsi: "fa" });
    expect(Object.keys(pub.monthNames ?? {})).not.toContain("later_form");
  });
});
