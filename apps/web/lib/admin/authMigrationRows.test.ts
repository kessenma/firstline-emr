// apps/web/lib/admin/authMigrationRows.test.ts
import { describe, expect, test } from "bun:test";
import type { AuthMigrationStatus } from "@firstline/shared/admin";
import { authMigrationRows, authMigrationAllGood } from "./authMigrationRows";

const GOOD: AuthMigrationStatus = {
  passkeyCount: 3,
  totpCount: 5,
  masterkeySet: true,
  totpKeySet: true,
  webauthnRpId: "clinic.example.test",
  zitadelDomain: "auth.clinic.example.test",
  zitadelReachable: true,
};

describe("sign-in move summary rows", () => {
  test("the phone's five checks, in its order and words", () => {
    expect(authMigrationRows(GOOD)).toEqual([
      { label: "Passkeys in database: 3", ok: true },
      { label: "2FA (TOTP) secrets: 5", ok: true },
      { label: "Zitadel masterkey set on server", ok: true },
      { label: "TOTP encryption key set on server", ok: true },
      { label: "Zitadel reachable", ok: true, detail: "auth.clinic.example.test" },
    ]);
    expect(authMigrationAllGood(GOOD)).toBe(true);
  });

  test("zero counts, missing keys and an unreachable Zitadel are not ok", () => {
    const rows = authMigrationRows({
      ...GOOD,
      passkeyCount: 0,
      totpCount: 0,
      masterkeySet: false,
      totpKeySet: false,
      zitadelReachable: false,
    });
    expect(rows.map((r) => r.ok)).toEqual([false, false, false, false, false]);
    expect(authMigrationAllGood({ ...GOOD, zitadelReachable: false })).toBe(false);
  });
});
