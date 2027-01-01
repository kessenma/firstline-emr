// apps/web/components/profile/KnownLanguagesField.test.ts
//
// The languages a person speaks as chips with levels ("Arabic · native"), the names in their own
// language right to left where written so, old free-text values shown as they are, and the add
// picker offering only what isn't chosen yet (board voice-tinyasr Q10, Q12).

import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { KnownLanguagesChips, KnownLanguagesField } from "./KnownLanguagesField";

describe("KnownLanguagesChips", () => {
  test("shows each language with its level, and old free text as it is", () => {
    const html = renderToStaticMarkup(
      React.createElement(KnownLanguagesChips, {
        languages: ["Arabic", "Kurdish (Sorani)", "German"],
        levels: { Arabic: "native", German: "basic" },
      }),
    );
    expect(html).toContain("Arabic · native");
    expect(html).toContain("Kurdish (Sorani)");
    expect(html).toContain("German · basic");
  });

  test("says when none are chosen", () => {
    const html = renderToStaticMarkup(React.createElement(KnownLanguagesChips, { languages: [], empty: "Not selected" }));
    expect(html).toContain("Not selected");
  });
});

describe("KnownLanguagesField", () => {
  const render = (languages: string[]) =>
    renderToStaticMarkup(
      React.createElement(KnownLanguagesField, {
        label: "Languages you speak",
        languages,
        levels: { Farsi: "fluent" },
        onChange: () => {},
      }),
    );

  test("labels the field and shows own-language names right to left", () => {
    const html = render(["Farsi", "Dari", "English"]);
    expect(html).toContain("Languages you speak");
    expect(html).toContain("Farsi · fluent");
    expect(html).toMatch(/dir="rtl"[^>]*lang="fa-AF"[^>]*>دری</);
    expect(html).toContain('aria-label="Remove Dari"');
    expect(html).toContain('aria-label="Level of Farsi"');
  });

  test("an old free-text value gets no level picker but can be removed", () => {
    const html = render(["Kurdish (Sorani)"]);
    expect(html).not.toContain('aria-label="Level of Kurdish (Sorani)"');
    expect(html).toContain('aria-label="Remove Kurdish (Sorani)"');
  });

  test("the add picker is gone once every listed language is chosen", () => {
    const all = ["English", "Arabic", "Farsi", "Dari", "Pashto", "Turkish", "Urdu", "Spanish", "French", "German"];
    expect(render(all)).not.toContain("Add a language");
    expect(render(["English"])).toContain("Add a language");
  });
});
