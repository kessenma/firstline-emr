// packages/shared/src/i18n/core.ts
//
// The heart of the i18n facade: languages, direction, catalogs, and the functions that turn
// an English source text into the text for the person's language. No React and no package
// imports, so server code, the command line, the phone and every test can load it.
//
// English text is the message and its own key (plan D2). With no catalog every function
// returns the English with its values filled in: that is the state of every test (D17).
import { fillPlain, formatParts, hasIcuChoice, parseMessage, type MessagePart } from "./engine";
import { DEFAULT_FORMATS, formatsOr, type DisplayFormats } from "./formats";
import { clinicalNumber } from "./numbers";
import { pluralCategory } from "./pluralRules";

export const UI_LANGUAGES = ["en", "ar", "de"] as const;
export type UiLanguage = (typeof UI_LANGUAGES)[number];
/** The language the source is written in, and the fallback. */
export const SOURCE_LANGUAGE: UiLanguage = "en";
export type Direction = "ltr" | "rtl";

/** A language's name in the picker: written in that language, never translated. */
export const LANGUAGE_NAMES: Readonly<Record<UiLanguage, string>> = {
  en: "English",
  ar: "العربية",
  de: "Deutsch",
};

export function isUiLanguage(value: unknown): value is UiLanguage {
  return typeof value === "string" && (UI_LANGUAGES as readonly string[]).includes(value);
}

export function dirOf(lang: UiLanguage): Direction {
  return lang === "ar" ? "rtl" : "ltr";
}

/**
 * The tag for code outside the facade that must be given a locale (a third-party picker).
 * Arabic asks for Latin digits. The facade itself never formats through the device.
 */
export function formatTagOf(lang: UiLanguage): string {
  return lang === "ar" ? "ar-u-nu-latn" : lang;
}

/** A patient's stored language name ("Arabic", "german") as a UI language; anything else is English. */
export function uiLanguageOf(patientLanguage: string | null | undefined): UiLanguage {
  const name = typeof patientLanguage === "string" ? patientLanguage.trim().toLowerCase() : "";
  if (name === "arabic") return "ar";
  if (name === "german") return "de";
  return "en";
}

/**
 * Reads the `UI_LANGUAGES` setting ("en,ar,de"): the languages offered to staff. English is
 * always offered and comes first; unknown codes are dropped. Unset or empty means every
 * language (on by default, staff-side-to-main.md); `en` means English only, which is the
 * feature switched off (plan D20).
 * `packages/shared/i18n-tools/setting.cjs` is the same rule for the build configs.
 */
export function offeredLanguages(setting: string | null | undefined): UiLanguage[] {
  if (String(setting ?? "").trim() === "") return [...UI_LANGUAGES];
  const out: UiLanguage[] = [SOURCE_LANGUAGE];
  for (const raw of String(setting ?? "").split(/[\s,;]+/)) {
    const code = raw.trim().toLowerCase();
    if (isUiLanguage(code) && !out.includes(code)) out.push(code);
  }
  return out;
}

// ── Messages ─────────────────────────────────────────────────────────────────────────────

/** What `msg()` returns: a text marked for translation, translated where it is shown. */
export interface MessageDescriptor {
  readonly message: string;
  readonly context?: string;
}
export type Message = string | MessageDescriptor;
export type MessageValues = Readonly<Record<string, string | number | null | undefined>>;
export interface MessageOptions {
  /** Tells two meanings of the same English apart ("Order" the verb, "Order" the noun). */
  context?: string;
}
/** English forms of a plural. `#` prints the count; `{name}` takes a value. */
export interface PluralForms {
  one: string;
  other: string;
}

/** Separates the English text from its context in a catalog key (U+241F). */
export const CONTEXT_MARK = "\u241f";

/** The catalog key of a message: the English text, then U+241F and the context when there is one. */
export function messageKey(message: string, context?: string): string {
  return context ? message + CONTEXT_MARK + context : message;
}

/** Marks a label kept in a list of constants. It only marks: show it with `t(label)`. */
export function msg(message: string, opts?: MessageOptions): MessageDescriptor {
  return opts?.context ? { message, context: opts.context } : { message };
}

