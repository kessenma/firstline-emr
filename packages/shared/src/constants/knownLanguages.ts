// packages/shared/src/constants/knownLanguages.ts
// Docs: https://docs.firstline.care/clinicians/getting-started/
// The languages a staff member can say they speak (users.languages, text[]), with an optional
// level each (users.language_levels, jsonb: stored name -> level). Board voice-tinyasr Q10: the
// eight of constants/languages.ts plus German and Dari, stored by English name. Q12: levels
// native, fluent or basic, shown in the staff directory. Separate from constants/languages.ts and
// the patient-language lists on purpose (the unmerged feat/languages branch rewrites those).
// Pure: the web and the phone read the same list and the same checks.

export interface KnownLanguage {
  /** BCP 47 code (Dari is fa-AF). */
  code: string;
  /** English name: what is stored in users.languages. */
  name: string;
  /** The name in the language itself. */
  nativeName: string;
  /** Written right to left (the native name is shown that way). */
  rtl: boolean;
}

export const KNOWN_LANGUAGES: readonly KnownLanguage[] = [
  { code: 'en', name: 'English', nativeName: 'English', rtl: false },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', rtl: true },
  { code: 'fa', name: 'Farsi', nativeName: 'فارسی', rtl: true },
  { code: 'fa-AF', name: 'Dari', nativeName: 'دری', rtl: true },
  { code: 'ps', name: 'Pashto', nativeName: 'پښتو', rtl: true },
  { code: 'tr', name: 'Turkish', nativeName: 'Türkçe', rtl: false },
  { code: 'ur', name: 'Urdu', nativeName: 'اردو', rtl: true },
  { code: 'es', name: 'Spanish', nativeName: 'Español', rtl: false },
  { code: 'fr', name: 'French', nativeName: 'Français', rtl: false },
  { code: 'de', name: 'German', nativeName: 'Deutsch', rtl: false },
];

/** The stored names, in list order. */
export const KNOWN_LANGUAGE_NAMES: readonly string[] = KNOWN_LANGUAGES.map((l) => l.name);

export const LANGUAGE_LEVELS = ['native', 'fluent', 'basic'] as const;
export type LanguageLevel = (typeof LANGUAGE_LEVELS)[number];

/** Stored name -> level. A language without a key has no level given. */
export type LanguageLevels = Partial<Record<string, LanguageLevel>>;

export const LANGUAGE_LEVEL_LABELS: Record<LanguageLevel, string> = {
  native: 'Native',
  fluent: 'Fluent',
  basic: 'Basic',
};

/** The listed language with this stored name, or undefined (free text from older rows). */
export function knownLanguage(name: string): KnownLanguage | undefined {
  return KNOWN_LANGUAGES.find((l) => l.name === name);
}

export function isLanguageLevel(value: unknown): value is LanguageLevel {
  return typeof value === 'string' && (LANGUAGE_LEVELS as readonly string[]).includes(value);
}

/** "Arabic · native", or just the name when no level is given. */
export function languageChipLabel(name: string, level?: LanguageLevel | null): string {
  return level ? `${name} · ${level}` : name;
}

export type LanguageCheck<T> = { ok: true; value: T } | { ok: false; message: string };

/**
 * The languages a save may store: each listed name, and each value the person already has (old
 * free text stays as it is; it is never dropped). Other values are left out, as before. Trimmed,
 * no duplicates, in the order sent.
 */
export function checkKnownLanguages(
  sent: unknown,
  stored: readonly string[] | null | undefined,
): LanguageCheck<string[]> {
  if (!Array.isArray(sent)) return { ok: false, message: 'Languages must be a list.' };
  const held = new Set(stored ?? []);
  const out: string[] = [];
  for (const value of sent) {
    if (typeof value !== 'string') return { ok: false, message: 'Each language must be a name.' };
    // A held value is kept byte for byte; a new one is trimmed and must be listed.
    const name = held.has(value) ? value : value.trim();
    if (!name || out.includes(name)) continue;
    if (held.has(name) || knownLanguage(name)) out.push(name);
  }
  return { ok: true, value: out };
}

/**
 * The levels a save may store for these languages: keys must be listed names and values one of
 * LANGUAGE_LEVELS; a key whose language isn't in `languages` is dropped. null/undefined or no
 * key left: null (no levels given).
 */
export function checkLanguageLevels(
  sent: unknown,
  languages: readonly string[],
): LanguageCheck<LanguageLevels | null> {
  if (sent === null || sent === undefined) return { ok: true, value: null };
  if (typeof sent !== 'object' || Array.isArray(sent)) {
    return { ok: false, message: 'Language levels must be an object of language name to level.' };
  }
  const out: LanguageLevels = {};
  for (const [name, level] of Object.entries(sent as Record<string, unknown>)) {
    if (!knownLanguage(name)) {
      return { ok: false, message: `A level can only be given for a listed language, not "${name}".` };
    }
    if (level === null || level === undefined) continue;
    if (!isLanguageLevel(level)) {
      return { ok: false, message: `The level of ${name} must be native, fluent or basic.` };
    }
    if (languages.includes(name)) out[name] = level;
  }
  return { ok: true, value: Object.keys(out).length > 0 ? out : null };
}

/** Levels kept for the languages still held (after languages changed without levels sent). */
export function pruneLanguageLevels(
  levels: LanguageLevels | null | undefined,
  languages: readonly string[],
): LanguageLevels | null {
  const checked = checkLanguageLevels(levels ?? null, languages);
  return checked.ok ? checked.value : null;
}

/** Levels read from the database (jsonb object) or the phone's copy (JSON text); bad entries skipped. */
export function parseLanguageLevels(raw: unknown): LanguageLevels {
  let value = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: LanguageLevels = {};
  for (const [name, level] of Object.entries(value as Record<string, unknown>)) {
    if (isLanguageLevel(level)) out[name] = level;
  }
  return out;
}

/** A language list read from the phone's copy of users.languages (JSON text) or an array. */
export function parseLanguageList(raw: unknown): string[] {
  let value = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && v.length > 0) : [];
}

/** Listed languages not yet chosen, in list order (the "add a language" choices). */
export function languagesToAdd(chosen: readonly string[]): KnownLanguage[] {
  return KNOWN_LANGUAGES.filter((l) => !chosen.includes(l.name));
}

/** What a person's languages read as in a list or directory: "Arabic · native, English". */
export function languagesLine(languages: readonly string[], levels: LanguageLevels | null | undefined): string {
  return languages.map((name) => languageChipLabel(name, levels?.[name])).join(', ');
}

/** The staff directory's line under a person: "Speaks Arabic · native, English", or "" for none. */
export function speaksLine(languages: readonly string[] | null | undefined, levels: LanguageLevels | null | undefined): string {
  const list = (languages ?? []).filter((l) => l.length > 0);
  return list.length > 0 ? `Speaks ${languagesLine(list, levels)}` : '';
}
