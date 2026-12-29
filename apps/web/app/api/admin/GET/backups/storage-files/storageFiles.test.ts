// GET /api/admin/GET/backups/storage-files lists every backup file in storage: plain (.json) and
// encrypted (.firstline-backup, how create-server stores an encrypted backup), newest first.
// Other files under backups/ (auth bundles, half-uploaded parts) stay out.
//
// No storage: the storage service's list and signer are replaced for the file's duration.

import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { CLINICIAN } from "@firstline/shared/user";

const ADMIN = {
  isAuth: true,
  userId: "aaaaaaaa-0000-4000-8000-0000000000a1",
  email: "admin@example.test",
  accountType: CLINICIAN,
  isAdmin: true,
  doctorSpecialty: [],
};
const dal = dalStandIn(() => ADMIN);
mock.module("@/lib/dal", () => dal.module);

const FILES = [
  { key: "dev/backups/server/u/server-backup-2026-12-01.json", size: 10, lastModified: new Date("2026-12-01T00:00:00Z") },
  { key: "dev/backups/server/u/server-backup-2026-12-03.firstline-backup", size: 20, lastModified: new Date("2026-12-03T00:00:00Z") },
  { key: "dev/backups/server/u/server-auth-2026-12-03.firstline-auth", size: 5, lastModified: new Date("2026-12-03T00:00:00Z") },
  { key: "dev/backups/parts/abc/part-1", size: 5, lastModified: new Date("2026-12-04T00:00:00Z") },
];

let restore = () => {};
beforeAll(async () => {
  const { storageService } = await import("@/lib/storage");
  const s = storageService as unknown as Record<string, (...a: any[]) => unknown>;
  const real = { listFiles: s.listFiles, getSignedUrl: s.getSignedUrl, getEnvironmentPrefix: s.getEnvironmentPrefix };
  s.listFiles = async () => FILES;
  s.getSignedUrl = async (key: string) => `https://files.example.test/${key}`;
  s.getEnvironmentPrefix = () => "dev";
  restore = () => Object.assign(s, real);
});
afterAll(() => {
  restore();
  dal.handOver();
});

describe("backup files in storage", () => {
  test("lists plain and encrypted backups, newest first, and nothing else", async () => {
    const { GET } = await import("@/app/api/admin/GET/backups/storage-files/route");
    const res = await GET(new Request("http://localhost:3456/api/admin/GET/backups/storage-files"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { files: { fileName: string; downloadUrl: string | null }[] };
    expect(body.files.map((f) => f.fileName)).toEqual([
      "server-backup-2026-12-03.firstline-backup",
      "server-backup-2026-12-01.json",
    ]);
    expect(body.files.every((f) => !!f.downloadUrl)).toBe(true);
  });
});
