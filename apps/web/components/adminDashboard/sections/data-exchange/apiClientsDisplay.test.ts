// The API clients panel's words and form rules (apiClientsDisplay.ts): Q132 defaults, Q131 confirm
// only when turning All on, keep-the-key on edit, summaries.
import { describe, expect, test } from "bun:test";
import type { ApiClientView } from "@/lib/fhir/api/api";
import { API_RESOURCE_TYPES } from "@/lib/fhir/api/types";
import {
  apiTypeLabel,
  defaultResourceTypes,
  draftFrom,
  draftToRequest,
  emptyDraft,
  needsAllPatientsConfirm,
  patientsSummary,
  typesSummary,
  usageText,
} from "./apiClientsDisplay";

const M1 = "00000000-0000-4000-8000-0000000000a1";
const M2 = "00000000-0000-4000-8000-0000000000a2";
const M3 = "00000000-0000-4000-8000-0000000000a3";

const view = (over: Partial<ApiClientView> = {}): ApiClientView => ({
  id: "00000000-0000-4000-8000-0000000000c1",
  name: "Zz reader",
  contact: null,
  keySource: "jwks",
  keyIds: ["k1"],
  keyHint: "abcdefgh",
  jwksUrl: null,
  allowPrivateAddress: false,
  resourceTypes: ["Patient", "Group"],
  bulkAllowed: true,
  patientScope: "missions",
  missionIds: [M1],
  state: "active",
  createdAt: "2026-12-14T10:00:00.000Z",
  revokedAt: null,
  lastUsedAt: null,
  lastTokenAt: null,
  requests24h: 0,
  refused24h: 0,
  fhirBaseUrl: "https://fl.example.org/api/fhir",
  tokenUrl: "https://fl.example.org/api/fhir/auth/token",
  ...over,
});

describe("defaults (Q132)", () => {
  test("every type ticked but Practitioner and CareTeam; Group ticked; chosen missions; bulk on", () => {
    const d = emptyDraft();
    expect(d.resourceTypes).toEqual(defaultResourceTypes());
    expect(d.resourceTypes).toContain("Group");
    expect(d.resourceTypes).not.toContain("Practitioner");
    expect(d.resourceTypes).not.toContain("CareTeam");
    expect(d.resourceTypes.length).toBe(API_RESOURCE_TYPES.length - 2);
    expect(d.patientScope).toBe("missions");
    expect(d.bulkAllowed).toBe(true);
    expect(apiTypeLabel("Group")).toBe("Missions (as groups)");
    expect(apiTypeLabel("Condition")).toBe("Problems");
  });
});

describe("draftToRequest", () => {
  const filled = () => ({ ...emptyDraft(), name: " Zz reader ", jwksText: '{"keys":[{"kty":"EC","kid":"k"}]}', missionIds: [M1] });

  test("a register draft becomes the request; the server checks the key", () => {
    const r = draftToRequest(filled());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.body.name).toBe("Zz reader");
    expect(r.body.contact).toBeNull();
    expect(r.body.jwks).toEqual({ keys: [{ kty: "EC", kid: "k" }] });
    expect(r.body.jwksUrl).toBeUndefined();
    expect(r.body.confirmAllPatients).toBeUndefined();
  });

  test("what the admin can fix first: name, types, missions, empty or broken key, empty URL", () => {
    expect(draftToRequest({ ...filled(), name: " " })).toEqual({ ok: false, message: "Give the system a name." });
    expect(draftToRequest({ ...filled(), resourceTypes: [] })).toEqual({ ok: false, message: "Choose at least one record type." });
    expect(draftToRequest({ ...filled(), missionIds: [] })).toEqual({ ok: false, message: "Choose at least one mission." });
    expect(draftToRequest({ ...filled(), jwksText: "" })).toEqual({ ok: false, message: "Paste the public key." });
    expect(draftToRequest({ ...filled(), jwksText: "{oops" }).ok).toBe(false);
    expect(draftToRequest({ ...filled(), keyMode: "url", jwksUrl: "" })).toEqual({ ok: false, message: "Give the key set URL." });
  });

  test("a URL key sends the URL and the private tick, not the paste box", () => {
    const r = draftToRequest({ ...filled(), keyMode: "url", jwksUrl: " https://r.example.org/jwks ", allowPrivateAddress: true });
    expect(r.ok && r.body).toMatchObject({ jwksUrl: "https://r.example.org/jwks", allowPrivateAddress: true });
    expect(r.ok && r.body.jwks).toBeUndefined();
  });

  test("editing: an empty paste box keeps the key; All carries the confirm flag", () => {
    const v = view();
    const d = { ...draftFrom(v), jwksText: "" };
    const r = draftToRequest(d, { editing: v });
    expect(r.ok && r.body.jwks).toBeUndefined();
    const all = draftToRequest({ ...d, patientScope: "all" }, { editing: v, confirmAllPatients: true });
    expect(all.ok && all.body).toMatchObject({ patientScope: "all", missionIds: [], confirmAllPatients: true });
  });
});

describe("All-patients confirm (Q131)", () => {
  test("asked when turning All on, not when it already was All", () => {
    const d = { ...emptyDraft(), patientScope: "all" as const };
    expect(needsAllPatientsConfirm(d, null)).toBe(true);
    expect(needsAllPatientsConfirm(d, view())).toBe(true);
    expect(needsAllPatientsConfirm(d, view({ patientScope: "all", missionIds: [] }))).toBe(false);
    expect(needsAllPatientsConfirm(emptyDraft(), null)).toBe(false);
  });
});

describe("summaries", () => {
  const names = new Map([
    [M1, "Amman"],
    [M2, "Irbid"],
  ]);
  test("types, patients, usage", () => {
    expect(typesSummary(API_RESOURCE_TYPES)).toBe(`All ${API_RESOURCE_TYPES.length}`);
    expect(typesSummary(["Patient", "Group"])).toBe(`2 of ${API_RESOURCE_TYPES.length}`);
    expect(patientsSummary("all", [], names)).toBe("All patients");
    expect(patientsSummary("missions", [M1, M2], names)).toBe("Amman, Irbid");
    expect(patientsSummary("missions", [M3], names)).toBe("A removed mission");
    expect(patientsSummary("missions", [M1, M2, M3], names)).toBe("3 missions");
    expect(usageText({ requests24h: 1, refused24h: 0 })).toBe("1 request");
    expect(usageText({ requests24h: 12, refused24h: 3 })).toBe("12 requests · 3 refused");
  });
});
