// components/anesthesia-drugs/MissionDrugsView.test.ts
// A mission's Drugs page (phase DR1), read from its rendered text. Made-up lines: the drugs are
// not drugs and every number is a test value.
import { describe, expect, test } from "bun:test";
import React from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { ANESTHESIA_BADGE_LABEL, ANESTHESIA_BETA_NOTE, ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import { DEFAULT_ORG_PROFILE, OrgProvider } from "@/components/org/OrgProvider";
import { countAskedFor } from "@/lib/anesthesia/missionAskedFor";
import type { MissionDrugsResponse } from "@/lib/anesthesia/missionDrugsShape";
import { MissionDrugsButton } from "./MissionDrugsButton";
import { MissionDrugsView, type MissionDrugsState } from "./MissionDrugsView";

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

const SENTENCE = "Read from the records and the requests. Nothing here is a count of what is in the store room.";

const drugs: MissionDrugsResponse = {
  used: [
    { drug: "Testdrug One", drugKey: "testdrug_one", unit: "mg", sum: "1.30", cases: 2 },
    { drug: "Testdrug One", drugKey: "testdrug_one", unit: "ml", sum: "2", cases: 1 },
    { drug: "Typed Testdrug", drugKey: null, unit: "mg", sum: "900", cases: 1 },
  ],
  dripTotals: [{ drug: "Testdrug One", drugKey: "testdrug_one", total: "4.5", unit: "mg" }],
  askedFor: [
    { name: "Testmed Alpha", requests: 2 },
    { name: "Testmed Bravo", requests: 1 },
  ],
};

const withRecord = (on: boolean, child: React.ReactElement) =>
  React.createElement(OrgProvider, { profile: { ...DEFAULT_ORG_PROFILE, betaFeatures: on ? [ANESTHESIA_RECORD_FEATURE] : [] }, children: child });
const draw = (state: MissionDrugsState, on = true) =>
  renderToStaticMarkup(withRecord(on, React.createElement(MissionDrugsView, { missionName: "Made-up Mission", state })));

describe("the page", () => {
  const html = draw({ status: "loaded", drugs });
  const shown = text(html);

  test("with the anesthesia record off the page draws nothing, whatever it was handed", () => {
    expect(draw({ status: "loaded", drugs }, false)).toBe("");
    expect(draw({ status: "loading" }, false)).toBe("");
  });

  test("the title with the In review mark, the mission, the sentence word for word, and the record's line", () => {
    expect(shown).toContain(`Drugs ${ANESTHESIA_BADGE_LABEL}`);
    expect(ANESTHESIA_BADGE_LABEL).toBe("In review");
    expect(shown).toContain("Made-up Mission");
    expect(shown).toContain(SENTENCE);
    expect(html.match(/data-mission-drugs-sentence/g)).toHaveLength(1);
    expect(shown).toContain(ANESTHESIA_BETA_NOTE);
    expect(ANESTHESIA_BETA_NOTE).toBe("Built from research. Not yet reviewed by an anesthesiologist.");
    expect(shown).not.toMatch(/\bbeta\b/i);
  });

  test("used: one line per drug and unit, the sum drawn as it came, and the number of cases", () => {
    expect(html.match(/data-used-line/g)).toHaveLength(3);
    // "1.30" stays "1.30": the page rounds nothing and reformats nothing.
    expect(shown).toContain("Testdrug One 1.30 mg 2 cases");
    expect(shown).toContain("Testdrug One 2 ml 1 case ");
    expect(shown).toContain("Typed Testdrug 900 mg 1 case ");
    // The lines keep the order they came in: the page sorts nothing, least of all by a number.
    expect(shown.indexOf("1.30 mg")).toBeLessThan(shown.indexOf("2 ml"));
    expect(shown.indexOf("2 ml")).toBeLessThan(shown.indexOf("900 mg"));
  });

  test("drip totals stand apart, one line each, and are not in the doses", () => {
    expect(html.match(/data-drip-line/g)).toHaveLength(1);
    const drips = text(html.slice(html.indexOf('data-mission-drugs-part="drips"'), html.indexOf('data-mission-drugs-part="asked"')));
    expect(drips).toContain("Testdrug One 4.5 mg");
    expect(drips).toContain("They are not added up and are not part of the doses above.");
    // No figure on the page is the doses and a drip together (1.30 + 4.5).
    expect(shown).not.toContain("5.8");
  });

  test("asked for: the name as typed and how many requests name it", () => {
    expect(html.match(/data-asked-line/g)).toHaveLength(2);
    expect(shown).toContain("Testmed Alpha 2 requests");
    expect(shown).toContain("Testmed Bravo 1 request ");
  });

  test("no number is a suggestion: no word of need, no forecast, no colour, and nothing to press but the mark", () => {
    expect(shown).not.toMatch(/needed|need\b|forecast|suggest|recommend|should|short by|order more|bring|low\b|enough/i);
    expect(html).not.toMatch(/red-|amber-|emerald-|green-|yellow-|destructive|warning|success|font-bold/);
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).not.toMatch(/<input|<select|<textarea|<a /);
  });

  test("the page works nothing out: its source adds, converts and sorts nothing", () => {
    const source = readFileSync(join(import.meta.dir, "MissionDrugsView.tsx"), "utf8").replace(/\/\/.*$/gm, "");
    expect(source).not.toMatch(/Number\(|parseFloat|parseInt|\.reduce\(|\.sort\(|toFixed|Math\.|clinicalNumber| \+ line\./);
  });
});

describe("with nothing to list, loading and failing", () => {
  test("each part says it holds nothing, in its own words", () => {
    const shown = text(draw({ status: "loaded", drugs: { used: [], dripTotals: [], askedFor: [] } }));
    expect(shown).toContain("No dose on this mission's records.");
    expect(shown).toContain("No drip total on this mission's records.");
    expect(shown).toContain("No request names a medicine.");
    expect(shown).toContain(SENTENCE);
  });

  test("while loading and when the read fails it says so, and never says there is nothing", () => {
    for (const [state, words] of [
      [{ status: "loading" }, "Loading this mission's drugs…"],
      [{ status: "failed" }, "This mission's drugs could not be loaded."],
    ] as const) {
      const shown = text(draw(state));
      expect(shown).toContain(words);
      expect(shown).toContain(SENTENCE);
      expect(shown).not.toContain("No dose");
      expect(shown).not.toContain("No request");
    }
  });
});

describe("the link to the admin's medication orders (phase DR6)", () => {
  const MISSION = "aaaaaaaa-0000-4000-8000-000000000001";
  const drawFor = (state: MissionDrugsState, missionId: string | null | undefined, on = true) =>
    renderToStaticMarkup(withRecord(on, React.createElement(MissionDrugsView, { missionId, missionName: "Made-up Mission", state })));

  test("under Asked for: one link, to the orders section opened on this mission", () => {
    const html = drawFor({ status: "loaded", drugs }, MISSION);
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toContain(`href="/admin?section=medical-orders&amp;mission=${MISSION}"`);
    expect(text(html)).toContain("Open this mission's requests in Medical Orders");
    const asked = html.slice(html.indexOf('data-mission-drugs-part="asked"'));
    expect(asked).toContain("data-mission-orders-link");
    // It is a link and nothing else: the page still has nothing to fill in or send.
    expect(html).not.toMatch(/<input|<select|<textarea|<form/);
    expect(html.match(/<button/g)).toHaveLength(1);
  });

  test("it is there when no request names a medicine, too", () => {
    const html = drawFor({ status: "loaded", drugs: { used: [], dripTotals: [], askedFor: [] } }, MISSION);
    expect(text(html)).toContain("No request names a medicine.");
    expect(html.match(/data-mission-orders-link/g)).toHaveLength(1);
  });

  test("no mission named, still loading, failed, or the record off: no link", () => {
    expect(drawFor({ status: "loaded", drugs }, null)).not.toContain("<a ");
    expect(drawFor({ status: "loaded", drugs }, undefined)).not.toContain("<a ");
    expect(drawFor({ status: "loading" }, MISSION)).not.toContain("<a ");
    expect(drawFor({ status: "failed" }, MISSION)).not.toContain("<a ");
    expect(drawFor({ status: "loaded", drugs }, MISSION, false)).toBe("");
  });

  test("both places that draw the page hand it the mission", () => {
    const button = readFileSync(join(import.meta.dir, "MissionDrugsButton.tsx"), "utf8");
    const page = readFileSync(join(import.meta.dir, "MissionDrugSheetPage.tsx"), "utf8");
    expect(button).toContain("<MissionDrugsView missionId={missionId} missionName={missionName} state={state} />");
    expect(page).toContain("<MissionDrugsView missionId={mission.id} missionName={mission.name} state={used} />");
  });
});

describe("the button in a mission's row", () => {
  const mounted = (betaFeatures: string[] | undefined) =>
    renderToStaticMarkup(
      React.createElement(OrgProvider, {
        profile: { ...DEFAULT_ORG_PROFILE, betaFeatures },
        children: React.createElement(MissionDrugsButton, { missionId: "mission-1", missionName: "Made-up Mission" }),
      }),
    );

  test("the record off, or a server that does not say: nothing is drawn", () => {
    expect(mounted(undefined)).toBe("");
    expect(mounted([])).toBe("");
    expect(mounted(["something_else"])).toBe("");
  });

  test("on: one button, named for the mission; the page is not drawn until it is opened", () => {
    const html = mounted([ANESTHESIA_RECORD_FEATURE]);
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Drugs for Made-up Mission"');
    expect(html).toContain('title="Drugs"');
    expect(html).not.toContain("data-mission-drugs=");
  });

  test("the read is asked for only while the record is on and the page is open, and it is one GET", () => {
    const source = readFileSync(join(import.meta.dir, "MissionDrugsButton.tsx"), "utf8").replace(/\/\/.*$/gm, "");
    expect(source).toContain("if (!on || !open) return;");
    expect(source).toContain("if (!on) return null;");
    expect(source.match(/fetch\(/g)).toHaveLength(1);
    expect(source).not.toMatch(/method:|POST|PATCH|PUT|DELETE|onSubmit/);
  });

  test("the missions table mounts it once, beside Cases", () => {
    const source = readFileSync(join(import.meta.dir, "..", "adminDashboard", "sections", "missions", "MissionsManagementView.tsx"), "utf8");
    expect(source.match(/<MissionDrugsButton /g)).toHaveLength(1);
    expect(source.indexOf("<MissionDrugsButton ")).toBeGreaterThan(source.indexOf("setCasesMission(mission)"));
    expect(source.indexOf("<MissionDrugsButton ")).toBeLessThan(source.indexOf("<AnesthesiaSettingsLink "));
  });
});

describe("asked for, the count itself", () => {
  const order = (...names: unknown[]) => ({ medications: names.map((medication) => ({ medication })) });

  test("by the name as typed, trimmed, without regard to capitals; the first spelling met is shown", () => {
    expect(countAskedFor([order("Testmed Alpha", "Testmed Bravo"), order(" testmed ALPHA ")])).toEqual([
      { name: "Testmed Alpha", requests: 2 },
      { name: "Testmed Bravo", requests: 1 },
    ]);
  });

  test("a request that names a medicine twice counts once; two spellings are two lines", () => {
    expect(countAskedFor([order("Testmed Alpha", "testmed alpha", "Testmed Alfa")])).toEqual([
      { name: "Testmed Alfa", requests: 1 },
      { name: "Testmed Alpha", requests: 1 },
    ]);
  });

  test("an empty name, a missing list and a line that is not text are left out; the lines are in name order, never by count", () => {
    expect(countAskedFor([{ medications: null }, order("", "   ", 7, null), { medications: [null] }])).toEqual([]);
    const lines = countAskedFor([order("Testmed Zeta"), order("Testmed Zeta"), order("Testmed Zeta"), order("testmed bravo")]);
    expect(lines.map((l) => `${l.name} ${l.requests}`)).toEqual(["testmed bravo 1", "Testmed Zeta 3"]);
  });
});
