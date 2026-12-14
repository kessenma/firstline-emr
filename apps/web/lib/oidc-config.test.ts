import { describe, expect, test } from "bun:test";
import { getOidcCookieKeys, OidcConfigError } from "./oidc-config";

describe("OIDC cookie keys", () => {
  test("uses OIDC_PROVIDER_SECRET when set", () => {
    expect(
      getOidcCookieKeys({ OIDC_PROVIDER_SECRET: "provider-key-1", NEXTAUTH_SECRET: "session-key-1" }),
    ).toEqual(["provider-key-1"]);
  });

  test("falls back to NEXTAUTH_SECRET", () => {
    expect(getOidcCookieKeys({ NEXTAUTH_SECRET: "session-key-1" })).toEqual(["session-key-1"]);
    expect(getOidcCookieKeys({ OIDC_PROVIDER_SECRET: "  ", NEXTAUTH_SECRET: "session-key-1" })).toEqual([
      "session-key-1",
    ]);
  });

  test("with neither set it refuses to start, naming both settings", () => {
    expect(() => getOidcCookieKeys({})).toThrow(OidcConfigError);
    expect(() => getOidcCookieKeys({ OIDC_PROVIDER_SECRET: "", NEXTAUTH_SECRET: "" })).toThrow(
      /OIDC_PROVIDER_SECRET or NEXTAUTH_SECRET/,
    );
  });
});
