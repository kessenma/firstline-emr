// components/patient-chart/anesthesia/anesthesiaViews.test.ts
// What the anesthesia screens of the web chart say, read from their rendered text: the case
// view, the page, the printed sheet, a stored assessment, the form and the two marks.
// Made-up people and a made-up case only.
import { describe, expect, test } from "bun:test";
import React from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import {
  CHECKLIST_CREDIT,
  CLEARED_STATUS,
  NO_SEPARATE_WATCHER,
  caseView,
  type PatientClearanceResponse,
} from "@firstline/shared/anesthesia";
import { at } from "@firstline/shared/anesthesia/testing";
import { ANESTHESIA_BADGE_LABEL, ANESTHESIA_BETA_NOTE, ANESTHESIA_BETA_PRINT_NOTE, BETA_BADGE_LABEL } from "@firstline/shared/beta-features";
import { AnesthesiaPageGrid, PAGE_KEY_LINE } from "./AnesthesiaPageGrid";
import { AnesthesiaPrintSheet } from "./AnesthesiaPrintSheet";
import { AssessmentCard } from "./AssessmentCard";
import { AssessmentForm } from "./AssessmentForm";
import { BetaBadge, ChartSectionBetaBadge } from "./BetaBadge";
import { CaseRecordView } from "./CaseRecordView";
import { ClearanceMarksView } from "./ClearanceMarks";
import { madeUpAssessment, madeUpCase } from "./testing/madeUpCase";
import { PRINT_MIN_PT } from "@firstline/shared/theme";
import { SHEET_SMALLEST_PT, SMALLEST_SHEET_SCALE } from "@/lib/anesthesia/pageLayout";

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

const view = (over: Parameters<typeof madeUpCase>[0] = {}) =>
  caseView({
    response: madeUpCase(over),
    templates: [],
    drugs: [],
    patientAssessments: [madeUpAssessment()],
    weightKg: 62,
    nowMs: at("20:00"),
  });

const WEIGHT = "62 kg, weighed 1 Mar 2026";
const ALLERGY = "Allergy: made-up-cillin";

describe("the case view", () => {
  const html = renderToStaticMarkup(React.createElement(CaseRecordView, { view: view(), weightLine: WEIGHT, allergyLine: ALLERGY }));
  const shown = text(html);

  test("the header: weight with its date, allergies, technique, staffing, who charted", () => {
    expect(shown).toContain("Made-up tibial nail");
    expect(shown).toContain(WEIGHT);
    expect(shown).toContain(ALLERGY);
    expect(shown).toContain("Spinal");
    expect(shown).toContain("Dr Made-up Charter");
    expect(shown).toContain("Surgeon: Dr Made-up Surgeon (14:00 to 15:30)");
  });

  test("monitors with the reason for each one not in use", () => {
    expect(shown).toContain("Pulse oximeter: in use");
    expect(shown).toMatch(/ECG[^:]*: not in use \(Not available here\)/);
  });

  test('says "No separate person watching" when so', () => {
    expect(shown).toContain(NO_SEPARATE_WATCHER);
    const withWatcher = renderToStaticMarkup(
      React.createElement(CaseRecordView, { view: view({ noSeparateWatcher: false }), weightLine: WEIGHT, allergyLine: ALLERGY }),
    );
    expect(text(withWatcher)).not.toContain(NO_SEPARATE_WATCHER);
  });

  test("a struck entry is drawn struck through beside the entry that replaced it", () => {
    const struck = html.split('data-entry="d-wrong"')[1].split("</li>")[0];
    expect(struck).toContain('data-entry-struck="yes"');
    expect(struck).toContain("line-through");
    expect(text(struck)).toContain("Madeupcaine 70 mg");
    expect(text(struck)).toContain("Struck through by Dr Made-up Charter at 14:07");
    expect(text(struck)).toMatch(/Replaced by: 14:05 Madeupcaine 50 mg/);
    const replacement = html.split('data-entry="d-right"')[1].split("</li>")[0];
    expect(replacement).toContain('data-entry-struck="no"');
    expect(replacement).not.toContain("line-through");
    expect(text(replacement)).toContain("corrects: 14:05 Madeupcaine 70 mg");
  });

  test("totals leave the struck dose out", () => {
    const totals = text(html.split("data-case-totals")[1].split("</section>")[0]);
    expect(totals).toContain("Madeupcaine (IV) 50 mg");
    expect(totals).not.toContain("120 mg");
    expect(totals).toContain("500 ml");
    expect(totals).toContain("150 ml");
  });

  test("the three checklist pauses, the one done and the two not, with the credit line", () => {
    const pauses = text(html.split("data-case-pauses")[1].split("</section>")[0]);
    expect(pauses).toMatch(/0 of \d+ .* at 13:58/);
    expect(pauses.match(/Not done\./g)?.length).toBe(2);
    expect(pauses).toContain(CHECKLIST_CREDIT);
  });

  test("the Missing list and the signature", () => {
    const missing = text(html.split("data-case-missing")[1].split("</section>")[0]);
    expect(missing.length).toBeGreaterThan(40);
    expect(missing).not.toContain("Nothing is listed as missing.");
    expect(shown).toContain("Signed by Dr Made-up Charter on 3 Mar 2026 at 15:40");
  });

  test("the newest assessment is shown", () => {
    const before = text(html.split("data-case-before")[1].split("</section>")[0]);
    expect(before).toContain("Dr Made-up Assessor");
    expect(before).toContain("II (Mild illness, daily life not limited)");
    expect(before).toContain("Ready");
  });

  test("it is read-only: no button but the Beta badge, no field", () => {
    const buttons = html.match(/<button[^>]*>/g) ?? [];
    expect(buttons.filter((tag) => !tag.includes("data-beta-badge"))).toEqual([]);
    expect(html).not.toContain("<input");
    expect(html).not.toContain("<textarea");
    expect(html).not.toContain("<select");
  });

  test("nothing judges a reading: no alarm colour, no warning word", () => {
    // 230/15 is on the made-up record on purpose.
    const page = html.split("data-case-page")[1].split("</section>")[0];
    const entries = html.split("data-case-entries")[1].split("</section>")[0];
    for (const part of [page, entries]) {
      expect(text(part)).not.toMatch(/\b(high|low|abnormal|critical|warning|alarm|danger|normal)\b/i);
      expect(part).not.toMatch(/red-|destructive|amber-|yellow-/);
    }
    expect(text(entries)).toContain("BP 230/15");
  });
});

