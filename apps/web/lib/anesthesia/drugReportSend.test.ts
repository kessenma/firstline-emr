// lib/anesthesia/drugReportSend.test.ts
// The page for local staff (docs/features/anesthesia/drugs-on-a-mission, phase DR5): what the
// page outside sign-in is given, and the rule for what a send from it may hold. No database and
// no request. Every drug is made up ("Testdrug One"), and every number is plainly a test value.
import { describe, expect, test } from "bun:test";
import { DRUG_SHEET_LIMITS } from "@firstline/shared/anesthesia";
import {
  DRUG_REPORT_LIMITS,
  LOCAL_REPORT_PAGE_FIELDS,
  LOCAL_REPORT_ROW_FIELDS,
  localReportPageOf,
  readReportSend,
  reportBodyWithinCap,
  type SheetRowFacts,
} from "./drugReportSend";

const SHEET: SheetRowFacts[] = [
  { id: "row-one", name: "Testdrug One", strength: "10 mg/ml", amountUnit: "ampoules" },
  { id: "row-two", name: "Testdrug Two", strength: null, amountUnit: null },
  { id: "row-three", name: "Testdrug Three", strength: "as typed", amountUnit: "boxes" },
];

const line = (more: Record<string, unknown> = {}) => ({ name: "Testdrug One", strength: "10 mg/ml", onSite: "yes", ...more });
const send = (more: Record<string, unknown> = {}) => ({ senderName: "Made-up Sender", lines: [line()], ...more });
const long = (n: number) => "x".repeat(n);
const read = (body: unknown) => readReportSend(body, SHEET);

describe("what the page outside sign-in is given", () => {
  test("the answer holds the fields of the plan's point 4 and no other", () => {
    // A row and a mission as the server holds them: with everything the page must never be sent.
    const row = { id: "row-one", name: "Testdrug One", strength: "10 mg/ml", amountUnit: "ampoules", amount: 111, neededAmount: 222, amountNote: "made-up note", note: "made-up note", onSiteByName: "Made-up Keeper", updatedById: "made-up-account" };
    const facts = { organizationName: "Made-up Organization", missionName: "Made-up Mission", askedByName: "Made-up Keeper", rows: [row], missionId: "made-up-mission", madeById: "made-up-account", email: "made-up@example.test", forName: "Made-up Person" };
    const page = localReportPageOf(facts);
    expect(Object.keys(page).sort()).toEqual([...LOCAL_REPORT_PAGE_FIELDS].sort());
    expect([...LOCAL_REPORT_PAGE_FIELDS].sort()).toEqual(["askedByName", "missionName", "organizationName", "rows"]);
    for (const shown of page.rows) expect(Object.keys(shown).sort()).toEqual([...LOCAL_REPORT_ROW_FIELDS].sort());
    expect([...LOCAL_REPORT_ROW_FIELDS].sort()).toEqual(["name", "strength", "unit"]);
    expect(page.rows).toEqual([{ name: "Testdrug One", strength: "10 mg/ml", unit: "ampoules" }]);
    // Nothing else the server knows is anywhere in the answer: no id, no number, no note, no account.
    const text = JSON.stringify(page);
    for (const never of ["row-one", "111", "222", "made-up note", "made-up-account", "made-up-mission", "example.test", "Made-up Person"]) expect(text).not.toContain(never);
  });
});

