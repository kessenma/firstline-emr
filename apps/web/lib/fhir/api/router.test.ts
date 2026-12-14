import { describe, expect, test } from "bun:test";
import { interactionOf, routeApiRequest } from "./router";

const JOB = "0b9f5a3e-1111-4222-8333-944445555666";
const ID = "4f1c2a9e-7d1b-4c55-9e0f-0a1b2c3d4e5f";

describe("routeApiRequest", () => {
  const cases: Array<[string, string[], unknown]> = [
    ["POST", ["auth", "token"], { kind: "token" }],
    ["GET", [".well-known", "smart-configuration"], { kind: "discovery" }],
    ["GET", ["metadata"], { kind: "metadata" }],
    ["GET", ["Patient", ID], { kind: "read", type: "Patient", id: ID }],
    ["GET", ["Observation"], { kind: "search", type: "Observation" }],
    ["GET", ["Group"], { kind: "search", type: "Group" }],
    ["GET", ["Group", ID], { kind: "read", type: "Group", id: ID }],
    ["GET", ["$export"], { kind: "export", level: "system" }],
    ["GET", ["Patient", "$export"], { kind: "export", level: "patient" }],
    ["GET", ["Group", ID, "$export"], { kind: "export", level: "group", group: ID }],
    ["GET", ["bulk", JOB], { kind: "status", job: JOB }],
    ["DELETE", ["bulk", JOB], { kind: "cancel", job: JOB }],
    ["GET", ["bulk", JOB, "Patient.ndjson"], { kind: "file", job: JOB, file: "Patient.ndjson" }],
    ["GET", ["bulk", JOB, "deleted.ndjson"], { kind: "file", job: JOB, file: "deleted.ndjson" }],
    ["HEAD", ["metadata"], { kind: "metadata" }],
  ];
  for (const [method, segments, expected] of cases) {
    test(`${method} /${segments.join("/")}`, () => {
      expect(routeApiRequest(method, segments)).toEqual(expected as never);
    });
  }

  test("unknown paths", () => {
    for (const segments of [
      [],
      ["Medication"],
      ["patient", ID],
      ["Patient", ID, "_history"],
      ["Patient", ID, "_history", "1"],
      ["Condition", "$export"],
      ["Patient", ID, "$export"],
      ["Patient", "../secret"],
      ["Patient", "a".repeat(65)],
      ["bulk", "not-a-job"],
      ["bulk", JOB, "../x.ndjson"],
      ["bulk", JOB, "Patient.json"],
      ["auth", "token", "x"],
      ["_history"],
    ]) {
      expect(routeApiRequest("GET", segments).kind).toBe("unknown");
    }
  });

  test("wrong methods answer not_allowed with the right Allow", () => {
    expect(routeApiRequest("GET", ["auth", "token"])).toEqual({ kind: "not_allowed", allow: ["POST"] });
    expect(routeApiRequest("POST", ["$export"])).toEqual({ kind: "not_allowed", allow: ["GET"] });
    expect(routeApiRequest("PUT", ["Patient", ID])).toEqual({ kind: "not_allowed", allow: ["GET"] });
    expect(routeApiRequest("POST", ["Patient"])).toEqual({ kind: "not_allowed", allow: ["GET"] });
    expect(routeApiRequest("DELETE", ["Patient", ID])).toEqual({ kind: "not_allowed", allow: ["GET"] });
    expect(routeApiRequest("POST", ["bulk", JOB])).toEqual({ kind: "not_allowed", allow: ["GET", "DELETE"] });
  });

  test("job ids are lower-cased; a trailing slash is ignored", () => {
    expect(routeApiRequest("GET", ["bulk", JOB.toUpperCase()])).toEqual({ kind: "status", job: JOB });
    expect(routeApiRequest("GET", ["metadata", ""])).toEqual({ kind: "metadata" });
  });
});

test("interactionOf", () => {
  expect(interactionOf({ kind: "metadata" })).toBeNull();
  expect(interactionOf({ kind: "discovery" })).toBeNull();
  expect(interactionOf({ kind: "cancel", job: JOB })).toBe("status");
  expect(interactionOf({ kind: "search", type: "Patient" })).toBe("search");
});
