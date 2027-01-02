// MedGemma's "look first" mark (docs/features/medgemma/telehealth.md, request (d)): the neutral
// label with the Beta badge and its sentence, only on patients in LookFirstContext, never a
// reason or a priority word.
import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LOOK_FIRST_WORDS } from "@firstline/shared/medgemma";
import { LookFirstMark, LookFirstMarkView } from "./LookFirstMark";
import { LookFirstContext } from "./useLookFirst";

const inContext = (ids: string[], patientId: string) =>
  renderToStaticMarkup(
    createElement(LookFirstContext.Provider, { value: new Set(ids) }, createElement(LookFirstMark, { patientId })),
  );

describe("the look-first mark", () => {
  test("the label and the Beta badge with its sentence; no reason, no priority word", () => {
    const html = renderToStaticMarkup(createElement(LookFirstMarkView));
    expect(html).toContain("data-look-first");
    expect(html).toContain(LOOK_FIRST_WORDS.mark);
    expect(html).toContain("data-beta-badge");
    expect(html).toContain("not checked as safe");
    for (const word of ["Urgent", "Emergency", "priority:", "reason"]) expect(html).not.toContain(word);
  });

  test("only on a patient the dashboard says is flagged", () => {
    expect(inContext(["a", "b"], "b")).toContain(LOOK_FIRST_WORDS.mark);
    expect(inContext(["a"], "b")).toBe("");
    expect(renderToStaticMarkup(createElement(LookFirstMark, { patientId: "a" }))).toBe("");
  });
});
