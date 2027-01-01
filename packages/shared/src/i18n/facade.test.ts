// The facade as screens use it: English with no catalog, translations, direction, the server rule.
import { afterEach, describe, expect, test } from "bun:test";
import { createElement, isValidElement, type ReactNode } from "react";
import {
  FSI,
  LANGUAGE_NAMES,
  LRI,
  PDI,
  UI_LANGUAGES,
  createI18n,
  currentI18n,
  dirOf,
  formatTagOf,
  getLanguage,
  isRtl,
  isolate,
  messageKey,
  msg,
  offeredLanguages,
  plural,
  pluralMessage,
  setActiveI18n,
  setI18nResolver,
  setLanguage,
  stripIsolates,
  t,
  uiLanguageOf,
} from "./core";
import * as facade from "./index";
import { __t, __tx } from "./auto";
import { Clinical, T } from "./react";

afterEach(() => setActiveI18n(null));

/** The text React would draw for what a component returned (no renderer needed). */
function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement(node)) {
    const props = node.props as { children?: ReactNode };
    if (typeof node.type === "function") return textOf((node.type as (p: unknown) => ReactNode)(node.props));
    return textOf(props.children);
  }
  return "";
}

const AR = {
  Save: "حفظ",
  "Hello {name}": "مرحبًا {name}",
  "Dose: {dose} {unit}": "الجرعة: {dose} {unit}",
  [messageKey("Order", "verb")]: "اطلب",
  [messageKey("Order", "noun")]: "طلب",
  "{count, plural, one {# patient} other {# patients}}":
    "{count, plural, zero {لا مرضى} one {مريض واحد} two {مريضان} few {# مرضى} many {# مريضًا} other {# مريض}}",
  "No link? Send this code to the bot: <0>{code}</0>": "لا يوجد رابط؟ أرسل هذا الرمز إلى البوت: <0>{code}</0>",
  "Read the <0>terms</0> and the <1>privacy policy</1><2/>": "اقرأ <1>سياسة الخصوصية</1> و<0>الشروط</0><2/>",
  "{icon} Saved for {name}": "{icon} حُفظ لـ {name}",
  "Broken {": "{unclosed",
  "Clinician": "",
};
const DE = {
  Save: "Speichern",
  "Hello {name}": "Hallo {name}",
  "{count, plural, one {# patient} other {# patients}}": "{count, plural, one {# Patient} other {# Patienten}}",
};

describe("languages", () => {
  test("three languages, their names, direction and formatter tags", () => {
    expect([...UI_LANGUAGES]).toEqual(["en", "ar", "de"]);
    expect(LANGUAGE_NAMES).toEqual({ en: "English", ar: "العربية", de: "Deutsch" });
    expect(UI_LANGUAGES.map(dirOf)).toEqual(["ltr", "rtl", "ltr"]);
    expect(UI_LANGUAGES.map(formatTagOf)).toEqual(["en", "ar-u-nu-latn", "de"]);
  });

  test("a patient's stored language maps to a UI language", () => {
    expect(["Arabic", " arabic ", "GERMAN", "German", "English", "Farsi", "Urdu", "", null, undefined].map(uiLanguageOf)).toEqual([
      "ar", "ar", "de", "de", "en", "en", "en", "en", "en", "en",
    ]);
  });

  test("the UI_LANGUAGES setting: unset offers every language, en is English only", () => {
    const rows: [string | undefined | null, string][] = [
      [undefined, "en,ar,de"],
      [null, "en,ar,de"],
      ["", "en,ar,de"],
      ["  ", "en,ar,de"],
      ["en", "en"],
      ["ar", "en,ar"],
      ["en,ar,de", "en,ar,de"],
      ["de, ar", "en,de,ar"],
      ["AR;De", "en,ar,de"],
      ["fr,ar,ar,xx", "en,ar"],
      ["english", "en"],
      ["true", "en"],
    ];
    for (const [setting, list] of rows) expect(`${setting}: ${offeredLanguages(setting).join(",")}`).toBe(`${setting}: ${list}`);
  });
});

