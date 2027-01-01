// apps/mobile/src/utils/knownLanguages.ts
// The phone's side of the languages a person speaks (@firstline/shared/constants/knownLanguages):
// the picker's options and the synced users row (languages and language_levels as JSON text).
// Pure.

import {
  KNOWN_LANGUAGES,
  knownLanguage,
  parseLanguageLevels,
  parseLanguageList,
  type LanguageLevel,
  type LanguageLevels,
} from '@firstline/shared/constants/knownLanguages';

export interface LanguageOption {
  label: string;
  value: string;
  description?: string;
}

/**
 * The picker's options: the listed languages with their own-language name, then values the
 * person holds that aren't listed (old free text), so they stay ticked and are kept.
 */
export function languagePickerOptions(selected: readonly string[]): LanguageOption[] {
  const listed = KNOWN_LANGUAGES.map((l) => ({
    label: l.name,
    value: l.name,
    description: l.nativeName !== l.name ? l.nativeName : undefined,
  }));
  const held = selected
    .filter((name) => !knownLanguage(name))
    .map((name) => ({ label: name, value: name, description: 'Kept from before' }));
  return [...listed, ...held];
}

/** languages and language_levels of a synced users row (JSON text, or null before a sync). */
export function languagesOfRow(row: {
  languages?: string | null;
  language_levels?: string | null;
}): { languages: string[]; languageLevels: LanguageLevels | null } {
  const languages = parseLanguageList(row.languages ?? null);
  const levels = parseLanguageLevels(row.language_levels ?? null);
  return { languages, languageLevels: Object.keys(levels).length > 0 ? levels : null };
}

/** The same levels with one changed; null when none are left. */
export function withLanguageLevel(
  levels: LanguageLevels | null | undefined,
  language: string,
  level: LanguageLevel | null,
): LanguageLevels | null {
  const next: LanguageLevels = { ...(levels ?? {}) };
  if (level) next[language] = level;
  else delete next[language];
  return Object.keys(next).length > 0 ? next : null;
}

/** Levels kept for the languages still chosen (after the picker changed the list). */
export function levelsForLanguages(
  levels: LanguageLevels | null | undefined,
  languages: readonly string[],
): LanguageLevels | null {
  const next: LanguageLevels = {};
  for (const [name, level] of Object.entries(levels ?? {})) {
    if (level && languages.includes(name)) next[name] = level;
  }
  return Object.keys(next).length > 0 ? next : null;
}
