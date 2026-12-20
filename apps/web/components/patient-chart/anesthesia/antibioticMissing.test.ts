// components/patient-chart/anesthesia/antibioticMissing.test.ts
// The "antibiotic before incision" line of the Missing list, as the case view and the printed
// sheet show it: an antibiotic the organization marked on its own drug list counts, and the
// line says only what the app knows. Also the staffing line of a surgeon-led case with nobody
// separate watching. Made-up people, drugs and a made-up case only.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NO_SEPARATE_WATCHER, caseView, type DrugListRow } from "@firstline/shared/anesthesia";
import { at, dose, iso } from "@firstline/shared/anesthesia/testing";
import { AnesthesiaPrintSheet } from "./AnesthesiaPrintSheet";
import { CaseRecordView } from "./CaseRecordView";
import { madeUpAssessment, madeUpCase } from "./testing/madeUpCase";

const LINE = "No dose marked as an antibiotic before incision";
const OLD_LINE = "No antibiotic charted before incision";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");

/** The organization's own list: Samplecillin, marked as an antibiotic by an admin. */
const OWN_LIST: DrugListRow[] = [
  {
    id: "drug-1",
    key: "samplecillin",
    name: "Samplecillin",
    strengths: [],
    unit: "g",
    route: "IV",
    drugClass: null,
    controlled: false,
    antibiotic: true,
    active: true,
    position: 0,
    updatedById: null,
    updatedByName: null,
    createdAt: iso("09:00"),
    updatedAt: iso("09:00"),
  },
];

/** The made-up case (incision at 14:20) with its antibiotic dose charted this way. */
function screens(drugs: readonly DrugListRow[], abx: { drugKey: string | null; clock: string }) {
  const base = madeUpCase();
  const doses = base.doses.map((d) =>
    d.id === "d-abx" ? { ...d, ...dose("Samplecillin", 2, "g", abx.clock, { id: "d-abx", drugKey: abx.drugKey }) } : d,
  );
  const view = caseView({
    response: { ...base, doses },
    templates: [],
    drugs,
    patientAssessments: [madeUpAssessment()],
    weightKg: 62,
    nowMs: at("20:00"),
  });
  const shown = renderToStaticMarkup(React.createElement(CaseRecordView, { view, weightLine: "62 kg", allergyLine: "No allergies listed" }));
  const printed = renderToStaticMarkup(
    React.createElement(AnesthesiaPrintSheet, {
      view,
      patient: { name: "Made-up Patient", recordNumber: "000123", born: "12 Apr 1990" },
      weightLine: "62 kg",
      allergyLine: "No allergies listed",
      organization: "Sample Organization",
      printedAt: "3 Mar 2026 16:02",
    }),
  );
  return { missing: text(shown.split("data-case-missing")[1].split("</section>")[0]), shown: text(shown), printed: text(printed) };
}

describe("an antibiotic the organization marked counts in the Missing list", () => {
  test("charted before incision from the organization's marked drug: the line is gone, on screen and on paper", () => {
    const s = screens(OWN_LIST, { drugKey: "samplecillin", clock: "14:02" });
    expect(s.missing).not.toContain(LINE);
    expect(s.printed).not.toContain(LINE);
    // The dose itself is on both.
    expect(s.shown).toContain("Samplecillin");
    expect(s.printed).toContain("Samplecillin");
  });

  test("charted after incision: the line stays", () => {
    const s = screens(OWN_LIST, { drugKey: "samplecillin", clock: "14:30" });
    expect(s.missing).toContain(LINE);
    expect(s.printed).toContain(LINE);
  });

  test("typed free, with no drug from the list: the line stays and claims no more than the app knows", () => {
    const s = screens(OWN_LIST, { drugKey: null, clock: "14:02" });
    expect(s.missing).toContain(LINE);
    expect(s.printed).toContain(LINE);
    expect(s.missing).not.toContain(OLD_LINE);
    expect(s.printed).not.toContain(OLD_LINE);
  });

  test("the built-in Antibiotic button still clears it, with or without an organization list", () => {
    for (const drugs of [[], OWN_LIST]) {
      const s = screens(drugs, { drugKey: "antibiotic", clock: "14:02" });
      expect(s.missing).not.toContain(LINE);
      expect(s.printed).not.toContain(LINE);
    }
  });
});

describe("a surgeon-led case with nobody separate watching", () => {
  test("neither the case view nor the printed sheet says \"with a watcher\"", () => {
    // The made-up case is surgeon-led with noSeparateWatcher set.
    const s = screens([], { drugKey: null, clock: "14:02" });
    for (const page of [s.shown, s.printed]) {
      expect(page).not.toContain("with a watcher");
      expect(page).toContain("Surgeon-led");
      expect(page).toContain(NO_SEPARATE_WATCHER);
    }
  });
});