describe("no catalog: English, values filled in", () => {
  test("t, msg, plural", () => {
    expect(getLanguage()).toBe("en");
    expect(isRtl()).toBe(false);
    expect(t("Save")).toBe("Save");
    expect(t("Hello {name}", { name: "Amira" })).toBe("Hello Amira");
    expect(t("Dose: {dose} {unit}", { dose: "1.5", unit: "mg" })).toBe("Dose: 1.5 mg");
    expect(t(msg("Clinician"))).toBe("Clinician");
    expect(t("Order", undefined, { context: "verb" })).toBe("Order");
    expect(t(msg("Order", { context: "noun" }))).toBe("Order");
    expect(plural(1, { one: "# patient", other: "# patients" })).toBe("1 patient");
    expect(plural(3, { one: "# patient", other: "# patients" })).toBe("3 patients");
    expect(plural(0, { one: "# patient", other: "# patients" })).toBe("0 patients");
    expect(plural(1200, { one: "# patient", other: "# patients" })).toBe("1200 patients");
    expect(plural(2, { one: "# dose for {name}", other: "# doses for {name}" }, { name: "Amira" })).toBe("2 doses for Amira");
    expect(t("{count, plural, one {# patient} other {# patients}}", { count: 1 })).toBe("1 patient");
  });

  test("English is returned exactly as written, odd characters and all", () => {
    const odd = ["It''s", "Use '{x}'", "50% {", "a } b", "<b>bold</b>", "Tab\there", "line\nbreak", "#1", "  padded  ", "Don't"];
    for (const text of odd) {
      expect(t(text)).toBe(text);
      expect(__t(text)).toBe(text);
    }
    expect(__t("Hello {name}", { name: undefined })).toBe("Hello undefined"); // as a template literal prints it
    expect(__t("{a} {b}", { a: null, b: 0 })).toBe("null 0");
    expect(t("Hello {name}")).toBe("Hello {name}");
  });

  test("the generated calls draw values the way React draws children", () => {
    expect(__tx("Hello {name}, welcome", { name: "Amira" })).toBe("Hello Amira, welcome");
    expect(__tx("Age: {age}", { age: undefined })).toBe("Age: ");
    expect(__tx("{a}{b}{c}{d}", { a: null, b: false, c: true, d: 0 })).toBe("0");
    const icon = createElement("svg", { key: "i" });
    const mixed = __tx("{icon} Saved for {name}", { icon, name: "Amira" });
    expect(isValidElement(mixed)).toBe(true);
    const kids = (mixed as { props: { children: ReactNode[] } }).props.children;
    expect(kids[0]).toBe(icon);
    expect(kids[1]).toBe(" Saved for Amira");
  });

  test("<T> and <Clinical> draw their children as written", () => {
    const code = createElement("code", null, "4821");
    expect(T({ children: ["No link? Send this code to the bot: ", code] })).toEqual(["No link? Send this code to the bot: ", code]);
    // After the marker ran, with English active: still the children, untouched.
    const marked = T({ children: "Hello", message: "Hello", values: {}, components: [] });
    expect(marked).toBe("Hello");
    const clinical = Clinical({ children: "1.5 mg/kg" });
    expect(isValidElement(clinical) && clinical.type).toBe("bdi");
    expect((clinical as { props: Record<string, unknown> }).props).toMatchObject({ translate: "no", dir: "ltr", children: "1.5 mg/kg" });
  });

  test("<Clinical oneLine> keeps a value whole, and without it nothing is added", () => {
    const plain = Clinical({ children: "78 /min" }) as { props: Record<string, unknown> };
    expect(Object.keys(plain.props).sort()).toEqual(["children", "dir", "translate"]);
    const off = Clinical({ children: "78 /min", oneLine: false }) as { props: Record<string, unknown> };
    expect(Object.keys(off.props).sort()).toEqual(["children", "dir", "translate"]);
    const whole = Clinical({ children: "78 /min", oneLine: true });
    expect(isValidElement(whole) && whole.type).toBe("bdi");
    expect((whole as { props: Record<string, unknown> }).props).toEqual({
      translate: "no",
      dir: "ltr",
      style: { whiteSpace: "nowrap" },
      children: "78 /min",
    });
  });

  test("msg only marks", () => {
    expect(msg("Clinician")).toEqual({ message: "Clinician" });
    expect(msg("Order", { context: "verb" })).toEqual({ message: "Order", context: "verb" });
    expect(messageKey("Order", "verb")).toBe("Order\u241fverb");
    expect(messageKey("Order")).toBe("Order");
    expect(pluralMessage({ one: "# patient", other: "# patients" })).toBe("{count, plural, one {# patient} other {# patients}}");
  });
});

