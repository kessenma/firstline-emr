// POST /api/admin/POST/patient-intake saves the admin's choice of message mode next to the two
// messages, so the editor shows it after a reload. The Telegram bot sends the stored intake
// message of the newest row (app/api/telegram-thread/new-thread/route.ts); the route updates that
// same row.
//
// No database: "@/db" is a recorder that keeps the intake row in memory.

import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb, type RecordedWrite } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { CLINICIAN } from "@firstline/shared/user";

const ADMIN = {
  isAuth: true,
  userId: "aaaaaaaa-0000-4000-8000-0000000000a1",
  email: "admin@example.test",
  accountType: CLINICIAN,
  isAdmin: true,
  doctorSpecialty: [],
};
const ROW_ID = "cccccccc-0000-4000-8000-000000000001";

let current: unknown = ADMIN;
let row: Record<string, unknown> | undefined;

const fake = routeDb({
  answer(table) {
    if (table === "patient_intakes") return row ? [{ ...row }] : [];
    return [];
  },
  answerWrite(w: RecordedWrite) {
    if (w.table !== "patient_intakes") return [];
    if (w.op === "insert") row = { id: ROW_ID, mode: "default", ...(w.values as object) };
    if (w.op === "update") row = { ...row, ...(w.values as object) };
    return [{ ...row }];
  },
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => current);
mock.module("@/lib/dal", () => dal.module);

const realConsole = { log: console.log, error: console.error };
afterAll(() => {
  Object.assign(console, realConsole);
  fake.handOver();
  dal.handOver();
});

beforeEach(() => {
  current = ADMIN;
  row = undefined;
  fake.reset();
  console.log = () => {};
  console.error = () => {};
});

async function save(body: unknown) {
  const { NextRequest } = await import("next/server");
  const { POST } = await import("@/app/api/admin/POST/patient-intake/route");
  const res = await POST(
    new NextRequest("http://localhost:3456/api/admin/POST/patient-intake", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "content-type": "application/json" },
    }),
  );
  return { status: res.status, body: (await res.json()) as any };
}

const writes = () => fake.writes.filter((w) => w.table === "patient_intakes");

describe("patient intake save", () => {
  test("a non-admin is refused and nothing is written", async () => {
    current = { ...ADMIN, isAdmin: false };
    expect((await save({ intakeMessage: "Hi", mode: "custom" })).status).toBe(403);
    expect(writes()).toEqual([]);
  });

  test("the first save stores the mode with the messages", async () => {
    const r = await save({ intakeMessage: "Hello from the clinic", confirmationMessage: "Thanks", mode: "custom" });
    expect(r.status).toBe(200);
    expect(writes()[0].op).toBe("insert");
    expect(writes()[0].values).toMatchObject({ intakeMessage: "Hello from the clinic", mode: "custom" });
    expect(r.body.patientIntake.mode).toBe("custom");
  });

  test("a later save changes the mode of the stored row", async () => {
    row = { id: ROW_ID, intakeMessage: "Old", confirmationMessage: "", mode: "default" };
    const r = await save({ intakeMessage: "New words", confirmationMessage: "", mode: "custom" });
    expect(r.status).toBe(200);
    expect(writes()[0].op).toBe("update");
    expect(writes()[0].params).toContain(ROW_ID);
    expect(writes()[0].values).toMatchObject({ intakeMessage: "New words", mode: "custom" });
    expect(row?.mode).toBe("custom");
  });

  test("a save without a mode (the phone's) leaves the stored mode alone", async () => {
    row = { id: ROW_ID, intakeMessage: "Old", confirmationMessage: "", mode: "custom" };
    const r = await save({ intakeMessage: "From the phone", confirmationMessage: "" });
    expect(r.status).toBe(200);
    expect(writes()[0].values).not.toHaveProperty("mode");
    expect(row?.mode).toBe("custom");
  });

  test("an unknown mode is refused with 400 and nothing is written", async () => {
    const r = await save({ intakeMessage: "Hi", mode: "sometimes" });
    expect(r.status).toBe(400);
    expect(writes()).toEqual([]);
  });
});
