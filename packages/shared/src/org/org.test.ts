import { describe, expect, test } from "bun:test";
import {
  adjustForContrast,
  contrastRatio,
  contrastWarnings,
  LIGHT_BACKGROUND,
  normalizeHex,
  orgTheme,
  orgThemeCss,
  orgThemePageVariables,
  readableTextOn,
} from "./colors";
import { fillOrDropLines, fillPlaceholders, findPlaceholders, findUnknownPlaceholders } from "./placeholders";
import { formatEffectiveDate, publishProblems, renderLegalDraft } from "./legal";
import { getLegalTemplate } from "../legal-content/templates";
import { PATIENT_LANGUAGES, LEGAL_DOCUMENT_KINDS, toPatientLanguage, isPhoneCodeList, phoneCodeListOr } from "./types";
import { withOrg } from "./index";

describe("phone code list (Q93)", () => {
  test("common by default; only the two list names count", () => {
    expect(phoneCodeListOr(undefined)).toBe("common");
    expect(phoneCodeListOr("extended")).toBe("extended");
    expect(phoneCodeListOr("full")).toBe("common");
    expect(isPhoneCodeList("common")).toBe(true);
    expect(isPhoneCodeList("")).toBe(false);
  });
});

describe("placeholders", () => {
  test("find known and unknown", () => {
    const t = "{{org.name}} at {{ org.email }} and {{org.nmae}} {{org.name}}";
    expect(findPlaceholders(t)).toEqual(["org.name", "org.email"]);
    expect(findUnknownPlaceholders(t)).toEqual(["org.nmae"]);
  });

  test("fill reports missing and keeps them by default", () => {
    const r = fillPlaceholders("{{org.name}}, {{org.address}}", { "org.name": "Clinic" });
    expect(r.text).toBe("Clinic, {{org.address}}");
    expect(r.missing).toEqual(["org.address"]);
  });

  test("legal name falls back to name; blank counts as missing", () => {
    const r = fillPlaceholders("{{org.legal_name}} {{org.phone}}", { "org.name": "Clinic", "org.phone": "  " });
    expect(r.text).toBe("Clinic {{org.phone}}");
    expect(r.missing).toEqual(["org.phone"]);
  });

  test("fillOrDropLines drops lines with missing values", () => {
    expect(fillOrDropLines("A {{org.name}}\n{{org.address}}\nB", { "org.name": "X" })).toBe("A X\nB");
  });

  test("withOrg", () => {
    expect(withOrg("Welcome to {org}. {org} will call.", "Avicenna")).toBe("Welcome to Avicenna. Avicenna will call.");
  });

  test("toPatientLanguage", () => {
    expect(toPatientLanguage("arabic")).toBe("Arabic");
    expect(toPatientLanguage("Klingon")).toBe("English");
    expect(toPatientLanguage(undefined)).toBe("English");
  });
});

describe("colors", () => {
  test("normalizeHex", () => {
    expect(normalizeHex("#ABC")).toBe("#aabbcc");
    expect(normalizeHex(" 1A2b3C ")).toBe("#1a2b3c");
    expect(normalizeHex("red")).toBeNull();
  });

  test("contrast ratio of black and white is 21", () => {
    expect(Math.round(contrastRatio("#000000", "#ffffff"))).toBe(21);
  });

  test("text on dark red is white, on yellow is black", () => {
    expect(readableTextOn("#8b1e1e")).toBe("#ffffff");
    expect(readableTextOn("#facc15")).toBe("#000000");
  });

  test("yellow gets a warning with a darker suggestion that passes 3:1", () => {
    const w = contrastWarnings("#facc15", null);
    expect(w).toHaveLength(1);
    expect(w[0].color).toBe("primary");
    expect(contrastRatio(w[0].suggestion, LIGHT_BACKGROUND)).toBeGreaterThanOrEqual(3);
  });

  test("navy is fine on light, lightened for dark mode", () => {
    expect(contrastWarnings("#1e3a8a", null)).toEqual([]);
    const adjusted = adjustForContrast("#1e3a8a", "#0a0a0a");
    expect(adjusted).not.toBe("#1e3a8a");
    expect(contrastRatio(adjusted, "#0a0a0a")).toBeGreaterThanOrEqual(3);
  });

  test("page variables and css (orgThemeCss, both scopes)", () => {
    const v = orgThemePageVariables(orgTheme("#8b1e1e", "#d4a017"));
    expect(Object.keys(v.light).sort()).toEqual(
      [
        "--brand-accent",
        "--brand-accent-foreground",
        "--org-primary",
        "--org-secondary",
        "--primary",
        "--primary-foreground",
        "--primary-hover",
        "--primary-text",
        "--ring",
      ].sort(),
    );
    // B7: hover and selected stay Firstline's grey.
    expect(v.light["--accent"]).toBeUndefined();
    expect(v.dark["--accent"]).toBeUndefined();
    expect(v.light["--primary-foreground"]).toBe("0 0% 100%");
    const css = orgThemeCss("#8b1e1e", "#d4a017");
    expect(css.startsWith(":root{--primary:")).toBe(true);
    expect(css).toContain(":root.dark,.dark{");
    expect(css).not.toContain("--accent:");
    expect(orgThemeCss(null, null)).toBe("");
    expect(orgThemeCss("not-a-color", null)).toBe("");
    expect(orgThemeCss("#fff;}body{x", null)).toBe("");
  });
});

