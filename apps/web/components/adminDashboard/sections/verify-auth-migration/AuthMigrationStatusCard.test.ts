// apps/web/components/adminDashboard/sections/verify-auth-migration/AuthMigrationStatusCard.test.ts
//
// The status summary above the sign-in move tests: each check with an icon AND a word, the
// Zitadel address beside its check, the RP-ID, and loading and error states.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { AuthMigrationStatus } from "@firstline/shared/admin";
import { AuthMigrationStatusPanel, type AuthMigrationStatusPanelProps } from "./AuthMigrationStatusCard";

const STATUS: AuthMigrationStatus = {
  passkeyCount: 3,
  totpCount: 0,
  masterkeySet: true,
  totpKeySet: false,
  webauthnRpId: "clinic.example.test",
  zitadelDomain: "auth.clinic.example.test",
  zitadelReachable: true,
};

function text(props: Partial<AuthMigrationStatusPanelProps>): string {
  return renderToStaticMarkup(
    React.createElement(AuthMigrationStatusPanel, { status: STATUS, isLoading: false, error: null, ...props }),
  )
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");
}

describe("auth migration status panel", () => {
  test("each check says OK or Check in words", () => {
    const t = text({});
    expect(t).toContain("Passkeys in database: 3 OK");
    expect(t).toContain("2FA (TOTP) secrets: 0 Check");
    expect(t).toContain("Zitadel masterkey set on server OK");
    expect(t).toContain("TOTP encryption key set on server Check");
    expect(t).toContain("Zitadel reachable OK auth.clinic.example.test");
    expect(t).toContain("WebAuthn RP-ID: clinic.example.test");
  });

  test("loading and error", () => {
    expect(text({ status: null, isLoading: true })).toContain("Loading status");
    expect(text({ status: null, error: "Could not load the status." })).toContain("Could not load the status.");
  });
});
