import { describe, expect, test } from "bun:test";
import { BULK_DATA_CAPABILITY, EXPORT_OPERATION, SEARCH_PARAMS, buildCapabilityStatement, fileExportTypes } from "./capability";
import { API_RESOURCE_TYPES, PATIENT_RESOURCE_TYPES } from "./types";
import { apiErrorResponse, operationOutcome } from "./errors";

const cs = buildCapabilityStatement({ fhirBase: "https://emr.example.org/api/fhir", date: "2026-12-14" });

describe("API types follow support.ts (RD7)", () => {
  test("every file-export type is an API type, and the API adds only Group", () => {
    const exported = fileExportTypes().sort();
    const api = API_RESOURCE_TYPES.filter((t) => t !== "Group").sort();
    expect(api).toEqual(exported as typeof api);
  });
  test("patient types are API types with a patient search", () => {
    for (const t of PATIENT_RESOURCE_TYPES) {
      if (t === "Patient") continue;
      expect(SEARCH_PARAMS[t].map(([n]) => n)).toContain("patient");
    }
  });
});

describe("CapabilityStatement", () => {
  const rest = cs.rest![0];
  test("instance, JSON only, Bulk Data server, SMART security", () => {
    expect(cs.kind).toBe("instance");
    expect(cs.fhirVersion).toBe("4.0.1");
    expect(cs.format).toEqual(["json"]);
    expect(cs.instantiates).toEqual([BULK_DATA_CAPABILITY]);
    expect(rest.security?.service?.[0].coding?.[0].code).toBe("SMART-on-FHIR");
  });
  test("read and search for every type, versioned with If-None-Match, no history or vread, no writes", () => {
    expect(rest.resource!.map((r) => r.type).sort()).toEqual([...API_RESOURCE_TYPES].sort());
    for (const r of rest.resource!) {
      expect(r.interaction!.map((i) => i.code)).toEqual(["read", "search-type"]);
      expect(r.versioning).toBe("versioned");
      expect(r.readHistory).toBe(false);
      expect(r.conditionalRead).toBe("not-match");
    }
  });
  test("$export at system, Patient and Group level with the 3.0.0 canonicals", () => {
    expect(rest.operation).toEqual([{ name: "export", definition: EXPORT_OPERATION.system }]);
    const byType = Object.fromEntries(rest.resource!.map((r) => [r.type, r]));
    expect(byType.Patient.operation).toEqual([{ name: "export", definition: EXPORT_OPERATION.patient }]);
    expect(byType.Group.operation).toEqual([{ name: "export", definition: EXPORT_OPERATION.group }]);
    expect(byType.Condition.operation).toBeUndefined();
  });
  test("says how deletions are reported and what Group _since does", () => {
    expect(rest.documentation).toContain("deleted");
    expect(rest.resource!.find((r) => r.type === "Group")?.documentation).toContain("_since");
  });
});

describe("errors (RD17)", () => {
  test("content-free OperationOutcome with a fixed text", () => {
    const oo = operationOutcome("not_found");
    expect(oo.issue[0]).toEqual({ severity: "error", code: "not-found", diagnostics: "Not found." });
  });
  test("401 carries WWW-Authenticate; 429 carries Retry-After", async () => {
    const r401 = apiErrorResponse("invalid_token");
    expect(r401.status).toBe(401);
    expect(r401.headers.get("WWW-Authenticate")).toBe('Bearer error="invalid_token"');
    expect(r401.headers.get("Content-Type")).toBe("application/fhir+json");
    const r429 = apiErrorResponse("too_many_requests", { retryAfterS: 0.2 });
    expect(r429.status).toBe(429);
    expect(r429.headers.get("Retry-After")).toBe("1");
    expect((await apiErrorResponse("gone").json()).issue[0].code).toBe("deleted");
  });
});
