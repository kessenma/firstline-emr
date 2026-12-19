import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";
import {
  getOidcClientId,
  getOidcCookieKeys,
  getRegisteredRedirectUris,
  isRegisteredRedirectUri,
  OidcConfigError,
} from "./oidc-config";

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

describe("registered callback addresses", () => {
  const prod = { NODE_ENV: "production" };
  const cb = "https://identity.example.org/ui/login/login/externalidp/callback";

  test("ZITADEL_CALLBACK_URL, one or several, exactly as written", () => {
    expect(getRegisteredRedirectUris({ ...prod, ZITADEL_CALLBACK_URL: cb })).toEqual([cb]);
    expect(
      getRegisteredRedirectUris({ ...prod, ZITADEL_CALLBACK_URL: ` ${cb} , https://id2.example.org/idps/callback ` }),
    ).toEqual([cb, "https://id2.example.org/idps/callback"]);
  });

  test("without it, Zitadel's callback on ZITADEL_DOMAIN, then on the default domain", () => {
    expect(getRegisteredRedirectUris({ ...prod, ZITADEL_DOMAIN: "identity.example.org" })).toEqual([cb]);
    expect(getRegisteredRedirectUris(prod)).toEqual([
      "https://identity.firstline.care/ui/login/login/externalidp/callback",
    ]);
  });

  test("a local Zitadel is registered outside production only", () => {
    const local = "http://localhost:8080/ui/login/login/externalidp/callback";
    expect(getRegisteredRedirectUris({ NODE_ENV: "development", ZITADEL_CALLBACK_URL: cb })).toEqual([cb, local]);
    expect(isRegisteredRedirectUri(local, { ...prod, ZITADEL_CALLBACK_URL: cb })).toBe(false);
  });

  test("only exact matches count", () => {
    const env = { ...prod, ZITADEL_CALLBACK_URL: cb };
    expect(isRegisteredRedirectUri(cb, env)).toBe(true);
    for (const near of [
      cb + "/",
      cb + "?x=1",
      cb + "#x",
      cb.toUpperCase(),
      cb.replace("https:", "http:"),
      "https://identity.example.org.other.example/ui/login/login/externalidp/callback",
      "https://other.example/",
      "",
    ]) {
      expect(isRegisteredRedirectUri(near, env)).toBe(false);
    }
    expect(isRegisteredRedirectUri(null, env)).toBe(false);
    expect(isRegisteredRedirectUri(undefined, env)).toBe(false);
  });

  test("client id: OIDC_ZITADEL_CLIENT_ID or the default", () => {
    expect(getOidcClientId({ OIDC_ZITADEL_CLIENT_ID: "demo-client" })).toBe("demo-client");
    expect(getOidcClientId({})).toBe("firstline-emr-oidc");
  });

  test("/auth, /token and the interaction route all check the registered list", () => {
    const api = join(import.meta.dir, "..", "app", "api", "oidc");
    const catchAll = readFileSync(join(api, "[...oidc]", "route.ts"), "utf8");
    expect(catchAll).toContain("if (!isRegisteredRedirectUri(redirectUri)) {");
    expect(catchAll).toContain("redirectUri !== payload.redirect_uri || !isRegisteredRedirectUri(redirectUri)");
    const interaction = readFileSync(join(api, "interaction", "route.ts"), "utf8");
    expect(interaction).toContain("isRegisteredRedirectUri(interactionPayload?.params?.redirect_uri)");
  });
});
