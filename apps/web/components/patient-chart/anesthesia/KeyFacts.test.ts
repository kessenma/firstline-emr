// components/patient-chart/anesthesia/KeyFacts.test.ts
// The assessment's key facts under the header of an open case and on the printed page, and the
// tick "Airway expected to be difficult" on the assessment form. Read from the rendered text.
// Made-up people and a made-up case only.
import { describe, expect, test } from "bun:test";
import React from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { NO_ASSESSMENT, NO_KEY_FACTS, caseView, type AnesthesiaAssessmentRow } from "@firstline/shared/anesthesia";
import { at } from "@firstline/shared/anesthesia/testing";
import { AnesthesiaPrintSheet } from "./AnesthesiaPrintSheet";
import { AssessmentCard } from "./AssessmentCard";
import { AssessmentForm } from "./AssessmentForm";
import { CaseRecordView } from "./CaseRecordView";
import { KEY_FACTS_LABEL, KeyFacts, KeyFactsPrintLine, keyFactsOfView } from "./KeyFacts";
import { madeUpAssessment, madeUpCase } from "./testing/madeUpCase";

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

const assessed = (over: Partial<AnesthesiaAssessmentRow> = {}) =>
  madeUpAssessment({
    asaClass: 3,
    airway: { mallampati: "3", mouth_opening: "limited", neck_movement: "normal", expected_difficult: "yes" },
    history: { diabetes: "yes", blood_pressure: "yes", smoker: "no" },
    ...over,
  });

const view = (patientAssessments: AnesthesiaAssessmentRow[]) =>
  caseView({ response: madeUpCase(), templates: [], drugs: [], patientAssessments, weightKg: 62, nowMs: at("20:00") });

const screen = (patientAssessments: AnesthesiaAssessmentRow[]) =>
  renderToStaticMarkup(React.createElement(CaseRecordView, { view: view(patientAssessments), weightLine: "62 kg", allergyLine: "No known allergies" }));

const paper = (patientAssessments: AnesthesiaAssessmentRow[]) =>
  renderToStaticMarkup(
    React.createElement(AnesthesiaPrintSheet, {
      view: view(patientAssessments),
      patient: { name: "Made-up Patient" },
      weightLine: "62 kg",
      allergyLine: "No known allergies",
      organization: "Made-up Clinic",
      printedAt: "3 Mar 2026 20:00",
    }),
  );

const LINE = "ASA III · Mallampati III · Mouth opening limited · Airway expected to be difficult · High blood pressure · Diabetes";

describe("the key facts line of an open case", () => {
  test("under the header: the class, the findings that are not normal, the tick, the history answered yes", () => {
    const html = screen([assessed()]);
    const header = html.split("data-case-header")[1].split("data-case-before")[0];
    expect(text(header)).toContain(`${KEY_FACTS_LABEL} ${LINE}`);
    // Above the header's facts, so it is read before them.
    expect(header.indexOf("data-key-facts")).toBeLessThan(header.indexOf("Technique"));
    expect(header.match(/data-key-facts-line/g)).toHaveLength(1);
  });

  test("no assessment, or only a struck one: the line says so", () => {
    expect(text(screen([]))).toContain(`${KEY_FACTS_LABEL} ${NO_ASSESSMENT}`);
    const struck = assessed({ status: "entered_in_error", struckAt: "2026-03-03T10:00:00.000Z", struckByName: "Dr Test" });
    expect(text(screen([struck]))).toContain(`${KEY_FACTS_LABEL} ${NO_ASSESSMENT}`);
    expect(text(screen([struck]))).not.toContain("Airway expected to be difficult");
  });

  test("an assessment with nothing to list says that, never an empty line", () => {
    const plain = assessed({ asaClass: null, airway: { mouth_opening: "normal", teeth: "nothing" }, history: { diabetes: "no" } });
    expect(text(screen([plain]))).toContain(`${KEY_FACTS_LABEL} ${NO_KEY_FACTS}`);
  });

  test("the line is read from the assessment the Before part shows, not from another one", () => {
    const older = assessed({ id: "a-older", happenedAt: "2026-03-03T07:00:00.000Z", asaClass: 1, airway: {}, history: {} });
    const shown = view([older, assessed()]);
    expect(shown.assessment?.id).toBe("assessment-1");
    expect(keyFactsOfView(shown.assessment).assessmentId).toBe("assessment-1");
    expect(keyFactsOfView(null).line).toBe(NO_ASSESSMENT);
  });

  test("an old assessment without the tick says nothing about the airway being difficult", () => {
    const old = assessed({ airway: { mallampati: "4", mouth_opening: "limited", neck_movement: "limited" } });
    const shown = text(screen([old]));
    expect(shown).toContain("ASA III · Mallampati IV · Mouth opening limited · Neck movement limited · High blood pressure · Diabetes");
    expect(shown).not.toContain("expected to be difficult");
  });

  test("answered no: the Before part says so, the key facts line does not list it", () => {
    const html = screen([assessed({ airway: { mallampati: "2", expected_difficult: "no" } })]);
    expect(text(html.split("data-case-header")[1].split("data-case-before")[0])).not.toContain("expected to be difficult");
    expect(text(html.split("data-case-before")[1])).toContain("Airway expected to be difficult: no");
  });
});

