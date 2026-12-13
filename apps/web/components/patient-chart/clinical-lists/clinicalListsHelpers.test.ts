import { describe, expect, test } from "bun:test";
import { CODE_SYSTEMS, type ListItemRow } from "@firstline/shared/clinical";
// The helpers shared with the phone are tested in packages/shared/src/clinical/chart.test.ts;
// this file covers the web-only ones and checks that the re-exports stay in place.
import * as helpers from "./clinicalListsHelpers";
import { mergeRows, problemFromIcd10, problemWithCode, summaryOneLine } from "./clinicalListsHelpers";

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

describe("re-exports", () => {
  test("the shared chart helpers are still importable from here", () => {
    for (const name of [
      "CHART_LIST_KINDS",
      "KIND_COPY",
      "SEVERITY_LABELS",
      "allergyState",
      "buildCreateInput",
      "buildUpdate",
      "detailLine",
      "displayCode",
      "draftFromItem",
      "emptyDraft",
      "groupForKind",
      "isFromOldRecord",
      "noKnownAllergiesInput",
      "sortByCreated",
      "sourceLabel",
      "statusChange",
      "todayISO",
    ]) {
      expect((helpers as Record<string, unknown>)[name]).toBeDefined();
    }
  });
});

describe("add to problem list", () => {
  test("finds an existing coded problem, case-insensitive, ignoring removed rows", () => {
    const items = [
      row({ code: "e11.9", codeSystem: CODE_SYSTEMS.icd10cm }),
      row({ code: "I10", codeSystem: CODE_SYSTEMS.icd10cm, status: "entered_in_error" }),
    ];
    expect(problemWithCode(items, "E11.9")).not.toBeNull();
    expect(problemWithCode(items, "I10")).toBeNull();
  });
  test("builds a coded problem from a note's pick", () => {
    expect(problemFromIcd10({ code: "I10", description: "Essential (primary) hypertension" })).toMatchObject({
      kind: "problem",
      text: "Essential (primary) hypertension",
      code: "I10",
      codeSystem: CODE_SYSTEMS.icd10cm,
      status: "active",
    });
  });
});

describe("summaryOneLine and mergeRows", () => {
  test("joins summary lines with the split separator", () => {
    expect(summaryOneLine("Metformin 500 mg, twice daily\nAspirin")).toBe("Metformin 500 mg, twice daily; Aspirin");
    expect(summaryOneLine("  \n ")).toBeNull();
    expect(summaryOneLine(null)).toBeNull();
  });
  test("server rows replace by id", () => {
    const a = row({ text: "A" });
    const merged = mergeRows([a], [{ ...a, text: "A2" }, row({ text: "B" })]);
    expect(merged.map((r) => r.text)).toEqual(["A2", "B"]);
  });
});
