// A MedGemma button of a request that is not built (docs/features/medgemma, D4, MG4): greyed
// with the docs link while nothing is connected, "not in this version" once a model is, and
// nothing at all when the admin hides MedGemma buttons.
import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MEDGEMMA_LATER_LINE, MEDGEMMA_NEEDED_LINE, medgemmaDocsUrl } from "@firstline/shared/medgemma";
import { MedGemmaButtonView } from "./MedGemmaButton";

const html = (state: Parameters<typeof MedGemmaButtonView>[0]["state"]) =>
  renderToStaticMarkup(createElement(MedGemmaButtonView, { label: "Suggest operation", state }));

describe("MedGemmaButtonView", () => {
  test("greyed: disabled, the line and a working docs link", () => {
    const h = html("greyed");
    expect(h).toContain("disabled");
    expect(h).toContain(MEDGEMMA_NEEDED_LINE);
    expect(h).toContain(`href="${medgemmaDocsUrl()}"`);
    expect(h).toContain('data-medgemma="off"');
  });

  test("connected, request not built: disabled, says so, keeps the link", () => {
    const h = html("later");
    expect(h).toContain("disabled");
    expect(h).toContain(MEDGEMMA_LATER_LINE);
    expect(h).toContain(`href="${medgemmaDocsUrl()}"`);
  });

  test("hidden by the admin switch: nothing", () => {
    expect(html("hidden")).toBe("");
    expect(html("off")).toBe("");
  });
});