describe("templates", () => {
  const values = {
    "org.name": "Test Clinic",
    "org.address": "1 Main St\nTown",
    "org.email": "hello@test.org",
  };

  test("every kind and language that should exist does, and publishes cleanly", () => {
    for (const kind of LEGAL_DOCUMENT_KINDS) {
      for (const language of PATIENT_LANGUAGES) {
        const t = getLegalTemplate(kind, language);
        const isPatient = kind.startsWith("patient_");
        if (!isPatient && language !== "English") {
          expect(t).toBeNull();
          continue;
        }
        expect(t).not.toBeNull();
        expect(t!.translationChecked).toBe(language === "English");
        const r = renderLegalDraft({
          kind, language, markdown: t!.markdown, checkboxes: t!.checkboxes, values,
          effectiveAt: new Date("2027-01-15T00:00:00Z"), mode: "publish",
        });
        expect(publishProblems(kind, r, t!.markdown)).toEqual([]);
        expect(r.markdown).not.toContain("{{");
        expect(r.content.sections.length).toBeGreaterThan(0);
        expect(JSON.stringify(r.content)).toContain("Test Clinic");
      }
    }
  });

  test("patient agreement checkboxes have the same keys in every language", () => {
    const keys = (l: (typeof PATIENT_LANGUAGES)[number]) =>
      getLegalTemplate("patient_agreement", l)!.checkboxes.map((c) => c.key);
    for (const l of PATIENT_LANGUAGES) expect(keys(l)).toEqual(keys("English"));
  });

  test("publish refuses missing values; preview marks them; builtin drops them", () => {
    const t = getLegalTemplate("patient_privacy", "English")!;
    const base = { kind: "patient_privacy" as const, language: "English" as const, markdown: t.markdown,
      checkboxes: [], values: { "org.name": "C" }, effectiveAt: new Date("2027-01-15T00:00:00Z") };
    const pub = renderLegalDraft({ ...base, mode: "publish" });
    expect(pub.missing.sort()).toEqual(["org.address", "org.email"]);
    expect(publishProblems("patient_privacy", pub, t.markdown)[0]).toContain("Address");
    const prev = renderLegalDraft({ ...base, mode: "preview" });
    expect(prev.markdown).toContain("[Address not set]");
    const builtin = renderLegalDraft({ ...base, mode: "builtin" });
    expect(builtin.markdown).not.toContain("{{");
    expect(builtin.markdown).not.toContain("not set");
  });

  test("agreement needs a required checkbox", () => {
    const r = renderLegalDraft({ kind: "patient_agreement", language: "English", markdown: "## A\n\ntext",
      checkboxes: [{ key: "a", text: "x", required: false }], values: { "org.name": "C" },
      effectiveAt: new Date(), mode: "publish" });
    expect(publishProblems("patient_agreement", r, "## A\n\ntext")).toContain(
      "The patient agreement needs at least one required checkbox.",
    );
  });

  test("dates in the document language", () => {
    const d = new Date("2027-01-15T00:00:00Z");
    expect(formatEffectiveDate(d, "English")).toBe("January 15, 2027");
    expect(formatEffectiveDate(d, "French")).toBe("15 janvier 2027");
  });
});
