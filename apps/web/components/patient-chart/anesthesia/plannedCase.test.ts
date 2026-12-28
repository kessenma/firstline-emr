// components/patient-chart/anesthesia/plannedCase.test.ts
// A case the case list planned (no staffing mode, no monitors) on the web: the case view, the
// printed sheet and the export. What they say is held here, so a change to how such a case is
// read (packages/shared/src/anesthesia/caseShape.ts) shows up as a failing test.
// Made-up people and a made-up case only.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { caseView, type CaseRecordResponse } from "@firstline/shared/anesthesia";
import { at } from "@firstline/shared/anesthesia/testing";
import { serializeAnesthesia } from "@/lib/anesthesia/export";
import { AnesthesiaPrintSheet } from "./AnesthesiaPrintSheet";
import { CaseRecordView } from "./CaseRecordView";
import { madeUpCase } from "./testing/madeUpCase";

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

/** The made-up case as the list would have planned it: nothing chosen, nothing charted. */
function planned(): CaseRecordResponse {
  const made = madeUpCase({
    staffingMode: null,
    monitors: null,
    technique: "",
    templateKey: "",
    noSeparateWatcher: false,
    status: "planned",
    signedAt: null,
    signedById: null,
    signedByName: null,
  });
  return { ...made, staff: [], events: [], doses: [], fluids: [], readings: [], checklists: [], controlledDrugs: [], assessments: [] };
}

const view = () => caseView({ response: planned(), templates: [], drugs: [], patientAssessments: [], weightKg: 62, nowMs: at("20:00") });

const MONITOR_LABELS = ["Pulse oximeter", "Blood pressure cuff", "ECG", "Capnography", "Temperature"];

describe("a planned case on the web chart", () => {
  const shown = text(renderToStaticMarkup(React.createElement(CaseRecordView, { view: view(), weightLine: "62 kg, date not recorded", allergyLine: "No known allergies" })));

  test("the case view says the staffing is not chosen yet, and claims no provider", () => {
    expect(shown).toContain("Staffing not chosen yet");
    expect(shown).not.toContain("Anesthesia provider present");
    expect(shown).not.toContain("Surgeon-led");
    expect(shown).not.toContain("Local only");
  });

  test("every monitor reads as not in use, and the Missing list asks for the reason of each", () => {
    for (const label of MONITOR_LABELS) {
      expect(shown).toContain(`${label}: no reason given for not using it`);
      expect(shown).not.toContain(`${label}: in use`);
    }
    expect(shown).toContain("No anesthesia start");
    expect(shown).toContain("No dose charted");
  });
});

describe("a planned case on the printed sheet", () => {
  const html = renderToStaticMarkup(
    React.createElement(AnesthesiaPrintSheet, {
      view: view(),
      patient: { name: "Made-up Patient", recordNumber: null, born: null },
      weightLine: "62 kg, date not recorded",
      allergyLine: "No known allergies",
      organization: "Made-up Clinic",
      printedAt: "3 Mar 2026 20:00",
    }),
  );
  const printed = text(html);

  test("the staffing is printed as not chosen yet", () => {
    expect(printed).toContain("Staffing: Staffing not chosen yet");
    expect(printed).not.toContain("Anesthesia provider present");
  });

  test("no monitor is printed as in use, and each is listed with no reason given", () => {
    expect(printed).toContain("In use: none");
    for (const label of MONITOR_LABELS) expect(printed).toContain(`Not in use: ${label} (no reason given)`);
  });

  test("the Missing block lists a line for each monitor", () => {
    const missing = printed.split("Missing from the record")[1] ?? "";
    for (const label of MONITOR_LABELS) expect(missing).toContain(`– ${label}: no reason given for not using it`);
  });
});

describe("a planned case in the export", () => {
  test("the export sends the case as stored: both stay null, in full and in anonymous", () => {
    for (const mode of ["full", "anon"] as const) {
      const [sent] = serializeAnesthesia([planned()], mode);
      expect(sent.case.staffingMode).toBeNull();
      expect(sent.case.monitors).toBeNull();
      expect(sent.case.status).toBe("planned");
    }
  });
});
