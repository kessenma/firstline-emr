// components/patient-chart/PatientNotes/forms/FillFromCase.test.ts
// "Fill from the case" in a procedure note: what is drawn, and when nothing is. What the fill
// writes (Procedure Name only when empty, the block in Notes once) is held by the tests of
// fillNoteFromCase in packages/shared/src/anesthesia/facts.test.ts; this file reads the screen.
import { describe, expect, test } from "bun:test";
import React from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { ANESTHESIA_BADGE_LABEL, ANESTHESIA_BETA_NOTE, ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import { DEFAULT_ORG_PROFILE, OrgProvider } from "@/components/org/OrgProvider";
import {
  FILL_AGAIN,
  FILL_BUTTON,
  FILL_FAILED,
  FILL_KEEPS_NO_LINK,
  FILL_LEAVE,
  FILL_PICK,
  FillFromCase,
  FillFromCaseView,
  fillAskMessage,
  fillDoneMessage,
  type FillFromCaseViewProps,
} from "./FillFromCase";

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

const nothing = () => {};
const base: FillFromCaseViewProps = {
  choices: [{ id: "case-1", label: "3 Mar 2026 · Made-up tibial nail" }],
  picking: false,
  busy: false,
  askingDay: null,
  done: null,
  failed: false,
  onTap: nothing,
  onPick: nothing,
  onAgain: nothing,
  onLeave: nothing,
};
const draw = (over: Partial<FillFromCaseViewProps> = {}) => renderToStaticMarkup(React.createElement(FillFromCaseView, { ...base, ...over }));
const two = [
  { id: "case-2", label: "9 Mar 2026 · Made-up second operation" },
  { id: "case-1", label: "3 Mar 2026 · Made-up tibial nail" },
];

describe("the button", () => {
  test("a patient with no case that has started: nothing is drawn", () => {
    expect(draw({ choices: [] })).toBe("");
    expect(draw({ choices: [], done: "x", failed: true, askingDay: "3 Mar 2026" })).toBe("");
  });

  test("one started case: the button, with the Beta mark and its sentence beside it", () => {
    const html = draw();
    expect(text(html)).toContain(`${FILL_BUTTON} ${ANESTHESIA_BADGE_LABEL}`);
    expect(html).toContain(`title="${ANESTHESIA_BETA_NOTE}"`);
    expect(html).not.toContain("data-fill-pick");
    // The mark is beside the button, never inside it: a button inside a button cannot be pressed.
    expect(html).not.toMatch(/<button[^>]*>[^<]*<button/);
  });

  test("several cases: a pick list by day and operation, newest first as handed in", () => {
    expect(draw({ choices: two })).not.toContain("data-fill-pick");
    const html = draw({ choices: two, picking: true });
    const shown = text(html);
    expect(shown).toContain(FILL_PICK);
    expect(shown.indexOf("9 Mar 2026 · Made-up second operation")).toBeLessThan(shown.indexOf("3 Mar 2026 · Made-up tibial nail"));
    expect(html.match(/data-fill-choice=/g)).toHaveLength(2);
  });
});

describe("what it says after a tap", () => {
  test("filled: what was written, and that the note keeps no link", () => {
    expect(text(draw({ done: fillDoneMessage("3 Mar 2026", true) }))).toContain(
      `Procedure Name and Notes filled from the case of 3 Mar 2026. ${FILL_KEEPS_NO_LINK}`,
    );
    expect(fillDoneMessage("3 Mar 2026", false)).toBe("Notes filled from the case of 3 Mar 2026. Procedure Name was left as it is.");
  });

  test("a second tap: it says nothing was added, and asks before adding the lines again", () => {
    const html = draw({ askingDay: "3 Mar 2026" });
    const shown = text(html);
    expect(shown).toContain(fillAskMessage("3 Mar 2026"));
    expect(fillAskMessage("3 Mar 2026")).toContain("Nothing was added.");
    expect(shown).toContain(FILL_AGAIN);
    expect(shown).toContain(FILL_LEAVE);
    expect(html).not.toContain("data-fill-done");
  });

  test("the case could not be read: it says the note was not changed", () => {
    expect(text(draw({ failed: true }))).toContain(FILL_FAILED);
  });

  test("no colour says anything: the box is the same grey whatever happened", () => {
    for (const html of [draw(), draw({ askingDay: "3 Mar 2026" }), draw({ failed: true }), draw({ done: "x" })]) {
      expect(html).not.toMatch(/red-|amber-|emerald-|green-|yellow-|text-destructive|warning|success/);
    }
  });
});

describe("the beta feature", () => {
  const mounted = (betaFeatures: string[] | undefined) =>
    renderToStaticMarkup(
      React.createElement(OrgProvider, {
        profile: { ...DEFAULT_ORG_PROFILE, betaFeatures },
        children: React.createElement(FillFromCase, { patientId: "patient-1", note: { procedureName: "", notes: "" }, onChange: nothing }),
      }),
    );

  test("off, or a server that does not say: nothing is drawn", () => {
    expect(mounted(undefined)).toBe("");
    expect(mounted([])).toBe("");
  });

  test("on, before the cases are known: still nothing, so no button flashes for a patient without a case", () => {
    expect(mounted([ANESTHESIA_RECORD_FEATURE])).toBe("");
  });

  test("the cases are asked for only while the feature is on", () => {
    const source = readFileSync(join(import.meta.dir, "FillFromCase.tsx"), "utf8");
    expect(source).toContain("if (!on || !patientId) return;");
    expect(source).toContain("if (!on) return null;");
  });
});

describe("what the component may touch", () => {
  const source = readFileSync(join(import.meta.dir, "FillFromCase.tsx"), "utf8").replace(/\/\/.*$/gm, "");

  test("it writes two fields of the note through the form's own setter, and nothing else", () => {
    const written = [...source.matchAll(/onChange\("([a-zA-Z]+)"/g)].map((m) => m[1]).sort();
    expect(written).toEqual(["notes", "procedureName"]);
  });

  test("it sends nothing: three reads of the record, no write", () => {
    expect(source).not.toMatch(/method:|POST|PATCH|PUT|DELETE|saveAssessment|fetch\(/);
    for (const read of ["fetchCases(", "fetchCaseRecord(", "fetchAssessments("]) expect(source).toContain(read);
  });

  test("the procedure note's form carries the Beta mark only through this button", () => {
    const form = readFileSync(join(import.meta.dir, "ProcedureNoteView.tsx"), "utf8");
    expect(form).not.toContain("BetaBadge");
    expect(form.match(/<FillFromCase/g)).toHaveLength(1);
    expect(source.match(/<BetaBadge \/>/g)).toHaveLength(1);
  });

  test("the note's stored content gets no new key", () => {
    const types = readFileSync(join(import.meta.dir, "../../../../../../packages/shared/src/patient/note-types.ts"), "utf8");
    const body = types.split("export interface ProcedureNoteContent {")[1]?.split("\n}")[0] ?? "";
    const keys = [...body.matchAll(/^\s*([a-zA-Z0-9]+)\??:/gm)].map((m) => m[1]);
    expect(keys).toEqual(["attendingPhysician", "procedureName", "diagnosis", "cptCodes", "icd10Codes", "notes", "plan"]);
  });
});
