import { describe, expect, test } from "bun:test";
import { NO_KNOWN_ALLERGIES } from "./constants";
import { buildCreateInput, emptyDraft, noKnownAllergiesInput, statusChange } from "./chart";
import {
  LIST_ITEM_SYNC_COLUMNS,
  isListItemSyncRow,
  listItemFromSyncRow,
  newListItemId,
  syncColumnsFromUpdate,
  syncDate,
  syncRowFromInput,
  syncTimestamp,
  type ListItemSyncRow,
} from "./sync";

const PATIENT = "11111111-1111-4111-8111-111111111111";
const NOW = "2026-12-13T10:00:00.000Z";
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function syncRow(over: Partial<ListItemSyncRow> = {}): ListItemSyncRow {
  return {
    id: "33333333-3333-4333-8333-333333333333",
    patient_id: PATIENT,
    kind: "allergy",
    text: "Penicillin",
    code_system: null,
    code: null,
    code_display: null,
    status: "active",
    start_date: null,
    end_date: null,
    reaction: "Rash",
    severity: "severe",
    dose_text: null,
    relation: null,
    note: null,
    source: "legacy_text",
    recorded_by_id: "44444444-4444-4444-8444-444444444444",
    recorded_by_name: "Dr. Made Up",
    created_at: "2026-12-13 11:36:31.123Z",
    updated_at: "2026-12-13 11:40:00Z",
    ...over,
  };
}

describe("syncDate and syncTimestamp", () => {
  test("dates stay YYYY-MM-DD; date-times keep only the date; junk is null", () => {
    expect(syncDate("2026-01-05")).toBe("2026-01-05");
    expect(syncDate("2026-01-05T00:00:00Z")).toBe("2026-01-05");
    expect(syncDate("")).toBeNull();
    expect(syncDate(null)).toBeNull();
    expect(syncDate("yesterday")).toBeNull();
  });
  test("Postgres and PowerSync timestamp text becomes ISO with T", () => {
    expect(syncTimestamp("2026-12-13 11:36:31.123Z")).toBe("2026-12-13T11:36:31.123Z");
    expect(syncTimestamp("2026-12-13 11:36:31.123456+00")).toBe("2026-12-13T11:36:31.123456Z");
    expect(syncTimestamp("2026-12-13 06:36:31-05")).toBe("2026-12-13T06:36:31-05:00");
    expect(syncTimestamp("2026-12-13T11:36:31+05:30")).toBe("2026-12-13T11:36:31+05:30");
    expect(syncTimestamp("2026-12-13T11:36:31.000Z")).toBe("2026-12-13T11:36:31.000Z");
    expect(Date.parse(syncTimestamp("2026-12-13 06:36:31-05")!)).toBe(Date.parse("2026-12-13T11:36:31Z"));
    expect(syncTimestamp("something else")).toBe("something else");
    expect(syncTimestamp(null)).toBeNull();
  });
});

describe("listItemFromSyncRow", () => {
  test("maps every column to the camelCase row", () => {
    expect(listItemFromSyncRow(syncRow())).toEqual({
      id: "33333333-3333-4333-8333-333333333333",
      patientId: PATIENT,
      kind: "allergy",
      text: "Penicillin",
      codeSystem: null,
      code: null,
      codeDisplay: null,
      status: "active",
      startDate: null,
      endDate: null,
      note: null,
      source: "legacy_text",
      recordedById: "44444444-4444-4444-8444-444444444444",
      recordedByName: "Dr. Made Up",
      createdAt: "2026-12-13T11:36:31.123Z",
      updatedAt: "2026-12-13T11:40:00Z",
      relation: null,
      reaction: "Rash",
      severity: "severe",
      doseText: null,
    });
  });
  test("nulls and empty strings read as null; text never null", () => {
    const r = listItemFromSyncRow(syncRow({ text: null, reaction: "", note: "", updated_at: null }));
    expect(r.text).toBe("");
    expect(r.reaction).toBeNull();
    expect(r.note).toBeNull();
    expect(r.updatedAt).toBe(r.createdAt);
  });
  test("unknown status, source and severity fall back safely", () => {
    const r = listItemFromSyncRow(syncRow({ status: "weird", source: null, severity: "extreme" }));
    expect(r.status).toBe("active");
    expect(r.source).toBe("clinician");
    expect(r.severity).toBeNull();
  });
  test("dates come back as YYYY-MM-DD", () => {
    const r = listItemFromSyncRow(syncRow({ kind: "medication", start_date: "2025-01-01", end_date: "2025-02-01T00:00:00Z" }));
    expect(r.startDate).toBe("2025-01-01");
    expect(r.endDate).toBe("2025-02-01");
  });
  test("a partial row (columns missing) still maps", () => {
    const r = listItemFromSyncRow({ id: "x", kind: "problem", text: "Asthma" });
    expect(r).toMatchObject({ id: "x", kind: "problem", text: "Asthma", patientId: "", status: "active", code: null });
  });
  test("isListItemSyncRow drops rows without id or with an unknown kind", () => {
    expect(isListItemSyncRow(syncRow())).toBe(true);
    expect(isListItemSyncRow(syncRow({ kind: "immunization" }))).toBe(false);
    expect(isListItemSyncRow({ id: "", kind: "problem" })).toBe(false);
  });
});