/** The one message a plural is stored as. The marker and the review tool build the same text. */
export function pluralMessage(forms: PluralForms): string {
  return `{count, plural, one {${forms.one}} other {${forms.other}}}`;
}

// ── Mixed direction (plan D10) ───────────────────────────────────────────────────────────

/** Left-to-right isolate, first-strong isolate, pop directional isolate. */
export const LRI = "\u2066";
export const FSI = "\u2068";
export const PDI = "\u2069";
const STRONG_RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;

/** Removes the direction isolates the facade adds. For tests that compare Arabic text. */
export function stripIsolates(text: string): string {
  return text.replace(/[\u2066-\u2069]/g, "");
}

/**
 * Wraps a value so it keeps its own direction inside right-to-left text. Text with Arabic or
 * Hebrew letters takes the direction of its first strong letter; everything else (a number,
 * "-2.5", "120/80", "1.5 mg") is held left to right, so a minus sign or a unit cannot move.
 */
export function isolate(text: string): string {
  if (text === "") return text;
  return (STRONG_RTL.test(text) ? FSI : LRI) + text + PDI;
}

// ── One language, one catalog ────────────────────────────────────────────────────────────

/** What the apps load: `{ "<English>␟<context>": "<translation>" }`. */
export type Catalog = Readonly<Record<string, string>>;

export interface I18n {
  readonly lang: UiLanguage;
  readonly dir: Direction;
  /**
   * The person's display formats (README D21): how clinical numbers and dates are shown.
   * The defaults unless they were given; they travel with the translator, so on a server
   * they belong to the request like the language.
   */
  readonly formats: DisplayFormats;
  /** The same translator (language, catalog) with other formats. */
  withFormats(formats: Partial<DisplayFormats>): I18n;
  /** The text for a message. No translation gives the English, values filled in. */
  t(message: Message, values?: MessageValues, opts?: MessageOptions): string;
  /** A plural: `plural(n, { one: "# patient", other: "# patients" })`. */
  plural(count: number, forms: PluralForms, values?: MessageValues): string;
  /** True when the catalog holds a translation for the message. */
  has(message: Message, opts?: MessageOptions): boolean;
}

const sourceCache = new Map<string, MessagePart[] | null>();

/** An English source text with its values. ICU is read only when the text has a plural or select. */
function sourceText(message: string, values: MessageValues | undefined, show: (v: unknown) => string): string {
  if (hasIcuChoice(message)) {
    let parts = sourceCache.get(message);
    if (parts === undefined) {
      try {
        parts = parseMessage(message);
      } catch {
        parts = null;
      }
      sourceCache.set(message, parts);
    }
    if (parts) {
      return formatParts(parts, values, {
        pluralCategory: (n) => pluralCategory(SOURCE_LANGUAGE, n),
        show,
        showCount: (n) => clinicalNumber(n),
      });
    }
  }
  return fillPlain(message, values, show);
}

const plainValue = (v: unknown): string => String(v);
const isolatedValue = (v: unknown): string => isolate(String(v));

/**
 * Makes the translator for one language. On a server make one per request and pass it on;
 * in a browser or on a phone make one and hand it to `setActiveI18n`.
 */
