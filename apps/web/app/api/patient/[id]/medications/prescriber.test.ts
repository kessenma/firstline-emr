// Route tests for who prescribes and who is named as prescriber
// (canPrescribe in @firstline/shared/medications, lib/rx/prescriber.ts).
//
// Doctors write and send prescriptions; the prescriber stored is always the
// signed-in person, whatever the body says. Medicine requests stay open to
// triage, with the requester taken from the session too.

import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { canPrescribe, PRESCRIBING_REFUSED_MESSAGE } from "@firstline/shared/medications";
import { CLINICIAN } from "@firstline/shared/user";

const PATIENT = "11111111-1111-4111-8111-111111111111";
const RX = "33333333-3333-4333-8333-333333333333";
const FORGED = "99999999-9999-4999-8999-999999999999";

const people = {
  doctor: { isAuth: true, userId: "aaaaaaaa-0000-4000-8000-000000000001", email: "doctor@example.test", accountType: CLINICIAN, isAdmin: false, doctorSpecialty: ["Cardiology"] },
  nurse: { isAuth: true, userId: "aaaaaaaa-0000-4000-8000-000000000002", email: "nurse@example.test", accountType: "Triage", isAdmin: false, doctorSpecialty: [] },
  triageAdmin: { isAuth: true, userId: "aaaaaaaa-0000-4000-8000-000000000003", email: "admin@example.test", accountType: "Triage", isAdmin: true, doctorSpecialty: [] },
};
const names: Record<string, { firstName: string; lastName: string; email: string }> = {
  [people.doctor.userId]: { firstName: "Dana", lastName: "Doctor", email: "doctor@example.test" },
  [people.nurse.userId]: { firstName: "Nora", lastName: "Nurse", email: "nurse@example.test" },
};

let current: unknown = null;
const fake = routeDb({
  answer(table, params) {
    if (table === "patients") {
      return params.includes(PATIENT)
        ? [{ id: PATIENT, specialties: ["Cardiology"], careTeam: [], firstName: "Testa", lastName: "Patientson", telegramChatId: null }]
        : [];
    }
    if (table === "users") {
      const id = Object.keys(names).find((k) => params.includes(k));
      return id ? [names[id]] : [];
    }
    if (table === "rx_orders") {
      return params.includes(RX) ? [{ id: RX, patientId: PATIENT, patientRxUrl: "https://x.test/rx", cancelledAt: null }] : [];
    }
    return [];
  },
  answerWrite: (w) => (w.op === "insert" ? [{ id: RX, ...(w.values as object), orderDate: new Date(0) }] : []),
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

async function call(module: string, url: string, body: unknown, params: Record<string, string>) {
  const mod = await import(module);
  const { NextRequest } = await import("next/server");
  const req = new NextRequest(`http://localhost:3456${url}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const res: Response = await mod.POST(req, { params: Promise.resolve(params) });
  return { status: res.status, body: await res.json().catch(() => null) };
}

const forgedPrescriber = { prescribingDr: "Someone Else", drEmail: "else@example.test", drId: FORGED };
const rxBody = {
  doctorSpecialty: "Cardiology",
  // A day ahead: a date already over is refused (PR-Q3).
  validTill: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
  city: "Made-up City",
  prescriptions: [{ diagnosis: "x", medication: "Made-up medicine", dosage: "1", frequency: "daily" }],
  ...forgedPrescriber,
};
const rxPost = () =>
  call("@/app/api/patient/[id]/medications/rx-order/route", `/api/patient/${PATIENT}/medications/rx-order`, rxBody, { id: PATIENT });
const rxSend = () =>
  call(
    "@/app/api/patient/[id]/medications/rx-order/[rxOrderId]/send-to-patient/route",
    `/api/patient/${PATIENT}/medications/rx-order/${RX}/send-to-patient`,
    {},
    { id: PATIENT, rxOrderId: RX },
  );
const inserted = (table: string) =>
  fake.writes.filter((w) => w.op === "insert" && w.table === table).map((w) => w.values as Record<string, unknown>);

describe("prescriptions (rx orders)", () => {
  for (const who of ["nurse", "triageAdmin"] as const) {
    test(`${who}: creating answers 403 not-allowed, nothing written`, async () => {
      current = people[who];
      fake.reset();
      const r = await rxPost();
      expect(r.status).toBe(403);
      expect(r.body).toEqual({ error: PRESCRIBING_REFUSED_MESSAGE, reason: "not-allowed" });
      expect(fake.writes).toEqual([]);
    });

    test(`${who}: sending answers 403 not-allowed`, async () => {
      current = people[who];
      fake.reset();
      const r = await rxSend();
      expect(r.status).toBe(403);
      expect(r.body.reason).toBe("not-allowed");
      expect(fake.writes).toEqual([]);
    });
  }

  test("a doctor's prescription names the doctor, not the forged prescriber", async () => {
    current = people.doctor;
    fake.reset();
    const r = await rxPost();
    expect(r.status).toBe(201);
    const [row] = inserted("rx_orders");
    expect(row.drId).toBe(people.doctor.userId);
    expect(row.prescribingDr).toBe("Dana Doctor");
    expect(row.drEmail).toBe("doctor@example.test");
  });

  test("the rule: doctors only", () => {
    expect(canPrescribe({ accountType: CLINICIAN })).toBe(true);
    expect(canPrescribe({ accountType: "Triage" })).toBe(false);
    expect(canPrescribe(null)).toBe(false);
  });
});

describe("medicine requests (med orders)", () => {
  test("triage still asks for medicines, named as themselves", async () => {
    current = people.nurse;
    fake.reset();
    const r = await call(
      "@/app/api/patient/[id]/medications/med-order/route",
      `/api/patient/${PATIENT}/medications/med-order`,
      {
        doctorSpecialty: "Cardiology",
        patientName: "Testa Patientson",
        patientPhone: "000",
        patientCity: "Made-up City",
        patientCountry: "Made-up Country",
        medications: [{ diagnosis: "x", medication: "y", dosage: "1", frequency: "daily", quantity: "1" }],
        ...forgedPrescriber,
      },
      { id: PATIENT },
    );
    expect(r.status).toBe(201);
    const [row] = inserted("med_orders");
    expect(row.drId).toBe(people.nurse.userId);
    expect(row.prescribingDr).toBe("Nora Nurse");
    expect(row.drEmail).toBe("nurse@example.test");
  });
});
