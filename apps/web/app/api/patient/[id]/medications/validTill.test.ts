// Saving a prescription needs a valid-till date (Q17).
//
// Without one the route used to store the moment of writing as the valid-till, so the
// prescription was out of date as soon as it was saved. Both forms (web and phone) always send
// a date; a request without one, or with something that is not a date, is now refused with 400
// and one plain sentence, and nothing is written.
//
// A date already over is refused as well (PR-Q3), by the pharmacy's rule (validity.ts: the
// stored moment plus 24 hours), so today, sent as the prescriber's local midnight, is accepted
// in every time zone. The phone sends now + 30 days and is not touched.

import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { VALID_TILL_PAST_MESSAGE, VALID_TILL_REQUIRED_MESSAGE } from "@firstline/shared/medications";
import { CLINICIAN } from "@firstline/shared/user";

const PATIENT = "11111111-1111-4111-8111-111111111112";
const RX = "33333333-3333-4333-8333-333333333334";

const doctor = {
  isAuth: true,
  userId: "aaaaaaaa-0000-4000-8000-000000000011",
  email: "doctor@example.test",
  accountType: CLINICIAN,
  isAdmin: false,
  doctorSpecialty: ["Cardiology"],
};

const fake = routeDb({
  answer(table, params) {
    if (table === "patients") {
      return params.includes(PATIENT)
        ? [{ id: PATIENT, specialties: ["Cardiology"], careTeam: [], firstName: "Testa", lastName: "Patientson", telegramChatId: null }]
        : [];
    }
    if (table === "users") {
      return params.includes(doctor.userId) ? [{ firstName: "Dana", lastName: "Example", email: doctor.email }] : [];
    }
    return [];
  },
  answerWrite: (w) => (w.op === "insert" ? [{ id: RX, ...(w.values as object), orderDate: new Date(0) }] : []),
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => doctor);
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

async function save(body: Record<string, unknown>) {
  const mod = await import("@/app/api/patient/[id]/medications/rx-order/route");
  const { NextRequest } = await import("next/server");
  const req = new NextRequest(`http://localhost:3456/api/patient/${PATIENT}/medications/rx-order`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const res: Response = await mod.POST(req, { params: Promise.resolve({ id: PATIENT }) });
  return { status: res.status, body: await res.json().catch(() => null) };
}

const base = {
  doctorSpecialty: "Cardiology",
  city: "Made-up City",
  prescriptions: [{ diagnosis: "x", medication: "Made-up medicine", dosage: "1", frequency: "daily" }],
};
const rxRows = () => fake.writes.filter((w) => w.op === "insert" && w.table === "rx_orders");

describe("saving a prescription without a valid-till date", () => {
  const cases: [string, Record<string, unknown>][] = [
    ["no validTill at all", { ...base }],
    ["validTill null", { ...base, validTill: null }],
    ["validTill empty", { ...base, validTill: "" }],
    ["validTill not a date", { ...base, validTill: "next month" }],
    // new Date read these: "1" as 1 January 2001, "2030-02-30" as 2 March.
    ["validTill \"1\"", { ...base, validTill: "1" }],
    ["validTill a day that does not exist", { ...base, validTill: "2030-02-30" }],
    ["validTill not ISO", { ...base, validTill: "12/31/2030" }],
    ["validTill a number", { ...base, validTill: 1 }],
  ];
  for (const [name, body] of cases) {
    test(`${name}: 400 with the plain sentence, nothing written`, async () => {
      fake.reset();
      const r = await save(body);
      expect(r.status).toBe(400);
      expect(r.body).toEqual({ error: VALID_TILL_REQUIRED_MESSAGE, reason: "valid-till-required" });
      expect(fake.writes).toEqual([]);
    });
  }

  test("the sentence does not name encounterId (the phone reads that word as a missing visit)", () => {
    expect(VALID_TILL_REQUIRED_MESSAGE).not.toMatch(/encounterId/i);
  });
});

describe("saving a prescription with a valid-till date", () => {
  test("stores the date it was sent, as before", async () => {
    fake.reset();
    const validTill = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(); // as the phone sends
    const r = await save({ ...base, validTill });
    expect(r.status).toBe(201);
    const [row] = rxRows();
    expect((row.values as { validTill: Date }).validTill.toISOString()).toBe(validTill);
  });
});

describe("saving a prescription whose valid-till date is already over (PR-Q3)", () => {
  const realTz = process.env.TZ;
  afterAll(() => {
    if (realTz === undefined) delete process.env.TZ;
    else process.env.TZ = realTz;
  });
  /** What the web form sends for a picked day: that day at the prescriber's local midnight. */
  const pickedDay = (daysFromToday: number) => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysFromToday).toISOString();
  };

  for (const tz of ["UTC", "Asia/Kabul", "Pacific/Kiritimati", "Pacific/Honolulu"]) {
    test(`${tz}: today is accepted`, async () => {
      process.env.TZ = tz;
      fake.reset();
      const validTill = pickedDay(0);
      const r = await save({ ...base, validTill });
      expect(r.status).toBe(201);
      expect((rxRows()[0].values as { validTill: Date }).validTill.toISOString()).toBe(validTill);
    });

    test(`${tz}: yesterday is refused with 400 and the plain sentence, nothing written`, async () => {
      process.env.TZ = tz;
      fake.reset();
      const r = await save({ ...base, validTill: pickedDay(-1) });
      expect(r.status).toBe(400);
      expect(r.body).toEqual({ error: VALID_TILL_PAST_MESSAGE, reason: "valid-till-past" });
      expect(fake.writes).toEqual([]);
    });
  }

  test("a date long past is refused the same way", async () => {
    fake.reset();
    const r = await save({ ...base, validTill: "2001-01-01" });
    expect(r.status).toBe(400);
    expect(r.body).toEqual({ error: VALID_TILL_PAST_MESSAGE, reason: "valid-till-past" });
    expect(fake.writes).toEqual([]);
  });

  test("the sentence does not name encounterId (the phone reads that word as a missing visit)", () => {
    expect(VALID_TILL_PAST_MESSAGE).not.toMatch(/encounterId/i);
  });
});