describe("the page", () => {
  const page = view().page;
  const html = renderToStaticMarkup(React.createElement(AnesthesiaPageGrid, { page, columnWidth: 54 }));

  test("5-minute columns, drug rows on top with totals at the right, events below", () => {
    const shown = text(html);
    expect(shown).toContain("14:00");
    expect(shown).toContain("14:05");
    const order = ["Drugs", "Madeupcaine (mg)", "Fluids and losses", "Pressure and pulse", "Events"].map((s) => shown.indexOf(s));
    expect(order.every((n) => n >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(shown).toContain("Totals");
    expect(shown).toContain("50 mg");
    expect(shown).toContain("2 g");
  });

  test("the graph has one mark per number typed, and off-scale ones carry their number", () => {
    const svg = html.split("<svg")[1].split("</svg>")[0];
    expect(svg.match(/<circle/g)?.length).toBe(3);
    expect(svg.match(/<path/g)?.length).toBe(6);
    expect(svg).toContain(">230<");
    expect(svg).toContain(">15<");
    expect(svg).not.toContain(">118<");
  });

  test("every mark is drawn in the text colour, whatever its value", () => {
    const svg = html.split("<svg")[1].split("</svg>")[0];
    const colours = new Set([...svg.matchAll(/(?:stroke|fill)="([^"]+)"/g)].map((m) => m[1]));
    expect([...colours].sort()).toEqual(["currentColor", "none"]);
  });

  test("the key says what the marks mean, so no legend is needed", () => {
    expect(PAGE_KEY_LINE).toContain("∨ systolic");
    expect(PAGE_KEY_LINE).toContain("scale 20 to 200");
  });
});

describe("the printed sheet", () => {
  const props = {
    view: view(),
    patient: { name: "Made-up Patient", recordNumber: "000123", born: "12 Apr 1990" },
    weightLine: WEIGHT,
    allergyLine: ALLERGY,
    organization: "Sample Organization",
    printedAt: "3 Mar 2026 16:02",
  };
  const html = renderToStaticMarkup(React.createElement(AnesthesiaPrintSheet, props));
  const shown = text(html);

  test("one sheet with the header facts, the page, events, totals, pauses, Missing and the signature", () => {
    for (const part of [
      "Anesthesia record",
      "Sample Organization",
      "Made-up Patient · Record no. 000123 · Born 12 Apr 1990",
      "Made-up tibial nail",
      WEIGHT,
      ALLERGY,
      NO_SEPARATE_WATCHER,
      "Not in use: ECG",
      "Madeupcaine (mg)",
      "Totals",
      "Checklist pauses",
      "Missing from the record",
      "Signed by Dr Made-up Charter on 3 Mar 2026 at 15:40",
      "Printed 3 Mar 2026 16:02",
      PAGE_KEY_LINE,
    ]) {
      expect(shown).toContain(part);
    }
    expect(html.match(/data-anesthesia-page(?!-)/g)?.length).toBe(1);
  });

  test("events are written out in words, so the sheet reads without a legend", () => {
    const events = text(html.split(">Events</div>")[1].split("Totals")[0]);
    expect(events).toContain("Anesthesia start");
    expect(events).toContain("Note: Tourniquet up");
  });

  test("the correction is on paper: the struck dose and what replaced it", () => {
    expect(shown).toMatch(/14:05 Madeupcaine 70 mg IV \(Struck through by Dr Made-up Charter at 14:07; replaced by 14:05 Madeupcaine 50 mg IV\)/);
  });

  test("it holds nothing that belongs to the screen only", () => {
    expect(html).not.toContain("<button");
    expect(html).not.toContain("print:hidden");
    expect(html).not.toContain("overflow-x-auto");
    // Paper is light whatever the theme on screen.
    expect(html).toContain("background:#fff");
  });

  test("type on paper: print roles in points, nothing under the sheet's 8 pt, no Helvetica (Phase 10)", () => {
    const sizes = [...html.matchAll(/font-size:\s*([\d.]+)(pt|px|em|rem)?/g)].map((m) => [Number(m[1]), m[2] ?? ""] as const);
    expect(sizes.length).toBeGreaterThan(10);
    for (const [value, unit] of sizes) {
      expect(unit).toBe("pt");
      expect(value).toBeGreaterThanOrEqual(SHEET_SMALLEST_PT);
    }
    // Even drawn at the smallest scale a long record may get, it stays at 7 pt or above.
    expect(Math.min(...sizes.map(([v]) => v)) * SMALLEST_SHEET_SCALE).toBeGreaterThanOrEqual(PRINT_MIN_PT);
    expect(html).not.toMatch(/Helvetica|Arial/);
  });

  test("the page on screen keeps its pixel sizes (only the printed copy uses points)", () => {
    const screen = renderToStaticMarkup(
      React.createElement(AnesthesiaPageGrid, { page: view().page, columnWidth: 40, scroll: false }),
    );
    expect(screen).toContain("font-size:12px");
    expect(screen).toContain("font-size:11px");
    expect(screen).not.toMatch(/font-size:[\d.]+pt/);
  });

  test("a long case continues on a further stretch of columns", () => {
    const base = madeUpCase();
    const late = { ...base.events[0], id: "e-end", kind: "anesthesia_end", happenedAt: new Date(at("18:55")).toISOString(), enteredAt: new Date(at("18:55")).toISOString() };
    const longView = caseView({
      response: { ...base, events: [...base.events, late] },
      templates: [],
      drugs: [],
      patientAssessments: [],
      weightKg: null,
      nowMs: at("20:00"),
    });
    const long = renderToStaticMarkup(React.createElement(AnesthesiaPrintSheet, { ...props, view: longView }));
    expect(long.match(/data-anesthesia-page(?!-)/g)?.length).toBe(2);
    expect(text(long)).toContain("Part 1 of 2:");
    expect(text(long)).toContain("No assessment before on the record.");
  });
});

describe("a stored assessment", () => {
  test("shows its lines, Ready, and who and when", () => {
    const shown = text(renderToStaticMarkup(React.createElement(AssessmentCard, { row: madeUpAssessment() })));
    expect(shown).toContain("Ready");
    expect(shown).toContain("High blood pressure");
    expect(shown).toContain("Dr Made-up Assessor, 3 Mar 2026 09:00.");
    expect(shown).toContain("Consent Noted");
  });

  test("a replaced one is struck through and says who struck it", () => {
    const html = renderToStaticMarkup(
      React.createElement(AssessmentCard, {
        row: madeUpAssessment({ status: "entered_in_error", struckByName: "Dr Made-up Assessor", struckAt: new Date(at("10:00")).toISOString() }),
      }),
    );
    expect(html).toContain('data-assessment-struck="yes"');
    expect(html).toContain("line-through");
    expect(text(html)).toContain("Struck through by Dr Made-up Assessor, 3 Mar 2026 10:00: a newer assessment replaced it.");
  });
});

describe("the assessment form", () => {
  const props = { patientId: "patient-1", weightLine: WEIGHT, allergyLine: ALLERGY, onSaved: () => {}, onCancel: () => {} };

  test("shows weight and allergies from the chart, and asks for every part", () => {
    const html = renderToStaticMarkup(React.createElement(AssessmentForm, { ...props, replaces: null }));
    const shown = text(html);
    expect(shown).toContain("New assessment");
    expect(shown).toContain(`Weight: ${WEIGHT}`);
    expect(shown).toContain(ALLERGY);
    for (const part of ["ASA class", "Emergency (E)", "Mallampati class", "Mouth opening", "Neck movement", "Teeth", "Last solid food", "Last clear fluid", "History", "Technique", "Consent noted", "Ready", "Not ready"]) {
      expect(shown).toContain(part);
    }
    expect(html.match(/name="asa-class"/g)?.length).toBe(6);
    expect(html.match(/type="datetime-local"/g)?.length).toBe(2);
    // The weight and the allergies are text, not fields: they are not copied into the form.
    const facts = html.split("data-assessment-chart-facts")[1].split("</div>")[0];
    expect(facts).not.toContain("<input");
  });

  test("a correction starts from what was written and says the old one stays", () => {
    const html = renderToStaticMarkup(React.createElement(AssessmentForm, { ...props, replaces: madeUpAssessment() }));
    const shown = text(html);
    expect(shown).toContain("Correct the assessment");
    expect(shown).toContain("The one before it stays on the record, struck through.");
    const picked = html.match(/<input[^>]*name="asa-class"[^>]*>/g)?.filter((tag) => tag.includes("checked")) ?? [];
    expect(picked).toHaveLength(1);
    expect(picked[0]).toContain('value="2"');
    expect(shown).toContain("Save the correction");
  });

  test("it has no dose field", () => {
    const html = renderToStaticMarkup(React.createElement(AssessmentForm, { ...props, replaces: null }));
    expect(text(html)).not.toMatch(/\bdose\b|\bmg\b/i);
  });
});

describe("the beta mark", () => {
  /** The badge as it is drawn: a button with the word, and the sentence for hover and tap. */
  const badges = (html: string) => html.match(/<button[^>]*data-beta-badge[^>]*>[^<]*<\/button>/g) ?? [];

  test("the badge says In review, and its hover and tap text is the agreed sentence", () => {
    const html = renderToStaticMarkup(React.createElement(BetaBadge));
    expect(badges(html)).toHaveLength(1);
    expect(text(html).trim()).toBe(ANESTHESIA_BADGE_LABEL);
    expect(ANESTHESIA_BADGE_LABEL).toBe("In review");
    expect(html).toContain(`title="${ANESTHESIA_BETA_NOTE}"`);
    // A screen reader hears the word on the badge and then the sentence behind it.
    expect(html).toContain(`aria-label="In review: ${ANESTHESIA_BETA_NOTE}"`);
    // Another feature's badge, given its own word, says that word; with no sentence it is the word alone.
    const plain = renderToStaticMarkup(React.createElement(BetaBadge, { note: null, label: BETA_BADGE_LABEL }));
    expect(text(plain).trim()).toBe("Beta");
    expect(badges(plain)).toHaveLength(0);
    expect(ANESTHESIA_BETA_NOTE).toBe("Built from research. Not yet reviewed by an anesthesiologist.");
  });

  test("the badge shows on the Anesthesia section of the chart, and on no other section", () => {
    const section = (sectionId: string) => renderToStaticMarkup(React.createElement(ChartSectionBetaBadge, { sectionId }));
    expect(badges(section("anesthesia"))).toHaveLength(1);
    for (const other of ["patient-dashboard", "clinical-lists", "visits", "notes", "medications", "media"]) {
      expect(`${other}: ${section(other)}`).toBe(`${other}: `);
    }
    // The chart draws every section header through this one component.
    const chart = readFileSync(join(import.meta.dir, "..", "PatientViewModel.tsx"), "utf8");
    expect(chart).toContain("<ChartSectionBetaBadge sectionId={section.id} />");
  });

  test("the case view: the badge beside the operation, and the sentence as a line under the header", () => {
    const html = renderToStaticMarkup(React.createElement(CaseRecordView, { view: view(), weightLine: WEIGHT, allergyLine: ALLERGY }));
    const header = html.split("data-case-header")[1].split("</section>")[0];
    expect(badges(header)).toHaveLength(1);
    expect(header).toMatch(new RegExp(`<p[^>]*data-beta-note[^>]*>${ANESTHESIA_BETA_NOTE}</p>`));
    // Above the facts, so it is read before them.
    expect(header.indexOf("data-beta-note")).toBeLessThan(header.indexOf("Technique"));
  });

  test("the assessment form carries the badge, new or a correction", () => {
    const props = { patientId: "patient-1", weightLine: WEIGHT, allergyLine: ALLERGY, onSaved: () => {}, onCancel: () => {} };
    for (const replaces of [null, madeUpAssessment()]) {
      const html = renderToStaticMarkup(React.createElement(AssessmentForm, { ...props, replaces }));
      expect(badges(html)).toHaveLength(1);
    }
  });

  test("the printed page ends with the one footer line, and has no badge (paper has no hover)", () => {
    const html = renderToStaticMarkup(
      React.createElement(AnesthesiaPrintSheet, {
        view: view(),
        patient: { name: "Made-up Patient", recordNumber: "000123", born: "12 Apr 1990" },
        weightLine: WEIGHT,
        allergyLine: ALLERGY,
        organization: "Sample Organization",
        printedAt: "3 Mar 2026 16:02",
      }),
    );
    expect(ANESTHESIA_BETA_PRINT_NOTE).toBe("Recorded with Firstline's anesthesia record (in review).");
    const shown = text(html);
    expect(shown.split(ANESTHESIA_BETA_PRINT_NOTE)).toHaveLength(2);
    // The last thing on the sheet, after the line that says when it was printed.
    expect(shown.trim().endsWith(ANESTHESIA_BETA_PRINT_NOTE)).toBe(true);
    expect(shown.indexOf("Printed 3 Mar 2026 16:02")).toBeLessThan(shown.indexOf(ANESTHESIA_BETA_PRINT_NOTE));
    expect(html).toContain("data-print-beta-note");
    expect(badges(html)).toHaveLength(0);
    expect(html).not.toContain("<button");
  });
});

describe("the two marks", () => {
  const clearance = (over: Partial<PatientClearanceResponse> = {}): PatientClearanceResponse => ({
    rule: "both",
    needed: ["triage", "anesthesia"],
    status: "Pre-Op / Not Cleared",
    triage: { cleared: false, fromStatus: false, markedByName: null, markedAt: null },
    anesthesia: { ready: false, assessmentId: null, byName: null, at: null },
    missing: ["triage", "anesthesia"],
    triageMarkByHand: true,
    ...over,
  });
  const render = (c: PatientClearanceResponse, canMark = true) =>
    renderToStaticMarkup(React.createElement(ClearanceMarksView, { clearance: c, canMark, busy: false, onTriageMark: () => {} }));

  test("both missing: says so plainly and offers triage its mark", () => {
    const html = render(clearance());
    const shown = text(html);
    expect(shown).toContain("Triage: not cleared");
    expect(shown).toContain("Anesthesia: not ready");
    expect(shown).toContain(`Still missing before the status can be set to ${CLEARED_STATUS}: "Triage: cleared" and "Anesthesia: ready".`);
    expect(shown).toContain("Mark triage cleared");
    expect(html.match(/data-clearance-mark="no"/g)?.length).toBe(2);
  });

  test("a doctor sees the marks but not the triage button", () => {
    expect(text(render(clearance(), false))).not.toContain("Mark triage cleared");
  });

  test("both in: the status can now be set", () => {
    const shown = text(
      render(
        clearance({
          triage: { cleared: true, fromStatus: false, markedByName: "Made-up Triage", markedAt: new Date(at("08:00")).toISOString() },
          anesthesia: { ready: true, assessmentId: "a", byName: "Dr Made-up Assessor", at: new Date(at("09:00")).toISOString() },
          missing: [],
        }),
      ),
    );
    expect(shown).toContain("Triage: cleared");
    expect(shown).toContain("Given by Made-up Triage, 3 Mar 2026 08:00.");
    expect(shown).toContain("Anesthesia: ready");
    expect(shown).toContain("Newest assessment by Dr Made-up Assessor, 3 Mar 2026 09:00.");
    expect(shown).toContain(`Everything asked for is in. The status can now be set to ${CLEARED_STATUS}.`);
    expect(shown).toContain("Take back the triage mark");
  });

  test("the default setting: today's meaning, no extra sentence, no button", () => {
    const html = render(
      clearance({
        rule: "triage",
        needed: ["triage"],
        status: CLEARED_STATUS,
        triage: { cleared: true, fromStatus: true, markedByName: null, markedAt: null },
        missing: [],
        triageMarkByHand: false,
      }),
    );
    const shown = text(html);
    expect(shown).toContain("Triage: cleared");
    expect(shown).toContain("From the status.");
    expect(shown).toContain("Anesthesia: not ready");
    expect(shown).toContain("Not asked for before surgery here.");
    expect(html).not.toContain("data-clearance-rule");
    expect(html).not.toContain("<button");
  });
});
