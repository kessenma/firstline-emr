// apps/web/lib/i18n/offered.test.ts
//
// The staff languages a server offers, as the organization profile says them
// (docs/features/languages, Phase 2: the phone learns the offered languages).
//
//   - setting English only: the profile gains nothing, so the answer of
//     GET /api/org/profile is the one from before the field existed;
//   - setting unset or empty: every language is offered (on by default);
//   - setting on: the field lists the offered languages, English first;
//   - the setting is read in one place.
import { afterEach, describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative, resolve } from "path";
import { offeredLanguages } from "@firstline/shared/i18n";
import { offeredUiLanguages, uiLanguagesProfileField } from "./offered";

const WEB = resolve(import.meta.dir, "../..");

function set(value: string | undefined) {
  if (value === undefined) delete process.env.UI_LANGUAGES;
  else process.env.UI_LANGUAGES = value;
}

const before = process.env.UI_LANGUAGES;
afterEach(() => set(before));

/** A profile as the route builds it: fields, then this one, then the last field. */
const profileJson = () => JSON.stringify({ betaFeatures: [], ...uiLanguagesProfileField(), dataShape: 1 });

describe("the offered staff languages in the organization profile", () => {
  test("unset or empty: every language, English first (on by default)", () => {
    for (const value of [undefined, "", " "]) {
      set(value);
      expect(offeredUiLanguages()).toEqual(["en", "ar", "de"]);
      expect(uiLanguagesProfileField()).toEqual({ uiLanguages: ["en", "ar", "de"] });
    }
  });

  test("English only or no known code: the profile gains no field", () => {
    const untouched = JSON.stringify({ betaFeatures: [], dataShape: 1 });
    for (const value of ["en", "EN", "en,en", "fr", "en,fr,xx", "true", "1", "arabic,german"]) {
      set(value);
      expect(offeredUiLanguages()).toEqual(["en"]);
      expect(uiLanguagesProfileField()).toEqual({});
      expect(Object.keys(uiLanguagesProfileField())).toEqual([]);
      // Byte for byte the answer of before.
      expect(profileJson()).toBe(untouched);
    }
  });

  test("setting on: the field lists the offered languages, English first", () => {
    const cases: [string, string[]][] = [
      ["en,ar,de", ["en", "ar", "de"]],
      ["ar,de", ["en", "ar", "de"]],
      ["de", ["en", "de"]],
      ["de,ar,en", ["en", "de", "ar"]],
      [" AR ; de , fr ", ["en", "ar", "de"]],
      ["ar,ar,ar", ["en", "ar"]],
    ];
    for (const [value, want] of cases) {
      set(value);
      expect(uiLanguagesProfileField()).toEqual({ uiLanguages: want });
    }
    set("en,ar,de");
    expect(profileJson()).toBe('{"betaFeatures":[],"uiLanguages":["en","ar","de"],"dataShape":1}');
  });

  test("the field is what the rest of the web offers: the shared reader of the setting", () => {
    for (const value of [undefined, "", "en", "de", "en,ar,de", "xx,ar"]) {
      set(value);
      expect(offeredUiLanguages()).toEqual(offeredLanguages(value));
      expect(uiLanguagesProfileField().uiLanguages ?? ["en"]).toEqual(offeredUiLanguages());
    }
  });

  test("the setting is read when asked, not once: a change needs no new module", () => {
    set("en");
    expect(uiLanguagesProfileField()).toEqual({});
    set("de");
    expect(uiLanguagesProfileField()).toEqual({ uiLanguages: ["en", "de"] });
  });
});

describe("one source", () => {
  function walk(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
      if (name === "node_modules" || name === ".next" || name === "tmp") continue;
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path, out);
      else if (/\.(ts|tsx|js|mjs|cjs)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(path);
    }
    return out;
  }
  const sources = walk(WEB).map((path) => ({ file: relative(WEB, path), text: readFileSync(path, "utf8") }));
  const text = (file: string) => sources.find((s) => s.file === file)!.text;

  test("only this file reads the setting while the app runs; the two build configs read it for the build", () => {
    const readers = sources.filter((s) => /process\.env\.UI_LANGUAGES|env\[["']UI_LANGUAGES["']\]/.test(s.text)).map((s) => s.file);
    expect(readers.sort()).toEqual(["lib/i18n/offered.ts", "next.config.mjs", "postcss.config.js"]);
  });

  test("the request code hands on the same function, and the profile route's answer uses the field", () => {
    expect(text("lib/i18n/server.ts")).toContain('import { offeredUiLanguages } from "./offered";');
    expect(text("lib/i18n/server.ts")).toContain("export { offeredUiLanguages };");
    expect(text("lib/org/index.ts")).toContain("...uiLanguagesProfileField(),");
    // main passes a demo visitor to it (lib/demo/visitorSetup.ts); the field is added inside.
    expect(text("app/api/org/profile/route.ts")).toContain("getPublicOrgProfile(viewer)");
  });
});