describe("the rule for a send", () => {
  test("a send within the rule is read whole, and a line is stored under the row the sheet holds", () => {
    const got = read(send({ senderRole: "Made-up role", lines: [line({ amount: 20, unit: "ampoules", note: "test value" }), { name: "Testdrug Two", strength: null, onSite: "no" }], added: [{ name: "Testdrug Extra", note: "test value" }] }));
    expect(got).toEqual({
      ok: true,
      value: {
        senderName: "Made-up Sender",
        senderRole: "Made-up role",
        report: {
          lines: [
            { rowId: "row-one", name: "Testdrug One", strength: "10 mg/ml", onSite: "yes", amount: 20, unit: "ampoules", note: "test value" },
            { rowId: "row-two", name: "Testdrug Two", strength: null, onSite: "no", amount: null, unit: null, note: null },
          ],
          added: [{ name: "Testdrug Extra", note: "test value" }],
        },
      },
    });
  });

  test("every text has a cap, and one character more refuses the whole send", () => {
    const caps: [string, (text: string) => unknown, number][] = [
      ["the sender's name", (text) => send({ senderName: text }), DRUG_REPORT_LIMITS.personName],
      ["the sender's role", (text) => send({ senderRole: text }), DRUG_REPORT_LIMITS.personRole],
      ["a line's note", (text) => send({ lines: [line({ note: text })] }), DRUG_REPORT_LIMITS.note],
      ["an added name", (text) => send({ added: [{ name: text }] }), DRUG_REPORT_LIMITS.addedName],
      ["an added name's note", (text) => send({ added: [{ name: "Testdrug Extra", note: text }] }), DRUG_REPORT_LIMITS.note],
    ];
    for (const [what, body, cap] of caps) {
      expect({ what, ok: read(body(long(cap))).ok }).toEqual({ what, ok: true });
      expect({ what, ok: read(body(long(cap + 1))).ok }).toEqual({ what, ok: false });
    }
    // A note is short enough to go onto a row's on-site note as it is, when a keeper takes the line.
    expect(DRUG_REPORT_LIMITS.note).toBe(DRUG_SHEET_LIMITS.amountNote);
  });

  test("at most twenty added names, each with a note and never a number", () => {
    const names = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `Testdrug Extra ${i}` }));
    expect(DRUG_REPORT_LIMITS.addedNames).toBe(20);
    expect(read(send({ added: names(20) })).ok).toBe(true);
    expect(read(send({ added: names(21) })).ok).toBe(false);
    expect(read(send({ added: [{ name: "Testdrug Extra", amount: 5 }] })).ok).toBe(false);
    expect(read(send({ added: [{ name: "Testdrug Extra", unit: "boxes" }] })).ok).toBe(false);
    expect(read(send({ added: [{ note: "no name" }] })).ok).toBe(false);
    expect(read(send({ added: [{ name: "Testdrug Extra" }, { name: "testdrug extra" }] })).ok).toBe(false);
  });

  test("a number is whole, from 1 to 999999, and only on a row with a count unit, answered Yes, in the unit that was shown", () => {
    const numbered = (amount: unknown, more: Record<string, unknown> = {}) => read(send({ lines: [line({ amount, unit: "ampoules", ...more })] }));
    for (const fine of [1, 20, 999999, "20"]) expect({ fine, ok: numbered(fine).ok }).toEqual({ fine, ok: true });
    for (const bad of [0, -3, 20.5, 1000000, "020", "2e1", "twenty", true, [20], { n: 20 }, Number.NaN]) expect({ bad: String(bad), ok: numbered(bad).ok }).toEqual({ bad: String(bad), ok: false });
    // A row without a count unit takes no number, whatever unit the send names.
    expect(read(send({ lines: [{ name: "Testdrug Two", strength: null, onSite: "yes", amount: 5, unit: "boxes" }] })).ok).toBe(false);
    expect(read(send({ lines: [{ name: "Testdrug Two", strength: null, onSite: "yes", amount: 5 }] })).ok).toBe(false);
    // A number goes with Yes only, and in the row's unit, not one typed from outside.
    expect(numbered(5, { onSite: "no" }).ok).toBe(false);
    expect(numbered(5, { onSite: "not_known" }).ok).toBe(false);
    expect(numbered(5, { unit: "boxes" }).ok).toBe(false);
    expect(numbered(5, { unit: null }).ok).toBe(false);
    // The number is stored as it was typed: nothing is rounded or cut to fit.
    const got = numbered(999999);
    expect(got.ok && got.value.report.lines[0].amount).toBe(999999);
  });

  test("a line answers a row of this sheet, each row once; any field that is not listed refuses the send", () => {
    expect(read(send({ lines: [{ name: "Testdrug Nowhere", strength: null, onSite: "yes" }] })).ok).toBe(false);
    expect(read(send({ lines: [line({ strength: "another strength" })] })).ok).toBe(false);
    expect(read(send({ lines: [line(), line()] })).ok).toBe(false);
    expect(read(send({ lines: [line({ onSite: "maybe" })] })).ok).toBe(false);
    expect(read(send({ lines: [line({ rowId: "row-two" })] })).ok).toBe(false);
    expect(read(send({ lines: [line({ needed: true })] })).ok).toBe(false);
    expect(read(send({ missionId: "made-up" })).ok).toBe(false);
    expect(read(send({ lines: Array.from({ length: SHEET.length + 1 }, () => line()) })).ok).toBe(false);
    expect(read(send({ lines: "Testdrug One" })).ok).toBe(false);
    expect(read(send({ senderName: "" })).ok).toBe(false);
    expect(read(send({ senderName: 7 })).ok).toBe(false);
    expect(read({ senderName: "Made-up Sender", lines: [], added: [] }).ok).toBe(false);
    for (const notABody of [null, undefined, "text", 5, [send()]]) expect(read(notABody).ok).toBe(false);
  });

  test("markup is kept as the text it is, and text that is not plain text is refused", () => {
    const markup = "<b onclick=x>5</b>&amp;<script>";
    const got = read(send({ senderName: markup, lines: [line({ note: markup })], added: [{ name: markup, note: markup }] }));
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    // Stored exactly as sent: not stripped, not escaped, not turned into anything.
    expect(got.value.senderName).toBe(markup);
    expect(got.value.report.lines[0].note).toBe(markup);
    expect(got.value.report.added[0]).toEqual({ name: markup, note: markup });
    for (const control of ["line\nbreak", "tab\there", "nul\u0000", "sep\u2028arator"]) {
      expect({ control: JSON.stringify(control), ok: read(send({ lines: [line({ note: control })] })).ok }).toEqual({ control: JSON.stringify(control), ok: false });
    }
  });

  test("a refusal says nothing about what was wrong and carries nothing of what was sent", () => {
    const refused = read(send({ senderName: long(DRUG_REPORT_LIMITS.personName + 1) }));
    expect(refused).toEqual({ ok: false });
  });

  test("the whole body has a size cap, counted in bytes", () => {
    expect(reportBodyWithinCap("x".repeat(DRUG_REPORT_LIMITS.bodyBytes))).toBe(true);
    expect(reportBodyWithinCap("x".repeat(DRUG_REPORT_LIMITS.bodyBytes + 1))).toBe(false);
    // A letter of more than one byte counts by its bytes, not as one character.
    expect(reportBodyWithinCap("é".repeat(DRUG_REPORT_LIMITS.bodyBytes / 2 + 1))).toBe(false);
  });
});
