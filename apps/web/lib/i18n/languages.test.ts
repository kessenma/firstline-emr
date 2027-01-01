// apps/web/lib/i18n/languages.test.ts
//
// Which language a web request gets (docs/features/languages, contract.md → Web specifics):
// the cookie, then the browser's header, then English; and what a cookie can never do.
import { describe, expect, test } from "bun:test";
import { UI_LANGUAGES, type UiLanguage } from "@firstline/shared/i18n";
import {
  LANGUAGE_COOKIE,
  catalogScriptSrc,
  draftLanguages,
  languageCookie,
  languageFromAcceptLanguage,
  languageFromCookie,
  parseCatalogScriptName,
  pickLanguage,
} from "./languages";

const ALL: UiLanguage[] = ["en", "ar", "de"];

// Values a person or a program could put into the cookie. None may select a language or
// come back out.
const HOSTILE = [
  "",
  " ",
  "AR",
  "Ar",
  " ar",
  "ar ",
  "ar\n",
  "ar\u0000",
  "ar-EG",
  "ar,de",
  "ar;de",
  "%61r",
  "\u0430r", // Cyrillic а
  "\uff41\uff52", // full-width ａｒ
  "rtl",
  "fr",
  "xx",
  "en-US",
  "__proto__",
  "constructor",
  "toString",
  "null",
  "undefined",
  "0",
  'ar" dir="rtl',
  'en"><script>alert(1)</script>',
  "ar' onload='alert(1)",
  "ar\r\nSet-Cookie: session=1",
  "../../etc/passwd",
  "a".repeat(100000),
];

describe("the language cookie", () => {
  test("the name", () => {
    expect(LANGUAGE_COOKIE).toBe("fl_lang");
  });

  test("an exact offered code is taken", () => {
    for (const code of ALL) expect(languageFromCookie(code, ALL)).toBe(code);
  });

  test("no cookie: nothing decided here", () => {
    expect(languageFromCookie(undefined, ALL)).toBeUndefined();
    expect(languageFromCookie(null, ALL)).toBeUndefined();
  });

  test("anything else is English, and the browser's header is not asked", () => {
    for (const value of HOSTILE) {
      expect(languageFromCookie(value, ALL)).toBe("en");
      expect(pickLanguage({ cookie: value, acceptLanguage: "ar,de;q=0.9", offered: ALL })).toBe("en");
    }
  });

  test("a known language the server does not offer is English", () => {
    expect(languageFromCookie("ar", ["en", "de"])).toBe("en");
    expect(languageFromCookie("de", ["en"])).toBe("en");
  });

  test("whatever goes in, one of the three codes comes out", () => {
    for (const value of [...HOSTILE, ...ALL, undefined, null]) {
      for (const header of [null, "ar", "de-AT", ...HOSTILE]) {
        const lang = pickLanguage({ cookie: value, acceptLanguage: header, offered: ALL });
        expect((UI_LANGUAGES as readonly string[]).includes(lang)).toBe(true);
      }
    }
  });

  test("the cookie text the picker writes", () => {
    expect(languageCookie("ar", false)).toBe("fl_lang=ar; Path=/; Max-Age=31536000; SameSite=Lax");
    expect(languageCookie("de", true)).toBe("fl_lang=de; Path=/; Max-Age=31536000; SameSite=Lax; Secure");
  });
});

