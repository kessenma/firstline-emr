import { describe, expect, test } from "bun:test";
import { AUTH_CREDENTIAL_TABLES, restoreSigningKeyFromPayload } from "./authBundle";
import { TABLE_COLUMN_MAPS, TABLE_RESTORE_ORDER } from "./columnMaps";

describe("authentication bundle", () => {
  test("carries the admin sign-in signing key with a column map", () => {
    expect(AUTH_CREDENTIAL_TABLES).toContain("oidc_signing_keys");
    expect(Object.keys(TABLE_COLUMN_MAPS.oidc_signing_keys.columns).sort()).toEqual(
      ["created_at", "encrypted_private_key", "id", "iv", "tag"],
    );
    expect(TABLE_RESTORE_ORDER).toContain("oidc_signing_keys");
  });

  test("a bundle made before the key was included leaves the current key alone", async () => {
    expect(await restoreSigningKeyFromPayload(undefined)).toBeNull();
    expect(
      await restoreSigningKeyFromPayload({
        passkey_credentials: { columns: [], records: [] },
        totp_credentials: { columns: [], records: [] },
      }),
    ).toBeNull();
    expect(
      await restoreSigningKeyFromPayload({ oidc_signing_keys: { columns: [], records: [] } }),
    ).toBeNull();
  });
});
