// GET /api/admin/get-medical-license names the licence holder, not the admin asking: the licence
// modal's title and download file names come from `userName`.
//
// No database: "@/db" is a recorder answering the holder's row, and the storage service's
// signer is replaced for the file's duration (no module mock).

import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { CLINICIAN } from "@firstline/shared/user";

const ADMIN = {
  isAuth: true,
  userId: "aaaaaaaa-0000-4000-8000-0000000000a1",
  email: "admin@example.test",
  firstName: "Amira",
  lastName: "Admin",
  accountType: "Triage",
  isAdmin: true,
  doctorSpecialty: [],
};
const HOLDER = {
  id: "aaaaaaaa-0000-4000-8000-0000000000d1",
  firstName: "Nora",
  lastName: "Haddad",
  accountType: CLINICIAN,
  medicalLicense: null,
  medicalLicenses: [{ specialty: "Spine", licenseUrl: "licenses/nora.pdf", uploadedAt: "2026-01-01T00:00:00.000Z" }],
};

const fake = routeDb({
  answer: (table) => (table === "users" ? [{ ...HOLDER }] : []),
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => ADMIN);
mock.module("@/lib/dal", () => dal.module);

let restoreSigner = () => {};
const realLog = console.log;
beforeAll(async () => {
  console.log = () => {};
  const { storageService } = await import("@/lib/storage");
  const service = storageService as unknown as { getSignedUrl: (...a: unknown[]) => Promise<string> };
  const real = service.getSignedUrl;
  service.getSignedUrl = async (key: unknown) => `https://files.example.test/${String(key)}`;
  restoreSigner = () => {
    service.getSignedUrl = real;
  };
});
afterAll(() => {
  restoreSigner();
  console.log = realLog;
  fake.handOver();
  dal.handOver();
});

describe("medical licence answer", () => {
  test("names the licence holder, not the admin", async () => {
    const { NextRequest } = await import("next/server");
    const { GET } = await import("@/app/api/admin/get-medical-license/route");
    const res = await GET(new NextRequest(`http://localhost:3456/api/admin/get-medical-license?userId=${HOLDER.id}`));
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, any>;
    expect(body.licenses).toHaveLength(1);
    expect(body.licenses[0].specialty).toBe("Spine");
    expect(body.userName).toBe("Nora Haddad");
    expect(body.userId).toBe(HOLDER.id);
    expect(body.accountType).toBe(CLINICIAN);
  });
});
