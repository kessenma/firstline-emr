// components/patient-chart/Medications/GivenInTheatre.test.ts
// "Given in theatre" at the foot of the chart's Medications, read from its rendered text.
// Made-up cases; the dose numbers stand for "what someone typed".
import { describe, expect, test } from "bun:test";
import React from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { caseDay, type GivenInTheatreSource } from "@firstline/shared/anesthesia";
import { ANESTHESIA_BADGE_LABEL, ANESTHESIA_BETA_NOTE, ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import { dose, iso } from "@firstline/shared/anesthesia/testing";
import { DEFAULT_ORG_PROFILE, OrgProvider } from "@/components/org/OrgProvider";
import { GIVEN_EMPTY, GIVEN_FAILED, GIVEN_INTRO, GIVEN_LOADING, GIVEN_TITLE, GivenInTheatre, GivenInTheatreList, type GivenState } from "./GivenInTheatre";

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

const struck = { status: "entered_in_error" as const, struckAt: iso("12:00"), struckByName: "Dr Test" };
const oldCase: GivenInTheatreSource = {
  case: { id: "case-old", operation: "Made-up first operation", createdAt: iso("08:00") },
  doses: [dose("Ketamine", 50, "mg", "08:30", { id: "d-2" }), dose("Atropine", 0.5, "mg", "08:10", { id: "d-1", route: "IM" })],
};
const newCase: GivenInTheatreSource = {
  case: { id: "case-new", operation: "Made-up second operation", createdAt: iso("16:00") },
  doses: [
    dose("Fentanyl", 100, "mcg", "16:10", { id: "d-3", route: null }),
    // A struck dose can't come from the route; were one handed in, the list still leaves it out.
    dose("Ketamine", 70, "mg", "16:12", { id: "d-struck", ...struck }),
  ],
};

const draw = (state: GivenState) => renderToStaticMarkup(React.createElement(GivenInTheatreList, { state }));
const loaded = (...cases: GivenInTheatreSource[]): GivenState => ({ status: "loaded", cases });

describe("the list", () => {
  const html = draw(loaded(oldCase, newCase));
  const shown = text(html);

  test("the title with the In review mark and its sentence, and one line saying what the list is", () => {
    expect(shown).toContain(`${GIVEN_TITLE} ${ANESTHESIA_BADGE_LABEL}`);
    expect(ANESTHESIA_BADGE_LABEL).toBe("In review");
    expect(html).toContain(`title="${ANESTHESIA_BETA_NOTE}"`);
    expect(ANESTHESIA_BETA_NOTE).toBe("Built from research. Not yet reviewed by an anesthesiologist.");
    expect(shown).toContain(GIVEN_INTRO);
  });

  test("one line per dose: the time, the drug with the dose and unit as typed, the route", () => {
    expect(shown).toContain("08:10 Atropine 0.5 mg IM");
    expect(shown).toContain("08:30 Ketamine 50 mg IV");
    expect(shown).toContain("16:10 Fentanyl 100 mcg Route not recorded");
    expect(html.match(/data-given-dose=/g)).toHaveLength(3);
  });

  test("grouped under the case and its day, newest case first, each case in the order given", () => {
    expect(html.match(/data-given-case=/g)).toHaveLength(2);
    expect(shown).toContain(`${caseDay(newCase.case)} · Made-up second operation`);
    expect(shown.indexOf("Made-up second operation")).toBeLessThan(shown.indexOf("Made-up first operation"));
    expect(shown.indexOf("Atropine")).toBeLessThan(shown.indexOf("Ketamine 50 mg"));
  });

  test("a struck dose is absent", () => {
    expect(html).not.toContain("d-struck");
    expect(shown).not.toContain("70");
    expect(html).not.toContain("line-through");
  });

  test("nothing is added up and nothing can be pressed but the Beta mark", () => {
    expect(shown).not.toMatch(/total|sum|altogether/i);
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).not.toMatch(/<input|<select|<textarea|<a /);
  });

  test("no colour says anything about a dose", () => {
    expect(html).not.toMatch(/red-|amber-|emerald-|green-|yellow-|destructive|warning|success/);
  });
});

describe("with nothing to list", () => {
  test("no case, or cases with no dose left: \"Nothing charted in theatre.\"", () => {
    expect(GIVEN_EMPTY).toBe("Nothing charted in theatre.");
    expect(text(draw(loaded()))).toContain(GIVEN_EMPTY);
    const onlyStruck: GivenInTheatreSource = { case: oldCase.case, doses: [dose("Ketamine", 13, "mg", "08:05", { ...struck })] };
    const html = draw(loaded(onlyStruck));
    expect(text(html)).toContain(GIVEN_EMPTY);
    expect(html).not.toContain("data-given-case");
  });

  test("while loading and when the read fails it says so, and never says nothing was charted", () => {
    expect(text(draw({ status: "loading" }))).toContain(GIVEN_LOADING);
    expect(text(draw({ status: "loading" }))).not.toContain(GIVEN_EMPTY);
    expect(text(draw({ status: "failed" }))).toContain(GIVEN_FAILED);
    expect(text(draw({ status: "failed" }))).not.toContain(GIVEN_EMPTY);
  });
});

describe("the beta feature", () => {
  const mounted = (betaFeatures: string[] | undefined) =>
    renderToStaticMarkup(
      React.createElement(OrgProvider, { profile: { ...DEFAULT_ORG_PROFILE, betaFeatures }, children: React.createElement(GivenInTheatre, { patientId: "patient-1" }) }),
    );

  test("off, or a server that does not say: nothing is drawn, not even the title", () => {
    expect(mounted(undefined)).toBe("");
    expect(mounted([])).toBe("");
    expect(mounted(["something_else"])).toBe("");
  });

  test("on: the list is drawn", () => {
    expect(text(mounted([ANESTHESIA_RECORD_FEATURE]))).toContain(GIVEN_TITLE);
  });

  test("the read is asked for only while the feature is on", () => {
    const source = readFileSync(join(import.meta.dir, "GivenInTheatre.tsx"), "utf8");
    expect(source).toContain("if (!on || !patientId) return;");
    expect(source).toContain("if (!on) return null;");
  });
});

describe("the mount", () => {
  test("Medications draws it once, at its foot, after the orders", () => {
    const source = readFileSync(join(import.meta.dir, "MedicationsView.tsx"), "utf8");
    expect(source.match(/<GivenInTheatre /g)).toHaveLength(1);
    expect(source.indexOf("<GivenInTheatre ")).toBeGreaterThan(source.indexOf("<MedOrderView"));
    expect(source.indexOf("<GivenInTheatre ")).toBeGreaterThan(source.indexOf("<PreviousMedicationsView"));
  });

  test("the component writes nowhere: it asks one read and holds no form", () => {
    const source = readFileSync(join(import.meta.dir, "GivenInTheatre.tsx"), "utf8").replace(/\/\/.*$/gm, "");
    expect(source).not.toMatch(/method:|POST|PATCH|rx-order|med-order|onSubmit/);
    expect(source.match(/fetchGivenInTheatre\(/g)).toHaveLength(1);
  });
});
