// POST /api/admin/POST/backups/{id}/download-encrypted hands an already-encrypted backup over as
// stored (checking the passphrase is the one it was made with), and encrypts only a plain one.
// Before, it encrypted the stored bytes again, so an encrypted backup came out encrypted twice and
// could not be restored. (The round trip through a restore: roundTrip.db.test.ts.)
//
// No database: "@/db" is a recorder answering the backup row, and the storage service's reader
// is replaced for the file's duration (no module mock).

import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { CLINICIAN } from "@firstline/shared/user";
import { decryptBackup, encryptBackup } from "@/lib/backup/encryptionService";

const ADMIN = {
  isAuth: true,
  userId: "aaaaaaaa-0000-4000-8000-0000000000a1",
  email: "admin@example.test",
  accountType: CLINICIAN,
  isAdmin: true,
  doctorSpecialty: [],
};
const BACKUP_ID = "bbbbbbbb-0000-4000-8000-000000000001";
const PASS = "made-up passphrase for tests";
const JSON_BYTES = Buffer.from(JSON.stringify({ version: 1, tables: { notes: { columns: ["id"], records: [{ id: "n1" }] } } }));
const STORED_ENCRYPTED = encryptBackup(JSON_BYTES, PASS);

let row: Record<string, unknown>;
let stored: Buffer;
let current: unknown = ADMIN;

const fake = routeDb({ answer: (table) => (table === "backups" ? [{ ...row }] : []) });
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => current);
mock.module("@/lib/dal", () => dal.module);

let restoreReader = () => {};
const realError = console.error;
beforeAll(async () => {
  const { storageService } = await import("@/lib/storage");
  const service = storageService as unknown as { readObjectBytes: (key: string) => Promise<Buffer> };
  const real = service.readObjectBytes;
  service.readObjectBytes = async () => Buffer.from(stored);
  restoreReader = () => {
    service.readObjectBytes = real;
  };
});
afterAll(() => {
  restoreReader();
  console.error = realError;
  fake.handOver();
  dal.handOver();
});

beforeEach(() => {
  current = ADMIN;
  console.error = () => {};
  row = {
    id: BACKUP_ID,
    status: "available",
    encrypted: true,
    fileName: "server-backup-2026-12-29T10-00-00-000Z.firstline-backup",
    filePath: "dev/backups/server/u/server-backup-2026-12-29T10-00-00-000Z.firstline-backup",
  };
  stored = STORED_ENCRYPTED;
});

async function download(passphrase: string) {
  const { POST } = await import("@/app/api/admin/POST/backups/[id]/download-encrypted/route");
  const res = await POST(
    new Request(`http://localhost:3456/api/admin/POST/backups/${BACKUP_ID}/download-encrypted`, {
      method: "POST",
      body: JSON.stringify({ passphrase }),
      headers: { "content-type": "application/json" },
    }),
    { params: Promise.resolve({ id: BACKUP_ID }) },
  );
  const bytes = Buffer.from(await res.arrayBuffer());
  return { status: res.status, bytes, disposition: res.headers.get("content-disposition") ?? "" };
}

describe("download an encrypted backup", () => {
  test("an encrypted backup comes back byte for byte as stored, and decrypts to the backup", async () => {
    const r = await download(PASS);
    expect(r.status).toBe(200);
    expect(r.bytes.equals(STORED_ENCRYPTED)).toBe(true);
    expect(decryptBackup(r.bytes, PASS).equals(JSON_BYTES)).toBe(true);
    // One extension, not ".firstline-backup.firstline-backup".
    expect(r.disposition).toContain("server-backup-2026-12-29T10-00-00-000Z.firstline-backup");
    expect(r.disposition).not.toContain(".firstline-backup.firstline-backup");
  });

  test("an encrypted backup with another passphrase: 400, no file", async () => {
    const r = await download("another made-up passphrase");
    expect(r.status).toBe(400);
    expect(r.bytes.includes(STORED_ENCRYPTED.subarray(0, 32))).toBe(false);
  });

  test("a plain backup is encrypted with the passphrase given", async () => {
    row = { ...row, encrypted: false, fileName: "server-backup-x.json", filePath: "dev/backups/server/u/server-backup-x.json" };
    stored = JSON_BYTES;
    const r = await download(PASS);
    expect(r.status).toBe(200);
    expect(decryptBackup(r.bytes, PASS).equals(JSON_BYTES)).toBe(true);
    expect(r.disposition).toContain("server-backup-x.firstline-backup");
  });

  test("a non-admin is refused", async () => {
    current = { ...ADMIN, isAdmin: false };
    expect((await download(PASS)).status).toBe(403);
  });
});
