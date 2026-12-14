import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { API_HANDLERS, dispatchApiRequest, type ApiHandlers } from "./handlers";
import { bearerToken, guardHooks, hashToken, permissionFor, scopeFilter } from "./guard";
import type { RouteKind } from "./router";

const BASE = "https://emr.example.org/api/fhir";
const ID = "4f1c2a9e-7d1b-4c55-9e0f-0a1b2c3d4e5f";
const JOB = "0b9f5a3e-1111-4222-8333-944445555666";

const PATHS: Array<[string, string[]]> = [
  ["GET", []],
  ["GET", ["metadata"]],
  ["GET", [".well-known", "smart-configuration"]],
  ["POST", ["auth", "token"]],
  ["GET", ["Patient", ID]],
  ["GET", ["Condition"]],
  ["GET", ["Group", ID]],
  ["GET", ["$export"]],
  ["GET", ["Patient", "$export"]],
  ["GET", ["Group", ID, "$export"]],
  ["GET", ["bulk", JOB]],
  ["DELETE", ["bulk", JOB]],
  ["GET", ["bulk", JOB, "Patient.ndjson"]],
  ["GET", ["no", "such", "path"]],
  ["PUT", ["Patient", ID]],
];

const req = (method: string, segments: string[]) =>
  new Request(`${BASE}/${segments.join("/")}`, { method });

describe("dispatchApiRequest", () => {
  test("every path answers 404 while no client exists (RD15), even with handlers wired", async () => {
    const handlers: ApiHandlers = { metadata: async () => new Response("{}"), read: async () => new Response("{}") };
    for (const [method, segments] of PATHS) {
      const res = await dispatchApiRequest(req(method, segments), segments, {
        handlers,
        isOn: async () => false,
        fhirBase: BASE,
      });
      expect(res.status).toBe(404);
      expect((await res.json()).resourceType).toBe("OperationOutcome");
    }
  });

  test("with a client: empty slots 501, unknown 404, wrong method 405 with Allow", async () => {
    const on = { handlers: {}, isOn: async () => true, fhirBase: BASE };
    expect((await dispatchApiRequest(req("GET", ["metadata"]), ["metadata"], on)).status).toBe(501);
    expect((await dispatchApiRequest(req("GET", ["Medication"]), ["Medication"], on)).status).toBe(404);
    const wrong = await dispatchApiRequest(req("PUT", ["Patient", ID]), ["Patient", ID], on);
    expect(wrong.status).toBe(405);
    expect(wrong.headers.get("Allow")).toBe("GET");
  });

  test("a wired handler gets the parsed route and the base URL", async () => {
    let seen: unknown = null;
    const handlers: ApiHandlers = {
      read: async (_r, route, ctx) => {
        seen = { route, base: ctx.fhirBase };
        return new Response("ok");
      },
    };
    const res = await dispatchApiRequest(req("GET", ["Patient", ID]), ["Patient", ID], {
      handlers,
      isOn: async () => true,
      fhirBase: BASE,
    });
    expect(res.status).toBe(200);
    expect(seen).toEqual({ route: { kind: "read", type: "Patient", id: ID }, base: BASE });
  });

  test("a throwing handler or isOn gives a content-free 500", async () => {
    const boom = async () => {
      throw new Error("patient Una Made-up broke it");
    };
    const res = await dispatchApiRequest(req("GET", ["metadata"]), ["metadata"], {
      handlers: { metadata: boom },
      isOn: async () => true,
      fhirBase: BASE,
    });
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain("Una");
    const res2 = await dispatchApiRequest(req("GET", ["metadata"]), ["metadata"], { handlers: {}, isOn: boom, fhirBase: BASE });
    expect(res2.status).toBe(500);
  });
});

describe("guard helpers", () => {
  test("bearer token parsing", () => {
    const r = (h?: string) => new Request(BASE, { headers: h ? { authorization: h } : {} });
    expect(bearerToken(r("Bearer abc-DEF_123"))).toBe("abc-DEF_123");
    expect(bearerToken(r("bearer abc"))).toBe("abc");
    expect(bearerToken(r("Basic abc"))).toBeNull();
    expect(bearerToken(r("Bearer a b"))).toBeNull();
    expect(bearerToken(r())).toBeNull();
  });
  test("tokens are stored as SHA-256 hex", () => {
    const h = hashToken("abc");
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).toBe(createHash("sha256").update("abc", "utf8").digest("hex"));
    expect(hashToken("abc")).toBe(h);
    expect(hashToken("abd")).not.toBe(h);
  });
  test("read needs r, search needs s, bulk checks its own types", () => {
    expect(permissionFor("read")).toBe("r");
    expect(permissionFor("search")).toBe("s");
    expect(permissionFor("export")).toBeNull();
  });
  test("patient scope as a filter", () => {
    expect(scopeFilter({ patientScope: "all", missionIds: ["m1"] })).toEqual({ missionIds: null });
    expect(scopeFilter({ patientScope: "missions", missionIds: ["m1"] })).toEqual({ missionIds: ["m1"] });
  });
});

describe("wiring", () => {
  test("every route kind has a handler, and the guard counts and limits requests", () => {
    const kinds: RouteKind[] = ["token", "discovery", "metadata", "read", "search", "export", "status", "cancel", "file"];
    expect(kinds.filter((k) => typeof API_HANDLERS[k] !== "function")).toEqual([]);
    expect(typeof guardHooks.rate).toBe("function");
    expect(typeof guardHooks.usage).toBe("function");
  });

  test("the api_export step is registered", async () => {
    const { defaultSteps } = await import("../jobs/stepModules");
    expect(typeof defaultSteps.apiExport).toBe("function");
  });
});