describe("the browser's Accept-Language header", () => {
  const rows: [string | null, UiLanguage | null][] = [
    [null, null],
    ["", null],
    ["ar", "ar"],
    ["ar-EG", "ar"],
    ["AR-eg", "ar"],
    ["de-AT,de;q=0.9,en;q=0.8", "de"],
    ["en-US,en;q=0.9", "en"],
    ["fr-FR,fr;q=0.9", null],
    ["fr-FR,fr;q=0.9,de;q=0.8,en;q=0.7", "de"],
    ["en;q=0.5,ar;q=0.9", "ar"],
    ["de;q=0,ar;q=0.1", "ar"],
    ["de;q=0", null],
    ["*", null],
    ["*;q=0.5,de;q=0.4", "de"],
    ["ar ; q = 0.3 , de ; q = 0.7", "de"],
    ["de;q=abc", "de"], // a weight we cannot read counts as none given
    ["de;q=7", "de"],
    ["arabic", null],
    ["deu", null],
    [",,,;;;", null],
  ];
  test("picks the best offered language", () => {
    for (const [header, want] of rows) expect(languageFromAcceptLanguage(header, ALL)).toBe(want);
  });

  test("only offered languages", () => {
    expect(languageFromAcceptLanguage("ar,de;q=0.9", ["en", "de"])).toBe("de");
    expect(languageFromAcceptLanguage("ar,de;q=0.9", ["en"])).toBeNull();
  });

  test("a very long header is cut, not parsed to the end", () => {
    const long = "fr,".repeat(50000) + "ar";
    expect(languageFromAcceptLanguage(long, ALL)).toBeNull();
  });

  test("cookie first, then the header, then English", () => {
    expect(pickLanguage({ cookie: "de", acceptLanguage: "ar", offered: ALL })).toBe("de");
    expect(pickLanguage({ cookie: undefined, acceptLanguage: "ar", offered: ALL })).toBe("ar");
    expect(pickLanguage({ cookie: undefined, acceptLanguage: "fr", offered: ALL })).toBe("en");
    expect(pickLanguage({ cookie: undefined, acceptLanguage: null, offered: ALL })).toBe("en");
    expect(pickLanguage({ cookie: "en", acceptLanguage: "ar", offered: ALL })).toBe("en");
  });

  test("English only: always English", () => {
    for (const value of [...HOSTILE, ...ALL, undefined]) {
      expect(pickLanguage({ cookie: value, acceptLanguage: "ar,de", offered: ["en"] })).toBe("en");
    }
  });
});

describe("draft languages", () => {
  test("a language is a draft until the status file says it is not", () => {
    expect(draftLanguages({}, ALL)).toEqual(["ar", "de"]);
    expect(draftLanguages(null, ALL)).toEqual(["ar", "de"]);
    expect(draftLanguages("x", ALL)).toEqual(["ar", "de"]);
    expect(draftLanguages([], ALL)).toEqual(["ar", "de"]);
    expect(draftLanguages({ languages: { de: { draft: false }, ar: { draft: true } } }, ALL)).toEqual(["ar"]);
    expect(draftLanguages({ de: { draft: false } }, ALL)).toEqual(["ar"]);
    expect(draftLanguages({ de: { draft: "no" } }, ALL)).toEqual(["ar", "de"]);
    expect(draftLanguages({ en: { draft: true } }, ALL)).toEqual(["ar", "de"]);
    expect(draftLanguages({ languages: { de: { draft: false } } }, ["en", "de"])).toEqual([]);
  });
});

describe("the catalog script's name", () => {
  const hash = "0123456789ab";
  test("round trip", () => {
    expect(catalogScriptSrc("ar", hash)).toBe("/api/i18n/ar.0123456789ab.js");
    expect(parseCatalogScriptName("ar.0123456789ab.js")).toEqual({ lang: "ar", hash });
    expect(parseCatalogScriptName("de.0123456789ab.js")).toEqual({ lang: "de", hash });
  });

  test("nothing else is a catalog script", () => {
    const bad = [
      "en.0123456789ab.js", // English has no catalog
      "fr.0123456789ab.js",
      "AR.0123456789ab.js",
      "ar.0123456789AB.js",
      "ar.0123456789a.js",
      "ar.0123456789abc.js",
      "ar.js",
      "ar.0123456789ab.json",
      "ar.0123456789ab.js.map",
      "../ar.0123456789ab.js",
      "ar.0123456789ab.js/",
      "ar%2e0123456789ab.js",
      "",
      "__proto__.0123456789ab.js",
    ];
    for (const name of bad) expect(parseCatalogScriptName(name)).toBeNull();
  });
});
