import { describe, expect, test } from "bun:test";
import { CODE_SYSTEMS, NO_KNOWN_ALLERGIES } from "./constants";
import type { ListItemRow } from "./types";
import {
  CHART_LIST_KINDS,
  KIND_COPY,
  allergyState,
  buildCreateInput,
  buildUpdate,
  detailLine,
  displayCode,
  draftFromItem,
  emptyDraft,
  groupForKind,
  isFromOldRecord,
  isIcd10System,
  noKnownAllergiesInput,
  sortByCreated,
  sourceLabel,
  statusChange,
  todayISO,
} from "./chart";

let seq = 0;
function row(over: Partial<ListItemRow>): ListItemRow {
  seq += 1;
  return {
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`,
    patientId: "11111111-1111-4111-8111-111111111111",
    kind: "problem",
    text: "Item",
    codeSystem: null,
    code: null,
    codeDisplay: null,
    status: "active",
    startDate: null,
    endDate: null,
    note: null,
    source: "clinician",
    recordedById: null,
    recordedByName: null,
    createdAt: `2026-01-01T00:00:${String(seq % 60).padStart(2, "0")}Z`,
    updatedAt: "2026-01-01T00:00:00Z",
    relation: null,
    reaction: null,
    severity: null,
    doseText: null,
    ...over,
  };
}

const nka = (over: Partial<ListItemRow> = {}) =>
  row({
    kind: "allergy",
    text: NO_KNOWN_ALLERGIES.text,
    code: NO_KNOWN_ALLERGIES.code,
    codeSystem: NO_KNOWN_ALLERGIES.codeSystem,
    codeDisplay: NO_KNOWN_ALLERGIES.codeDisplay,
    ...over,
  });

describe("kind order and copy", () => {
  test("five kinds in the chart's order, each with copy", () => {
    expect(CHART_LIST_KINDS).toEqual(["problem", "surgery", "family_history", "allergy", "medication"]);
    for (const k of CHART_LIST_KINDS) expect(KIND_COPY[k].title.length).toBeGreaterThan(0);
  });
});

describe("labels", () => {
  test("old-record rows carry the label; clinician rows don't", () => {
    expect(sourceLabel("legacy_text")).toBe("From old record");
    expect(sourceLabel("legacy_app")).toBe("From old record");
    expect(sourceLabel("clinician")).toBeNull();
    expect(isFromOldRecord({ source: "legacy_app" })).toBe(true);
    expect(isFromOldRecord({ source: "patient" })).toBe(false);
  });
});

describe("sortByCreated and groupForKind", () => {
  test("splits by status in creation order and hides entered_in_error", () => {
    const b = row({ text: "B", createdAt: "2026-01-02T00:00:00Z" });
    const a = row({ text: "A", createdAt: "2026-01-01T00:00:00Z" });
    const gone = row({ text: "Gone", status: "entered_in_error" });
    const old = row({ text: "Old", status: "inactive" });
    const med = row({ kind: "medication", text: "Med" });
    const g = groupForKind([b, a, gone, old, med], "problem");
    expect(g.active.map((i) => i.text)).toEqual(["A", "B"]);
    expect(g.inactive.map((i) => i.text)).toEqual(["Old"]);
  });
  test("equal or unparseable times keep their input order", () => {
    const x = row({ text: "X", createdAt: "not a date" });
    const y = row({ text: "Y", createdAt: "2026-01-01T00:00:00Z" });
    const z = row({ text: "Z", createdAt: "2026-01-01T00:00:00Z" });
    expect(sortByCreated([x, z, y]).map((i) => i.text)).toEqual(["X", "Z", "Y"]);
  });
});

describe("allergyState", () => {
  test("empty list offers both entries", () => {
    expect(allergyState([])).toMatchObject({ canRecordNka: true, canAddAllergy: true, activeNka: null });
  });
  test("a real allergy hides no-known-allergies", () => {
    const s = allergyState([row({ kind: "allergy", text: "Penicillin" })]);
    expect(s.canRecordNka).toBe(false);
    expect(s.canAddAllergy).toBe(true);
  });
  test("an active no-known-allergies row blocks adding an allergy", () => {
    const s = allergyState([nka()]);
    expect(s.activeNka).not.toBeNull();
    expect(s.canAddAllergy).toBe(false);
    expect(s.canRecordNka).toBe(false);
  });
  test("an inactive no-known-allergies row blocks nothing", () => {
    const s = allergyState([nka({ status: "inactive" })]);
    expect(s).toMatchObject({ canRecordNka: true, canAddAllergy: true });
  });
  test("inactive real allergies don't hide no-known-allergies", () => {
    const s = allergyState([row({ kind: "allergy", text: "Latex", status: "inactive" })]);
    expect(s.canRecordNka).toBe(true);
  });
  test("the one-tap input uses the reserved code", () => {
    const input = noKnownAllergiesInput();
    expect(input).toMatchObject({ kind: "allergy", code: "no-known-allergies", codeSystem: CODE_SYSTEMS.ipsAbsentUnknown });
    expect(input.id).toBeUndefined();
    expect(noKnownAllergiesInput("abc").id).toBe("abc");
  });
});

describe("buildCreateInput", () => {
  test("requires text", () => {
    const r = buildCreateInput("surgery", emptyDraft());
    expect(r.ok).toBe(false);
  });
  test("keeps only the kind's own fields and trims", () => {
    const d = { ...emptyDraft(), text: "  Penicillin ", reaction: " Rash ", severity: "severe" as const, doseText: "x", relation: "y" };
    const r = buildCreateInput("allergy", d);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({ kind: "allergy", text: "Penicillin", reaction: "Rash", severity: "severe", status: "active" });
    expect(r.value.doseText).toBeUndefined();
    expect(r.value.relation).toBeUndefined();
    expect(r.value.startDate).toBeUndefined();
  });
  test("a problem with an ICD-10 pick and no text takes the code's words", () => {
    const d = { ...emptyDraft(), code: { code: "E11.9", description: "Type 2 diabetes mellitus without complications" } };
    const r = buildCreateInput("problem", d);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({
      text: "Type 2 diabetes mellitus without complications",
      code: "E11.9",
      codeSystem: CODE_SYSTEMS.icd10cm,
    });
  });
  test("a medicine can be added straight to previous, with a stop date", () => {
    const d = { ...emptyDraft(), text: "Aspirin", inactive: true, endDate: "2026-02-01" };
    const r = buildCreateInput("medication", d);
    expect(r.ok && r.value.status).toBe("inactive");
    expect(r.ok && r.value.endDate).toBe("2026-02-01");
  });
  test("rejects a bad date through the shared validator", () => {
    const r = buildCreateInput("surgery", { ...emptyDraft(), text: "Appendectomy", startDate: "2026-13-45" });
    expect(r.ok).toBe(false);
  });
  test("passes a client-made id through", () => {
    const id = "22222222-2222-4222-8222-222222222222";
    const r = buildCreateInput("surgery", { ...emptyDraft(), text: "Appendectomy" }, id);
    expect(r.ok && r.value.id).toBe(id);
  });
});

describe("buildUpdate", () => {
  test("nothing changed gives null", () => {
    const item = row({ kind: "medication", text: "Metformin", doseText: "500 mg" });
    const r = buildUpdate(item, draftFromItem(item));
    expect(r).toEqual({ ok: true, value: null });
  });
  test("sends only changed fields", () => {
    const item = row({ kind: "medication", text: "Metformin", doseText: "500 mg" });
    const r = buildUpdate(item, { ...draftFromItem(item), doseText: "1 g" });
    expect(r).toEqual({ ok: true, value: { doseText: "1 g" } });
  });
  test("changing a problem's code sends system and code together", () => {
    const item = row({ text: "Diabetes" });
    const r = buildUpdate(item, { ...draftFromItem(item), code: { code: "E11.9", description: "T2DM" } });
    expect(r.ok).toBe(true);
    if (!r.ok || !r.value) throw new Error("expected a patch");
    expect(r.value).toMatchObject({ code: "E11.9", codeSystem: CODE_SYSTEMS.icd10cm, codeDisplay: "T2DM" });
    expect(r.value.text).toBeUndefined();
  });
  test("clearing a code clears all three", () => {
    const item = row({ text: "Diabetes", code: "E11.9", codeSystem: CODE_SYSTEMS.icd10cm, codeDisplay: "T2DM" });
    const r = buildUpdate(item, { ...draftFromItem(item), code: null });
    expect(r).toEqual({ ok: true, value: { codeSystem: null, code: null, codeDisplay: null } });
  });
  test("an imported non-ICD code is left alone", () => {
    const item = row({ text: "Asthma", code: "195967001", codeSystem: CODE_SYSTEMS.snomed, codeDisplay: "Asthma" });
    const r = buildUpdate(item, { ...draftFromItem(item), note: "since childhood" });
    expect(r).toEqual({ ok: true, value: { note: "since childhood" } });
  });
  test("an edit never clears a date the form didn't show", () => {
    const item = row({ kind: "family_history", text: "Heart disease", startDate: "2020-01-01" });
    const r = buildUpdate(item, { ...draftFromItem(item), relation: "Father" });
    expect(r).toEqual({ ok: true, value: { relation: "Father" } });
  });
  test("an emptied text is refused", () => {
    const item = row({ kind: "surgery", text: "Appendectomy" });
    expect(buildUpdate(item, { ...draftFromItem(item), text: "  " }).ok).toBe(false);
  });
});

describe("statusChange", () => {
  test("stopping a medicine fills today's stop date when empty", () => {
    const item = row({ kind: "medication", text: "Aspirin" });
    expect(statusChange(item, "2026-03-04")).toEqual({ status: "inactive", endDate: "2026-03-04" });
  });
  test("keeps an existing end date", () => {
    const item = row({ kind: "problem", text: "Flu", endDate: "2026-01-10" });
    expect(statusChange(item, "2026-03-04")).toEqual({ status: "inactive" });
  });
  test("kinds without an end date just change status", () => {
    expect(statusChange(row({ kind: "allergy", text: "Latex" }), "2026-03-04")).toEqual({ status: "inactive" });
  });
  test("reactivating", () => {
    expect(statusChange(row({ status: "inactive", endDate: "2026-01-10" }), "2026-03-04")).toEqual({
      status: "active",
      endDate: null,
    });
  });
  test("todayISO is a local date", () => {
    expect(todayISO(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});

describe("display", () => {
  test("detail line per kind", () => {
    expect(detailLine(row({ kind: "allergy", reaction: "Hives", severity: "moderate" }))).toBe("Hives · Moderate");
    expect(detailLine(row({ kind: "medication", doseText: "5 mg daily", startDate: "2025-01-01" }))).toBe(
      "5 mg daily · Started 2025-01-01",
    );
    expect(detailLine(row({ kind: "family_history", relation: "Mother" }))).toBe("Mother");
    expect(detailLine(row({ kind: "problem", startDate: "2024-05-01", endDate: "2025-01-01" }))).toBe(
      "Onset 2024-05-01 · Resolved 2025-01-01",
    );
  });
  test("the reserved allergy code is never shown as a code", () => {
    expect(displayCode(nka())).toBeNull();
    expect(displayCode(row({ code: "E11.9", codeSystem: CODE_SYSTEMS.icd10cm }))).toBe("E11.9");
    expect(displayCode(row({}))).toBeNull();
  });
  test("ICD-10 systems", () => {
    expect(isIcd10System(CODE_SYSTEMS.icd10cm)).toBe(true);
    expect(isIcd10System(CODE_SYSTEMS.snomed)).toBe(false);
    expect(isIcd10System(null)).toBe(false);
  });
});