describe("syncRowFromInput", () => {
  test("a new item: client-made uuid, clinician, active, both timestamps now", () => {
    const r = syncRowFromInput({ kind: "surgery", text: "Appendectomy", startDate: "2019-06-01" }, PATIENT, NOW);
    expect(r.id).toMatch(UUID_V4);
    expect(r).toMatchObject({
      patient_id: PATIENT,
      kind: "surgery",
      text: "Appendectomy",
      status: "active",
      start_date: "2019-06-01",
      end_date: null,
      source: "clinician",
      recorded_by_id: null,
      recorded_by_name: null,
      created_at: NOW,
      updated_at: NOW,
    });
  });
  test("has exactly the bucket's columns plus id", () => {
    const r = syncRowFromInput({ kind: "problem", text: "Asthma" }, PATIENT, NOW);
    expect(Object.keys(r).sort()).toEqual(["id", ...LIST_ITEM_SYNC_COLUMNS].sort());
  });
  test("keeps the input's own id (retry-safe upload) and uses the id maker otherwise", () => {
    const id = "55555555-5555-4555-8555-555555555555";
    expect(syncRowFromInput({ id, kind: "problem", text: "Asthma" }, PATIENT, NOW).id).toBe(id);
    expect(syncRowFromInput({ kind: "problem", text: "Asthma" }, PATIENT, NOW, () => "fixed").id).toBe("fixed");
    expect(syncRowFromInput({ id: "", kind: "problem", text: "Asthma" }, PATIENT, NOW, () => "fixed").id).toBe("fixed");
  });
  test("kind-specific fields only on their kind; everything else null", () => {
    const allergy = syncRowFromInput(
      { kind: "allergy", text: "Latex", reaction: "Hives", severity: "mild", doseText: "x", relation: "y" },
      PATIENT,
      NOW,
    );
    expect(allergy).toMatchObject({ reaction: "Hives", severity: "mild", dose_text: null, relation: null });
    const med = syncRowFromInput({ kind: "medication", text: "Aspirin", doseText: "75 mg", reaction: "x" }, PATIENT, NOW);
    expect(med).toMatchObject({ dose_text: "75 mg", reaction: null, severity: null });
    const fam = syncRowFromInput({ kind: "family_history", text: "Heart disease", relation: "Mother" }, PATIENT, NOW);
    expect(fam.relation).toBe("Mother");
  });
  test("a stopped medicine keeps status and end date", () => {
    const built = buildCreateInput("medication", { ...emptyDraft(), text: "Aspirin", inactive: true, endDate: "2026-02-01" });
    if (!built.ok) throw new Error(built.error);
    const r = syncRowFromInput(built.value, PATIENT, NOW);
    expect(r).toMatchObject({ status: "inactive", end_date: "2026-02-01" });
  });
  test("no known allergies keeps the reserved code", () => {
    const r = syncRowFromInput(noKnownAllergiesInput(), PATIENT, NOW);
    expect(r).toMatchObject({
      kind: "allergy",
      text: NO_KNOWN_ALLERGIES.text,
      code: NO_KNOWN_ALLERGIES.code,
      code_system: NO_KNOWN_ALLERGIES.codeSystem,
      code_display: NO_KNOWN_ALLERGIES.codeDisplay,
    });
  });
  test("round trip: inserted row reads back as the same item", () => {
    const input = { kind: "problem" as const, text: "Hypertension", code: "I10", codeSystem: "http://hl7.org/fhir/sid/icd-10-cm", codeDisplay: "Essential (primary) hypertension", note: "" };
    const item = listItemFromSyncRow(syncRowFromInput(input, PATIENT, NOW, () => "id-1"));
    expect(item).toMatchObject({
      id: "id-1",
      patientId: PATIENT,
      kind: "problem",
      text: "Hypertension",
      code: "I10",
      note: null,
      status: "active",
      source: "clinician",
      createdAt: NOW,
      updatedAt: NOW,
    });
  });
});

describe("syncColumnsFromUpdate", () => {
  test("only changed fields, as columns, plus updated_at", () => {
    expect(syncColumnsFromUpdate({ doseText: "1 g" }, NOW)).toEqual({ dose_text: "1 g", updated_at: NOW });
  });
  test("null clears; a status change with today's end date", () => {
    expect(syncColumnsFromUpdate({ codeSystem: null, code: null, codeDisplay: null }, NOW)).toEqual({
      code_system: null,
      code: null,
      code_display: null,
      updated_at: NOW,
    });
    const stop = statusChange(listItemFromSyncRow(syncRowFromInput({ kind: "medication", text: "Aspirin" }, PATIENT, NOW)), "2026-12-13");
    expect(syncColumnsFromUpdate(stop, NOW)).toEqual({ status: "inactive", end_date: "2026-12-13", updated_at: NOW });
  });
  test("removal is a status update, never a delete", () => {
    expect(syncColumnsFromUpdate({ status: "entered_in_error" }, NOW)).toEqual({ status: "entered_in_error", updated_at: NOW });
  });
});

describe("newListItemId", () => {
  test("uuid v4, different each time", () => {
    const a = newListItemId();
    const b = newListItemId();
    expect(a).toMatch(UUID_V4);
    expect(a).not.toBe(b);
  });
  test("works without crypto.randomUUID (the phone has getRandomValues only)", () => {
    const original = globalThis.crypto.randomUUID;
    try {
      // @ts-expect-error simulate a runtime without randomUUID
      globalThis.crypto.randomUUID = undefined;
      expect(newListItemId()).toMatch(UUID_V4);
    } finally {
      globalThis.crypto.randomUUID = original;
    }
  });
});
