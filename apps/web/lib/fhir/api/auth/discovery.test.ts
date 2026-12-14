// SMART discovery (Phase 7 → S4, RD16).
import { describe, expect, test } from "bun:test";
import { dispatchApiRequest } from "../handlers";
import { discoveryHandler, smartConfiguration } from "./discovery";

const BASE = "https://firstline.example.test/api/fhir";

describe("smart-configuration", () => {
  test("the required fields, absolute URLs, backend services only", () => {
    const c = smartConfiguration(BASE);
    expect(c.token_endpoint).toBe(`${BASE}/auth/token`);
    expect(c.grant_types_supported).toEqual(["client_credentials"]);
    expect(c.token_endpoint_auth_methods_supported).toEqual(["private_key_jwt"]);
    expect(c.token_endpoint_auth_signing_alg_values_supported).toEqual(["RS384", "ES384"]);
    expect(c.capabilities).toEqual(["client-confidential-asymmetric", "permission-v1", "permission-v2"]);
    expect(c.code_challenge_methods_supported).toEqual(["S256"]);
    expect(c.scopes_supported).toContain("system/*.rs");
    expect(c.scopes_supported).toContain("system/Observation.rs");
    expect("authorization_endpoint" in c).toBe(false);
  });

  test("served as JSON whatever the Accept header; 404 while the API is off", async () => {
    const deps = (on: boolean) => ({ handlers: { discovery: discoveryHandler }, isOn: async () => on, fhirBase: BASE });
    for (const accept of ["application/fhir+json", "text/html", "*/*"]) {
      const req = new Request(`${BASE}/.well-known/smart-configuration`, { headers: { accept } });
      const res = await dispatchApiRequest(req, [".well-known", "smart-configuration"], deps(true));
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("application/json");
      expect((await res.json()).token_endpoint).toBe(`${BASE}/auth/token`);
    }
    const off = await dispatchApiRequest(new Request(`${BASE}/.well-known/smart-configuration`), [".well-known", "smart-configuration"], deps(false));
    expect(off.status).toBe(404);
  });
});
