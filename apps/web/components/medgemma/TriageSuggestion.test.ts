// MedGemma's line in the Specialty cell (docs/features/medgemma/triage-specialty.md; MGT7):
// the three states, never a number, only once the cell is editable, the greyed line with its
// link while nothing is connected, and nothing when the admin hides MedGemma buttons.
import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { medgemmaDocsUrl, TRIAGE_SPECIALTY_WORDS as WORDS } from "@firstline/shared/medgemma";
import { TriageSuggestionView, type TriageSuggestionViewProps } from "./TriageSuggestion";

const base: TriageSuggestionViewProps = {
  buttonState: "on",
  view: undefined,
  editable: true,
  hasSpecialty: false,
  withClinicians: ["Internal medicine", "Endocrinology and diabetes"],
  suggestNowOn: false,
  nextRunAt: null,
  busy: false,
  problem: null,
  onUse: () => {},
  onSuggestNow: () => {},
};
const html = (over: Partial<TriageSuggestionViewProps>) => renderToStaticMarkup(createElement(TriageSuggestionView, { ...base, ...over }));
const suggested = (unsure: boolean) => ({
  patientId: "p",
  state: "suggested" as const,
  id: "s",
  suggestions: ["Endocrinology and diabetes", "Internal medicine", "Cardiology"],
  reason: "type 2 diabetes, out of metformin",
  unsure,
  madeAt: "2026-12-31T10:00:00.000Z",
});

describe("TriageSuggestionView", () => {
  test("a suggestion: up to three names, the reason for the first, a Use each, no number", () => {
    const h = html({ view: suggested(false) });
    expect(h).toContain(`${WORDS.suggested}:`);
    expect(h).not.toContain("Beta");
    expect(h).toContain("Endocrinology and diabetes");
    expect(h).toContain("&quot;type 2 diabetes, out of metformin&quot;");
    expect(h.match(/>Use</g)?.length).toBe(3);
    // Cardiology has no approved clinician here.
    expect(h).toContain(`Cardiology<span class="text-muted-foreground"> · ${WORDS.noClinician}`);
    expect(h).not.toMatch(/\d+\s*%/);
    expect(h).toContain('data-medgemma-suggestion="suggested"');
  });

  test("under the model's 90: the unsure mark, same buttons", () => {
    const h = html({ view: suggested(true) });
    expect(h).toContain(`${WORDS.unsure}:`);
    expect(h).toContain('data-medgemma-suggestion="unsure"');
    expect(h.match(/>Use</g)?.length).toBe(3);
  });

  test("a thin form needs a person (no Use)", () => {
    const h = html({ view: { patientId: "p", state: "needs_person", id: "s", why: "too_thin", madeAt: "x" } });
    expect(h).toContain(WORDS.needsPerson);
    expect(h).not.toContain(">Use<");
  });

  test("nothing yet: when the next batch runs; Suggest now only on a fast connection", () => {
    const none = { patientId: "p", state: "none" as const };
    expect(html({ view: none })).toContain(WORDS.waiting);
    expect(html({ view: none })).not.toContain(WORDS.suggestNow);
    expect(html({ view: none, suggestNowOn: true })).toContain(WORDS.suggestNow);
    expect(html({ view: none, nextRunAt: "2026-12-31T14:00:00.000Z" })).toContain("MedGemma suggests at ");
  });

  test("only once the cell is editable, and only without a specialty", () => {
    expect(html({ view: suggested(false), editable: false })).toBe("");
    expect(html({ view: suggested(false), hasSpecialty: true })).toBe("");
  });

  test("nothing connected: the greyed line with a working link; hidden: nothing", () => {
    const g = html({ buttonState: "greyed" });
    expect(g).toContain("Needs MedGemma, an optional local model");
    expect(g).toContain(`href="${medgemmaDocsUrl()}"`);
    expect(html({ buttonState: "hidden" })).toBe("");
    expect(html({ buttonState: "off", view: suggested(false) })).toBe("");
  });
});
