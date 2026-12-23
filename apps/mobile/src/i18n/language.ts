// apps/mobile/src/i18n/language.ts
//
// Which language this phone uses (docs/features/languages, contract.md → Phone specifics).
// Pure functions: no storage, no React Native, no network. `index.ts` feeds them.
//
//   offered   the languages this phone may show: the build must look its text up, a catalog
//             must be in the bundle, and the server the phone points at must offer it
//   start     the person's own choice when it is offered, else the device's language when it
//             is offered, else English
import { SOURCE_LANGUAGE, UI_LANGUAGES, type UiLanguage } from '@firstline/shared/i18n';

/** MMKV: the language the person picked on this phone. Absent until they pick one. */
export const LANGUAGE_KEY = 'ui_language';

// A stored value or a device tag is a few characters. Longer input is not read.
const MAX_TAG_LENGTH = 40;
const MAX_TAGS = 20;

/** One of our codes, written exactly as we write it. */
function exactCode(value: unknown): UiLanguage | null {
  for (const code of UI_LANGUAGES) if (value === code) return code;
  return null;
}

/**
 * The languages a server's organization profile offers (`uiLanguages`), in its order.
 * Null when the profile says nothing: no profile yet, or a server from before this feature.
 */
export function serverLanguagesOf(profile: unknown): UiLanguage[] | null {
  if (typeof profile !== 'object' || profile === null) return null;
  const list = (profile as { uiLanguages?: unknown }).uiLanguages;
  if (!Array.isArray(list)) return null;
  const out: UiLanguage[] = [];
  for (const entry of list.slice(0, MAX_TAGS)) {
    const code = exactCode(entry);
    if (code && !out.includes(code)) out.push(code);
  }
  return out;
}

/**
 * The languages this phone offers. Build and server must agree:
 *
 *   build without the marker             English only, whatever the server says
 *   server says nothing, or English only English only, whatever the build can do
 *   both                                 English, then the server's languages this build carries
 */
export function offeredOnPhone(input: {
  /** The build looks its text up (the marker ran when it was bundled). */
  marked: boolean;
  /** Languages with a catalog in this bundle. */
  carried: readonly UiLanguage[];
  /** What the server offers; null when it says nothing. */
  server: readonly UiLanguage[] | null;
}): UiLanguage[] {
  const out: UiLanguage[] = [SOURCE_LANGUAGE];
  if (!input.marked || !input.server) return out;
  for (const code of input.server) {
    if (code !== SOURCE_LANGUAGE && input.carried.includes(code) && !out.includes(code)) out.push(code);
  }
  return out;
}

/** A stored choice as one of our codes; anything else (missing, damaged, unknown) is no choice. */
export function storedChoice(raw: unknown): UiLanguage | null {
  return exactCode(raw);
}

/** The language of a device tag: `ar-JO`, `ar_EG`, `de` → its first part, when it is one of ours. */
function languageOfTag(tag: unknown): UiLanguage | null {
  if (typeof tag !== 'string' || tag.length > MAX_TAG_LENGTH) return null;
  return exactCode(tag.trim().toLowerCase().split(/[-_]/)[0]);
}

/**
 * The first of the device's preferred languages that is offered here, or null.
 * A phone set to French, then Arabic, gets Arabic; set to French, then English, English.
 */
export function deviceLanguage(tags: readonly unknown[], offered: readonly UiLanguage[]): UiLanguage | null {
  for (const tag of tags.slice(0, MAX_TAGS)) {
    const code = languageOfTag(tag);
    if (code && offered.includes(code)) return code;
  }
  return null;
}

export interface StartLanguage {
  lang: UiLanguage;
  /** Why: the person's choice, the device's language, or the fallback. */
  from: 'choice' | 'device' | 'default';
}

/**
 * The language the app starts in. Always one of `offered`.
 * A stored choice that is not offered here (another server, a build without that language)
 * is passed over, not erased: it counts again where the language is offered.
 */
export function languageAtStart(input: {
  stored: unknown;
  deviceTags: readonly unknown[];
  offered: readonly UiLanguage[];
}): StartLanguage {
  const chosen = storedChoice(input.stored);
  if (chosen && input.offered.includes(chosen)) return { lang: chosen, from: 'choice' };
  const device = deviceLanguage(input.deviceTags, input.offered);
  if (device) return { lang: device, from: 'device' };
  return { lang: SOURCE_LANGUAGE, from: 'default' };
}

/**
 * The offered languages nobody has reviewed yet, from the review tool's status file. A
 * language stops being a draft only when the file says so (`draft: false`). The same rule
 * as the web's `draftLanguages` (apps/web/lib/i18n/languages.ts).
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
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
