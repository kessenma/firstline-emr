import { describe, expect, test } from "bun:test";
import { allows, grantScopes, parseGranted, parseScope, readableTypes, supportedScopes } from "./scopes";
import { API_RESOURCE_TYPES } from "./types";

const ALL = [...API_RESOURCE_TYPES];
const SOME = ["Patient", "Condition", "Observation"];

describe("parseScope", () => {
  test("v2 read and search", () => {
    expect(parseScope("system/Patient.rs")).toEqual({ type: "Patient", permissions: ["r", "s"], version: 2 });
    expect(parseScope("system/Patient.r")).toEqual({ type: "Patient", permissions: ["r"], version: 2 });
    expect(parseScope("system/Patient.s")).toEqual({ type: "Patient", permissions: ["s"], version: 2 });
  });
  test("v1 read and * mean read + search", () => {
    expect(parseScope("system/Condition.read")).toEqual({ type: "Condition", permissions: ["r", "s"], version: 1 });
    expect(parseScope("system/*.*")).toEqual({ type: "*", permissions: ["r", "s"], version: 1 });
  });
  test("write permissions are dropped, read kept", () => {
    expect(parseScope("system/Patient.cruds")).toEqual({ type: "Patient", permissions: ["r", "s"], version: 2 });
    expect(parseScope("system/Patient.cud")).toBeNull();
    expect(parseScope("system/Patient.write")).toBeNull();
  });
  test("out of order, unknown types, ? narrowing, user and patient scopes are dropped", () => {
    expect(parseScope("system/Patient.sr")).toBeNull();
    expect(parseScope("system/Medication.rs")).toBeNull();
    expect(parseScope("system/Observation.rs?category=laboratory")).toBeNull();
    expect(parseScope("user/Patient.rs")).toBeNull();
    expect(parseScope("patient/*.read")).toBeNull();
    expect(parseScope("launch")).toBeNull();
    expect(parseScope("openid")).toBeNull();
  });
});

describe("grantScopes", () => {
  test("asked ∩ registered, in the words asked", () => {
    const g = grantScopes("system/Patient.rs system/Condition.read system/Practitioner.rs", SOME);
    expect(g?.text).toBe("system/Patient.rs system/Condition.read");
  });
  test("the wildcard expands to the client's types only", () => {
    const g = grantScopes("system/*.rs", SOME);
    expect(g?.text).toBe("system/Patient.rs system/Condition.rs system/Observation.rs");
    expect(g?.scopes.every((s) => s.type !== "*")).toBe(true);
  });
  test("nothing left → null (invalid_scope)", () => {
    expect(grantScopes("system/Practitioner.rs user/*.read", SOME)).toBeNull();
    expect(grantScopes("", SOME)).toBeNull();
    expect(grantScopes("system/Observation.rs?category=laboratory", SOME)).toBeNull();
  });
  test("a `?` scope never widens to the whole type", () => {
    const g = grantScopes("system/Observation.rs?category=laboratory system/Patient.r", SOME);
    expect(g?.text).toBe("system/Patient.r");
  });
  test("merges permissions per type; v2 wins when both were used", () => {
    expect(grantScopes("system/Patient.r system/Patient.s", SOME)?.text).toBe("system/Patient.rs");
    expect(grantScopes("system/Patient.read system/Patient.s", SOME)?.text).toBe("system/Patient.rs");
  });
  test("granted text parses back to the same scopes", () => {
    const g = grantScopes("system/*.read", ALL)!;
    expect(parseGranted(g.text)).toEqual(g.scopes);
  });
});

describe("allows", () => {
  const granted = parseGranted("system/Patient.r system/Condition.rs");
  test("needs the permission on the token", () => {
    expect(allows(granted, SOME, "Patient", "r")).toBe(true);
    expect(allows(granted, SOME, "Patient", "s")).toBe(false);
    expect(allows(granted, SOME, "Condition", "s")).toBe(true);
  });
  test("and the type still on the client row (an admin narrowed it)", () => {
    expect(allows(granted, ["Patient"], "Condition", "r")).toBe(false);
    expect(readableTypes(granted, ["Patient"])).toEqual(["Patient"]);
  });
});

test("supportedScopes lists the wildcard and every type", () => {
  const s = supportedScopes();
  expect(s[0]).toBe("system/*.rs");
  expect(s).toContain("system/Group.rs");
  expect(s.length).toBe(API_RESOURCE_TYPES.length + 1);
});
