// Saving a prescription needs a valid-till date (Q17).
//
// Without one the route used to store the moment of writing as the valid-till, so the
// prescription was out of date as soon as it was saved. Both forms (web and phone) always send
// a date; a request without one, or with something that is not a date, is now refused with 400
// and one plain sentence, and nothing is written.

import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { VALID_TILL_REQUIRED_MESSAGE } from "@firstline/shared/medications";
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
    const validTill = "2027-01-10T05:00:00.000Z";
    const r = await save({ ...base, validTill });
    expect(r.status).toBe(201);
    const [row] = rxRows();
    expect((row.values as { validTill: Date }).validTill.toISOString()).toBe(validTill);
  });
});
