// The FHIR API is server-to-server: the proxy lets every /api/fhir path through without a
// session, and the route checks its own bearer token (Phase 7, RF3).
import { describe, expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { proxy } from "./proxy";

const through = (res: Response) => res.headers.get("x-middleware-next") === "1";

describe("proxy and the FHIR API", () => {
  for (const path of [
    "/api/fhir",
    "/api/fhir/metadata",
    "/api/fhir/.well-known/smart-configuration",
    "/api/fhir/auth/token",
    "/api/fhir/Patient/4f1c2a9e-7d1b-4c55-9e0f-0a1b2c3d4e5f",
    "/api/fhir/$export",
    "/api/fhir/Group/4f1c2a9e-7d1b-4c55-9e0f-0a1b2c3d4e5f/$export",
    "/api/fhir/bulk/0b9f5a3e-1111-4222-8333-944445555666/Patient.ndjson",
  ]) {
    test(`${path} passes through without a session`, async () => {
      const res = await proxy(new NextRequest(`http://localhost${path}`));
      expect(through(res)).toBe(true);
    });
  }
  test("pages still need a session", async () => {
    const page = await proxy(new NextRequest("http://localhost/patients"));
    expect(page.status).toBe(307);
  });
});
