// apps/web/lib/admin/authMigrationRows.ts
//
// Admin → Verify Auth Migration: the status summary above the tests, from
// GET /api/admin/GET/auth-migration/status. The same five checks, words and order as the phone's
// section (apps/mobile/src/components/admin/sections/verifyAuthMigration). Pure; tested next to it.

import type { AuthMigrationStatus } from "@firstline/shared/admin";

export interface AuthMigrationRow {
  label: string;
  ok: boolean;
  detail?: string;
}

export function authMigrationRows(status: AuthMigrationStatus): AuthMigrationRow[] {
  return [
    { label: `Passkeys in database: ${status.passkeyCount}`, ok: status.passkeyCount > 0 },
    { label: `2FA (TOTP) secrets: ${status.totpCount}`, ok: status.totpCount > 0 },
    { label: "Zitadel masterkey set on server", ok: status.masterkeySet },
    { label: "TOTP encryption key set on server", ok: status.totpKeySet },
    { label: "Zitadel reachable", ok: status.zitadelReachable, detail: status.zitadelDomain },
  ];
}

/** True when every check passes. */
export function authMigrationAllGood(status: AuthMigrationStatus): boolean {
  return authMigrationRows(status).every((row) => row.ok);
}