export function createI18n(lang: UiLanguage, catalog?: Catalog | null, formats?: Partial<DisplayFormats> | null): I18n {
  const dir = dirOf(lang);
  const shownFormats: DisplayFormats = formats ? formatsOr(formats) : DEFAULT_FORMATS;
  const rtl = dir === "rtl";
  const show = rtl ? isolatedValue : plainValue;
  const entries: Catalog = lang === SOURCE_LANGUAGE || !catalog ? {} : catalog;
  const compiled = new Map<string, MessagePart[] | null>();

  const translation = (key: string): MessagePart[] | null => {
    let parts = compiled.get(key);
    if (parts !== undefined) return parts;
    const text = Object.prototype.hasOwnProperty.call(entries, key) ? entries[key] : "";
    try {
      parts = typeof text === "string" && text !== "" ? parseMessage(text) : null;
    } catch {
      parts = null; // a translation that does not parse is treated as missing
    }
    compiled.set(key, parts);
    return parts;
  };

  /** English shown for lack of a translation is one left-to-right run on a right-to-left screen. */
  const fallback = (text: string) => (rtl && text !== "" ? LRI + text + PDI : text);
  const showCount = (n: number) => {
    const text = clinicalNumber(n);
    return rtl && !/^\d+$/.test(text) ? isolate(text) : text;
  };
  const split = (message: Message, opts?: MessageOptions) =>
    typeof message === "string"
      ? { text: message, context: opts?.context }
      : { text: message.message, context: opts?.context ?? message.context };

  const translate = (text: string, context: string | undefined, values: MessageValues | undefined, english: () => string) => {
    const parts = translation(messageKey(text, context));
    if (parts) {
      try {
        return formatParts(parts, values, { pluralCategory: (n) => pluralCategory(lang, n), show, showCount });
      } catch {
        /* English below */
      }
    }
    return fallback(english());
  };

  return {
    lang,
    dir,
    formats: shownFormats,
    withFormats(next) {
      return createI18n(lang, catalog, { ...shownFormats, ...next });
    },
    t(message, values, opts) {
      const { text, context } = split(message, opts);
      return translate(text, context, values, () => sourceText(text, values, show));
    },
    plural(count, forms, values) {
      const all = { ...values, count };
      return translate(pluralMessage(forms), undefined, all, () => {
        const form = count === 1 || count === -1 ? forms.one : forms.other;
        return fillPlain(form.replace(/#/g, clinicalNumber(count)), values, show);
      });
    },
    has(message, opts) {
      const { text, context } = split(message, opts);
      return translation(messageKey(text, context)) !== null;
    },
  };
}

// ── The language in use ──────────────────────────────────────────────────────────────────

const ENGLISH = createI18n(SOURCE_LANGUAGE);
let active: I18n = ENGLISH;
let resolver: (() => I18n | null | undefined) | null = null;

// Typed here so the file needs no Node or DOM typings; module scope, so nothing is redeclared.
declare const process: { env?: { NEXT_RUNTIME?: string } } | undefined;

/** True inside the web server (Next sets NEXT_RUNTIME there and nowhere else). */
function onWebServer(): boolean {
  if ((globalThis as { window?: unknown }).window !== undefined) return false;
  return typeof process !== "undefined" && !!process.env && !!process.env.NEXT_RUNTIME;
}

/**
 * Sets the language of this browser tab or this phone. On the web server it does nothing
 * and returns false: a server answers many people at once, so there the language travels
 * with the request (`requestI18n()` in the web app), never in a module (plan F9).
 */
export function setActiveI18n(i18n: I18n | null): boolean {
  if (onWebServer()) return false;
  active = i18n ?? ENGLISH;
  return true;
}

/**
 * `setActiveI18n(createI18n(lang, catalog, formats))`; returns the translator. The formats in
 * use are kept unless others are given: a change of language is not a change of format.
 */
export function setLanguage(lang: UiLanguage, catalog?: Catalog | null, formats?: Partial<DisplayFormats>): I18n {
  const i18n = createI18n(lang, catalog, formats ?? active.formats);
  setActiveI18n(i18n);
  return i18n;
}

/**
 * Sets this browser tab's or this phone's display formats and keeps its language. Like
 * `setActiveI18n` it does nothing on the web server and returns false there.
 */
export function setActiveFormats(formats: Partial<DisplayFormats>): boolean {
  if (onWebServer()) return false;
  active = active.withFormats(formats);
  return true;
}

/**
 * For the two `auto` modules only: where to look for the request's or the render's language
 * before the tab's or phone's own. Returns the resolver that was set before.
 */
export function setI18nResolver(fn: (() => I18n | null | undefined) | null): (() => I18n | null | undefined) | null {
  const before = resolver;
  resolver = fn;
  return before;
}

/** The translator in use here and now. English when nothing was set. */
export function currentI18n(): I18n {
  return (resolver && resolver()) || active;
}

export function getLanguage(): UiLanguage {
  return currentI18n().lang;
}

export function isRtl(): boolean {
  return currentI18n().dir === "rtl";
}

export function t(message: Message, values?: MessageValues, opts?: MessageOptions): string {
  return currentI18n().t(message, values, opts);
}

export function plural(count: number, forms: PluralForms, values?: MessageValues): string {
  return currentI18n().plural(count, forms, values);
}
