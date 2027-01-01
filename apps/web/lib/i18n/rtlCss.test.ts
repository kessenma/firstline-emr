// apps/web/lib/i18n/rtlCss.test.ts
//
// The right-to-left style rules (rtlCss.ts) and the direction given to Radix parts.
//
//   - no rule can reach a left-to-right page
//   - every class name a rule leans on is still written by its component
//   - every flipped icon is a real lucide icon
//   - a Radix part under the provider takes the page's direction, and a ClinicalRow holds
//     its own
import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as lucide from "lucide-react";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { I18nProvider } from "@/components/i18n/I18nProvider";
import { ClinicalRow } from "@/components/i18n/ClinicalRow";
import { FLIPPED_ICONS, RTL_CLASS_TOKENS, RTL_CSS } from "./rtlCss";
import type { I18nBoot } from "./languages";

const h = React.createElement;
const WEB = join(import.meta.dir, "..", "..");

const boot = (lang: "en" | "ar" | "de"): I18nBoot => ({
  lang,
  dir: lang === "ar" ? "rtl" : "ltr",
  offered: ["en", "ar", "de"],
  drafts: [],
});

describe("right-to-left style rules", () => {
  const rules = RTL_CSS.split("\n");

  test("every rule starts at an element that says it is right to left", () => {
    expect(rules.length).toBeGreaterThan(8);
    for (const rule of rules) {
      const selectors = rule.slice(0, rule.indexOf("{")).split(/,(?![^()]*\))/);
      for (const selector of selectors) {
        expect({ selector, ok: /^(html)?\[dir="rtl"\] /.test(selector) }).toEqual({ selector, ok: true });
      }
    }
  });

  test("a value held left to right is never given a direction of its own", () => {
    const paragraph = rules.find((r) => r.includes("unicode-bidi:plaintext"));
    expect(paragraph).toBeDefined();
    // three selectors, each leaving out elements with a `dir` of their own and <bdi>
    expect(paragraph!.split(":where(:not([dir], bdi, bdo))").length - 1).toBe(3);
  });

  test("the class names the rules lean on are still in the components", () => {
    for (const { token, file } of RTL_CLASS_TOKENS) {
      const source = readFileSync(join(WEB, file), "utf8");
      expect({ token, file, found: source.includes(token) }).toEqual({ token, file, found: true });
      expect(RTL_CSS).toContain(`[class~="${token}"]`);
    }
  });

  test("the flipped icons are lucide icons, and none of them belongs to a media player", () => {
    const icons = lucide as unknown as Record<string, unknown>;
    for (const name of FLIPPED_ICONS) {
      const pascal = name.replace(/(^|-)([a-z0-9])/g, (_, __, c: string) => c.toUpperCase());
      expect({ name, known: icons[pascal] !== undefined }).toEqual({ name, known: true });
      expect(/play|pause|skip|rewind|forward|rotate|refresh|volume/.test(name)).toBe(false);
    }
  });
});

describe("direction of Radix parts", () => {
  const group = () => h(RadioGroup, { defaultValue: "a" }, h(RadioGroupItem, { value: "a" }));
  const under = (lang: "en" | "ar" | "de", child: React.ReactNode) =>
    renderToStaticMarkup(h(I18nProvider, { boot: boot(lang) }, child));

  test("without the provider a part is left to right, as it always was", () => {
    expect(renderToStaticMarkup(group())).toContain('dir="ltr"');
  });

  test("under the provider it follows the page", () => {
    expect(under("ar", group())).toContain('role="radiogroup" aria-required="false" dir="rtl"');
    expect(under("en", group())).toContain('role="radiogroup" aria-required="false" dir="ltr"');
    expect(under("de", group())).toContain('role="radiogroup" aria-required="false" dir="ltr"');
  });

  test("a row of value fields stays left to right inside an Arabic page", () => {
    const html = under("ar", h(ClinicalRow, { className: "a" }, group()));
    expect(html).toContain('<div class="a" dir="ltr">');
    expect(html).toContain('role="radiogroup" aria-required="false" dir="ltr"');
    expect(html.slice(html.indexOf("</style>"))).not.toContain('dir="rtl"');
  });

  test("the style rules travel with the provider only", () => {
    expect(under("ar", h("p", null, "x"))).toContain("unicode-bidi:plaintext");
    expect(renderToStaticMarkup(h("p", null, "x"))).not.toContain("unicode-bidi");
  });
});