describe("with a catalog", () => {
  test("German and Arabic; context tells meanings apart", () => {
    const de = createI18n("de", DE);
    expect(de.t("Save")).toBe("Speichern");
    expect(de.t("Hello {name}", { name: "Amira" })).toBe("Hallo Amira");
    expect([1, 2, 1200].map((n) => de.plural(n, { one: "# patient", other: "# patients" }))).toEqual(["1 Patient", "2 Patienten", "1200 Patienten"]);
    const ar = createI18n("ar", AR);
    expect(ar.t("Save")).toBe("حفظ");
    expect(ar.t("Order", undefined, { context: "verb" })).toBe("اطلب");
    expect(ar.t(msg("Order", { context: "noun" }))).toBe("طلب");
    expect([0, 1, 2, 3, 11, 100].map((n) => stripIsolates(ar.plural(n, { one: "# patient", other: "# patients" })))).toEqual([
      "لا مرضى", "مريض واحد", "مريضان", "3 مرضى", "11 مريضًا", "100 مريض",
    ]);
    expect(ar.has("Save")).toBe(true);
    expect(ar.has("Order")).toBe(false);
    expect(ar.has(msg("Order", { context: "verb" }))).toBe(true);
  });

  test("a missing message still has its values filled in, also with a catalog loaded", () => {
    const de = createI18n("de", DE);
    expect(de.t("Welcome to {clinic}.", { clinic: "Firstline Demo Clinic" })).toBe("Welcome to Firstline Demo Clinic.");
    expect(de.plural(2, { one: "# note", other: "# notes" })).toBe("2 notes");
    expect(de.has("Welcome to {clinic}.")).toBe(false);
  });

  test("a translation that is empty or does not parse counts as missing", () => {
    const ar = createI18n("ar", AR);
    expect(stripIsolates(ar.t("Clinician"))).toBe("Clinician");
    expect(stripIsolates(ar.t("Broken {"))).toBe("Broken {");
    expect(ar.has("Broken {")).toBe(false);
  });

  test("English never reads a catalog", () => {
    expect(createI18n("en", { Save: "Speichern" }).t("Save")).toBe("Save");
  });
});

describe("mixed direction", () => {
  test("a value in an Arabic message is isolated; text with Arabic letters by its first letter", () => {
    const ar = createI18n("ar", AR);
    expect(ar.t("Hello {name}", { name: "Amira" })).toBe(`مرحبًا ${LRI}Amira${PDI}`);
    expect(ar.t("Hello {name}", { name: "أميرة" })).toBe(`مرحبًا ${FSI}أميرة${PDI}`);
    expect(ar.t("Dose: {dose} {unit}", { dose: -2.5, unit: "mg/kg" })).toBe(`الجرعة: ${LRI}-2.5${PDI} ${LRI}mg/kg${PDI}`);
    expect(isolate("")).toBe("");
  });

  test("English shown for lack of a translation is one left-to-right run", () => {
    const ar = createI18n("ar", AR);
    expect(ar.t("Give Amoxicillin 500 mg every 8 h")).toBe(`${LRI}Give Amoxicillin 500 mg every 8 h${PDI}`);
    expect(ar.t("Seen by {name}", { name: "أميرة" })).toBe(`${LRI}Seen by ${FSI}أميرة${PDI}${PDI}`);
    expect(ar.plural(2, { one: "# note", other: "# notes" })).toBe(`${LRI}2 notes${PDI}`);
  });

  test("German and English get no marks at all", () => {
    for (const i18n of [createI18n("de", DE), createI18n("en")]) {
      const all = i18n.t("Hello {name}", { name: "أميرة" }) + i18n.t("Not translated {x}", { x: -1 }) + i18n.plural(2, { one: "#", other: "#" });
      expect(stripIsolates(all)).toBe(all);
    }
  });

  test("stripIsolates removes exactly the marks", () => {
    expect(stripIsolates(`${LRI}a${PDI} ${FSI}b${PDI}\u2067c`)).toBe("a bc");
  });
});

