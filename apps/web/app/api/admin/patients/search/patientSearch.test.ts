// Clear test data search (GET /api/admin/patients/search): the patient type filter is read,
// and rows carry their real type. MedEvac records have their own table no longer (migration
// 0010 removed med_evac_patients), so every patient is a regular one: patientType=medevac
// finds nobody, regular or all finds the patients, anything else is a 400.
import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as schemaModule from "@/db/schema";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";

const ADMIN = {
  isAuth: true,
  userId: "aaaaaaaa-0000-4000-8000-0000000000a1",
  email: "admin@example.test",
  firstName: "Ada",
  lastName: "Admin",
  accountType: "Triage",
  isAdmin: true,
  doctorSpecialty: [],
};
const PATIENT = "cccccccc-0000-4000-8000-000000000001";

const fake = routeDb({
  answer(table) {
    return table === "patients"
      ? [{ id: PATIENT, firstName: "Test", lastName: "Patient", type: "regular", createdAt: "2026-12-01T00:00:00.000Z" }]
      : [];
  },
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => ADMIN);
mock.module("@/lib/dal", () => dal.module);

const realError = console.error;
beforeEach(() => {
  fake.reset();
  console.error = () => {};
});
afterAll(() => {
  console.error = realError;
  fake.handOver();
  dal.handOver();
});

async function get(query: string) {
  const { NextRequest } = await import("next/server");
  const mod = await import("@/app/api/admin/patients/search/route");
  const res: Response = await mod.GET(
    new NextRequest(`http://localhost:3456/api/admin/patients/search?${query}`),
  );
  return { status: res.status, body: (await res.json()) as { patients?: { type: string }[]; error?: string } };
}

describe("patients search, patient type", () => {
  test("medevac finds nobody, without asking the database", async () => {
    const { status, body } = await get("type=recent&patientType=medevac");
    expect(status).toBe(200);
    expect(body.patients).toEqual([]);
    expect(fake.reads).toEqual([]);
  });

  test.each(["regular", "all", ""])("patientType=%s lists regular patients", async (pt) => {
    const { status, body } = await get(`type=recent&patientType=${pt}`);
    expect(status).toBe(200);
    expect(body.patients?.map((p) => p.type)).toEqual(["regular"]);
  });

  test("no patientType at all (the data-exchange picker) lists patients as before", async () => {
    const { status, body } = await get("type=name&firstName=Test");
    expect(status).toBe(200);
    expect(body.patients).toHaveLength(1);
  });

  test("an unknown patient type is a 400", async () => {
    const { status } = await get("type=recent&patientType=vip");
    expect(status).toBe(400);
    expect(fake.reads).toEqual([]);
  });

  test("an ID search with text that is not an id finds nobody (no database error)", async () => {
    const { status, body } = await get("type=id&query=not-an-id");
    expect(status).toBe(200);
    expect(body.patients).toEqual([]);
    expect(fake.reads).toEqual([]);
  });
});

describe("the Clear test data screen", () => {
  test("no longer offers a MedEvac filter that can never match", () => {
    const dir = join(import.meta.dir, "../../../../../components/adminDashboard/sections/delete-patients");
    const view = readFileSync(join(dir, "ClearTestDataView.tsx"), "utf8");
    expect(view).not.toContain("MedEvac Patients");
  });
});
