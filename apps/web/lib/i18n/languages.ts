// apps/web/lib/i18n/languages.ts
//
// Which language a web request is answered in (docs/features/languages, contract.md → Web
// specifics). Plain functions with no Next import, so the server, the browser and the tests
// all load the same rules.
//
//   1. the cookie `fl_lang`, when it names an offered language
//   2. the browser's Accept-Language header
//   3. English
//
// The cookie is not a secret and anyone can write anything into it. Only an exact, offered
// code is ever taken from it; the code that reaches the page is one of ours, never the
// cookie's own text.
import { SOURCE_LANGUAGE, UI_LANGUAGES, type Direction, type UiLanguage } from "@firstline/shared/i18n";

/** The staff member's language on this browser. Set by the language picker. */
export const LANGUAGE_COOKIE = "fl_lang";
/** One year. */
export const LANGUAGE_COOKIE_MAX_AGE_S = 60 * 60 * 24 * 365;

/** What the root layout hands to the browser side. Present only when languages are offered. */
export interface I18nBoot {
  lang: UiLanguage;
  dir: Direction;
  /** Languages the picker lists: English first. */
  offered: UiLanguage[];
  /** Offered languages nobody has reviewed yet (plan D7). */
  drafts: UiLanguage[];
  /** Address of the catalog script of `lang`; absent for English. */
  catalogSrc?: string;
}

/** One of our codes, written exactly as we write it. Nothing is trimmed or lower-cased. */
function exactCode(value: string): UiLanguage | null {
  for (const code of UI_LANGUAGES) if (value === code) return code;
  return null;
}

/**
 * The language a cookie value stands for: `undefined` when there is no cookie (the next
 * source is asked), else an offered language, else English. A cookie that holds anything but
 * an exact offered code never selects a language.
 */
export function languageFromCookie(
  value: string | null | undefined,
  offered: readonly UiLanguage[],
): UiLanguage | undefined {
  if (value === undefined || value === null) return undefined;
  const code = exactCode(value);
  return code && offered.includes(code) ? code : SOURCE_LANGUAGE;
}

// A browser sends a handful of entries. Longer input is cut, not parsed.
const MAX_HEADER_LENGTH = 400;
const MAX_HEADER_ENTRIES = 20;

/**
 * The best offered language of an Accept-Language header (`de-AT,de;q=0.9,en;q=0.8`), or
 * null. Highest weight wins, earlier entry on a tie; `q=0` means "not this one".
 */
export function languageFromAcceptLanguage(
  header: string | null | undefined,
  offered: readonly UiLanguage[],
): UiLanguage | null {
  if (typeof header !== "string" || header === "") return null;
  let best: UiLanguage | null = null;
  let bestWeight = 0;
  const entries = header.slice(0, MAX_HEADER_LENGTH).split(",").slice(0, MAX_HEADER_ENTRIES);
  for (const entry of entries) {
    const [tag, ...params] = entry.trim().split(";");
    const primary = tag.trim().toLowerCase().split("-")[0];
    const code = exactCode(primary);
    if (!code || !offered.includes(code)) continue;
    let weight = 1;
    for (const param of params) {
      const match = /^\s*q\s*=\s*([01](?:\.\d{0,3})?)\s*$/i.exec(param);
      if (match) weight = Number(match[1]);
    }
    if (weight > bestWeight) {
      best = code;
      bestWeight = weight;
    }
  }
  return best;
}

/** Cookie, then Accept-Language, then English. Always one of `offered`. */
export function pickLanguage(input: {
  cookie: string | null | undefined;
  acceptLanguage: string | null | undefined;
  offered: readonly UiLanguage[];
}): UiLanguage {
  const fromCookie = languageFromCookie(input.cookie, input.offered);
  if (fromCookie !== undefined) return fromCookie;
  return languageFromAcceptLanguage(input.acceptLanguage, input.offered) ?? SOURCE_LANGUAGE;
}

/**
 * The offered languages that are still drafts, read from the review tool's status file
 * (`packages/shared/src/i18n/review/status.json`). A language stops being a draft only when
 * the file says so (`draft: false`), under `languages.<code>` or directly under `<code>`:
 * with no verdict it is a draft (plan D7). English is the source and never a draft.
 */
export function draftLanguages(status: unknown, offered: readonly UiLanguage[]): UiLanguage[] {
  const root = isRecord(status) ? status : {};
  const byLanguage = isRecord(root.languages) ? root.languages : root;
  return offered.filter((code) => {
    if (code === SOURCE_LANGUAGE) return false;
    const entry = byLanguage[code];
    return !(isRecord(entry) && entry.draft === false);
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The `document.cookie` text that stores a choice. */
export function languageCookie(lang: UiLanguage, secure: boolean): string {
  return `${LANGUAGE_COOKIE}=${lang}; Path=/; Max-Age=${LANGUAGE_COOKIE_MAX_AGE_S}; SameSite=Lax${secure ? "; Secure" : ""}`;
}

// ── The catalog script ───────────────────────────────────────────────────────────────────

/** Where the catalog scripts are served. Under /api, which needs no session (proxy.ts). */
export const CATALOG_SCRIPT_PATH = "/api/i18n/";
const CATALOG_SCRIPT_NAME = /^([a-z]{2})\.([0-9a-f]{12})\.js$/;

export function catalogScriptSrc(lang: UiLanguage, hash: string): string {
  return `${CATALOG_SCRIPT_PATH}${lang}.${hash}.js`;
}

/** Reads `<lang>.<hash>.js`. Null for anything else, and for English (it has no catalog). */
export function parseCatalogScriptName(name: string): { lang: UiLanguage; hash: string } | null {
  const match = CATALOG_SCRIPT_NAME.exec(name);
  if (!match) return null;
  const lang = exactCode(match[1]);
  if (!lang || lang === SOURCE_LANGUAGE) return null;
  return { lang, hash: match[2] };
}