describe("<T> with a translation", () => {
  test("elements keep their place in the translated order", () => {
    setLanguage("ar", AR);
    const code = createElement("code", null, "4821");
    const out = T({
      children: ["No link? Send this code to the bot: ", code],
      message: "No link? Send this code to the bot: <0>{code}</0>",
      values: { code: "4821" },
      components: [createElement("code")],
    });
    expect(stripIsolates(textOf(out))).toBe("لا يوجد رابط؟ أرسل هذا الرمز إلى البوت: 4821");
    const kids = (out as { props: { children: ReactNode[] } }).props.children;
    expect(isValidElement(kids[1]) && kids[1].type).toBe("code");
  });

  test("a translator may reorder elements; an empty element stays empty", () => {
    setLanguage("ar", AR);
    const out = T({
      children: "ignored",
      message: "Read the <0>terms</0> and the <1>privacy policy</1><2/>",
      values: {},
      components: [createElement("a", { href: "/terms" }), createElement("a", { href: "/privacy" }), createElement("br")],
    });
    const kids = (out as { props: { children: ReactNode[] } }).props.children.filter(isValidElement) as { type: string; props: { href?: string } }[];
    expect(kids.map((k) => `${k.type}:${k.props.href ?? ""}`)).toEqual(["a:/privacy", "a:/terms", "br:"]);
    expect(stripIsolates(textOf(out))).toBe("اقرأ سياسة الخصوصية والشروط");
  });

  test("a value with < in it cannot become a tag", () => {
    setLanguage("ar", AR);
    const out = T({
      children: "x",
      message: "No link? Send this code to the bot: <0>{code}</0>",
      values: { code: "<1>a</1>" },
      components: [createElement("code")],
    });
    expect(stripIsolates(textOf(out))).toContain("<1>a</1>");
  });

  test("no translation, or tags that do not fit: the English children, held left to right in Arabic", () => {
    setLanguage("ar", { ...AR, "A <0>b</0>": "bad </0> tags <0>" });
    const english = ["A ", createElement("b", { key: 1 }, "b")];
    for (const message of ["Not in the catalog <0>b</0>", "A <0>b</0>"]) {
      const out = T({ children: english, message, values: {}, components: [createElement("b")] });
      expect(textOf(out)).toBe(`${LRI}A b${PDI}`);
    }
    setLanguage("de", DE);
    expect(T({ children: english, message: "Not in the catalog <0>b</0>", components: [createElement("b")] })).toBe(english);
  });
});

describe("the language in use", () => {
  test("setLanguage switches t, plural, __t and __tx; null goes back to English", () => {
    setLanguage("de", DE);
    expect([getLanguage(), isRtl(), t("Save"), __t("Save"), __tx("Hello {name}", { name: "A" }), plural(2, { one: "# patient", other: "# patients" })]).toEqual([
      "de", false, "Speichern", "Speichern", "Hallo A", "2 Patienten",
    ]);
    setLanguage("ar", AR);
    expect([getLanguage(), isRtl(), t("Save")]).toEqual(["ar", true, "حفظ"]);
    setActiveI18n(null);
    expect([getLanguage(), t("Save")]).toEqual(["en", "Save"]);
  });

  test("on the web server nothing can set a language for everyone", () => {
    const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
    env.NEXT_RUNTIME = "nodejs";
    try {
      expect(setActiveI18n(createI18n("ar", AR))).toBe(false);
      expect(setLanguage("de", DE).lang).toBe("de"); // the translator is made, but not installed
      expect(getLanguage()).toBe("en");
      expect(t("Save")).toBe("Save");
    } finally {
      delete env.NEXT_RUNTIME;
    }
    expect(setActiveI18n(createI18n("de", DE))).toBe(true);
    expect(t("Save")).toBe("Speichern");
  });

  test("a request's translator wins over the tab's, and two requests do not mix", () => {
    setLanguage("de", DE);
    const ar = createI18n("ar", AR);
    let request: ReturnType<typeof createI18n> | null = ar;
    const before = setI18nResolver(() => request);
    try {
      expect(currentI18n()).toBe(ar);
      expect(t("Save")).toBe("حفظ");
      request = createI18n("en");
      expect(t("Save")).toBe("Save");
      request = null;
      expect(t("Save")).toBe("Speichern");
    } finally {
      setI18nResolver(before);
    }
  });

  test("the public entry holds what the contract promises", () => {
    const names = [
      "t", "msg", "plural", "getLanguage", "dirOf", "isRtl", "clinicalNumber", "clinicalDate",
      "uiLanguageOf", "stripIsolates", "createI18n", "setActiveI18n", "setLanguage", "offeredLanguages", "messageKey",
      "pluralMessage", "clinicalDateOr", "pluralCategory", "parseMessage", "placeholdersOf", "LANGUAGE_NAMES", "UI_LANGUAGES",
    ];
    for (const name of names) expect(`${name}: ${typeof (facade as Record<string, unknown>)[name]}`).not.toBe(`${name}: undefined`);
  });
});