describe("the same line on the printed page", () => {
  test("one line under the page's title, in the same words", () => {
    const html = paper([assessed()]);
    expect(text(html)).toContain(`${KEY_FACTS_LABEL}: ${LINE}`);
    expect(html.match(/data-key-facts-line/g)).toHaveLength(1);
    expect(html.indexOf("data-key-facts")).toBeLessThan(html.indexOf("Patient and assessment before"));
    expect(text(paper([]))).toContain(`${KEY_FACTS_LABEL}: ${NO_ASSESSMENT}`);
  });

  test("the screen and the page say the same line for the same case", () => {
    const grab = (html: string) => /data-key-facts-line[^>]*>([^<]*)</.exec(html)?.[1];
    expect(grab(screen([assessed()]))).toBe(grab(paper([assessed()])));
    expect(grab(screen([]))).toBe(grab(paper([])));
  });
});

describe("no colour and no icon judges a value", () => {
  test("the two drawings of the line carry no status colour, whatever the assessment says", () => {
    const worst = assessed({ asaClass: 5, asaEmergency: true });
    const html =
      renderToStaticMarkup(React.createElement(KeyFacts, { assessment: worst })) +
      renderToStaticMarkup(React.createElement(KeyFactsPrintLine, { assessment: worst, style: {} }));
    expect(html).not.toMatch(/red|amber|emerald|green|yellow|orange|destructive|warning|success|<svg/);
    const mild = renderToStaticMarkup(React.createElement(KeyFacts, { assessment: assessed({ asaClass: 1, airway: {}, history: {} }) }));
    const classes = (markup: string) => (markup.match(/class="[^"]*"/g) ?? []).join(" ");
    expect(classes(renderToStaticMarkup(React.createElement(KeyFacts, { assessment: worst })))).toBe(classes(mild));
  });

  test("the component file reads the facts and compares nothing", () => {
    const source = readFileSync(join(import.meta.dir, "KeyFacts.tsx"), "utf8").replace(/\/\/.*$/gm, "");
    expect(source).not.toMatch(/mallampati|asaClass|>=|<=|limit/i);
  });
});

describe("the tick on the assessment form", () => {
  const form = (replaces: AnesthesiaAssessmentRow | null) =>
    renderToStaticMarkup(
      React.createElement(AssessmentForm, { patientId: "patient-1", replaces, weightLine: "62 kg", allergyLine: "No known allergies", onSaved: () => {}, onCancel: () => {} }),
    );
  const tickOf = (html: string) => /<span>Airway expected to be difficult<\/span><select[^>]*>(.*?)<\/select>/.exec(html)?.[1] ?? "";

  test("a new assessment asks it among the airway findings: not recorded, yes or no", () => {
    const options = tickOf(form(null));
    expect(text(options).trim()).toBe("Not recorded Yes No");
    expect(options).toMatch(/<option value="" selected="">Not recorded<\/option>/);
  });

  test("a correction starts from the stored answer", () => {
    expect(tickOf(form(assessed()))).toMatch(/<option value="yes" selected="">Yes<\/option>/);
    expect(tickOf(form(assessed({ airway: { mallampati: "4" } })))).toMatch(/<option value="" selected="">Not recorded<\/option>/);
  });

  test("the stored assessment shows the answer in the form's words", () => {
    const card = (row: AnesthesiaAssessmentRow) => text(renderToStaticMarkup(React.createElement(AssessmentCard, { row })));
    expect(card(assessed())).toContain("Airway expected to be difficult: yes");
    expect(card(assessed({ airway: { mallampati: "4" } }))).not.toContain("expected to be difficult");
  });
});
