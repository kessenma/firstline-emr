// apps/mobile/src/i18n/catalogs.ts
//
// The translations that travel inside the app bundle (docs/features/languages, contract.md
// → Catalogs and files). The phone never fetches a catalog: it works offline from its first
// start. The files are the ones the review tool writes; nothing here edits them.
//
// The shared package has no export for its generated files, so they are named by path, as
// the web does. Each file is read only when its language is asked for.
//
// An English-only bundle (`UI_LANGUAGES` unset when it was made) does not hold the files at
// all: see `fileOf` below.
import { SOURCE_LANGUAGE, type Catalog, type UiLanguage } from '@firstline/shared/i18n';
import { buildLanguages } from './buildLanguages';

// The build constant (see buildLanguages.ts). It is named here as well because the bundler
// can only leave a file out when the condition around its `require` holds the constant itself.
declare const __FIRSTLINE_UI_LANGUAGES__: string | undefined;

/** English, and the languages that have a catalog file. */
const WITH_A_CATALOG: readonly UiLanguage[] = ['en', 'ar', 'de'];

/**
 * The languages this bundle carries: of those with a catalog file, the ones the build was
 * made for. A build that was not told its languages (tests) carries them all.
 */
export const CARRIED_LANGUAGES: readonly UiLanguage[] = (() => {
  const built = buildLanguages();
  return built ? WITH_A_CATALOG.filter((code) => built.includes(code)) : WITH_A_CATALOG;
})();

function fileOf(lang: UiLanguage): unknown {
  // One `if` on the constant, with the files in its `else`: in an English-only bundle the
  // bundler sees that the `else` is never reached and leaves the two files out.
  if (typeof __FIRSTLINE_UI_LANGUAGES__ === 'string' && __FIRSTLINE_UI_LANGUAGES__ === 'en') {
    return null;
  } else {
    switch (lang) {
      case 'ar':
        return require('../../../../packages/shared/src/i18n/catalogs/ar.json');
      case 'de':
        return require('../../../../packages/shared/src/i18n/catalogs/de.json');
      default:
        return null;
    }
  }
}

/** Only text entries count; anything else in a file is dropped. */
function asCatalog(data: unknown): Catalog {
  const out: Record<string, string> = Object.create(null);
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return out;
  for (const [key, value] of Object.entries(data)) {
    if (typeof value === 'string' && value !== '') out[key] = value;
  }
  return out;
}

/**
 * The catalog of a language; English has none. A file that cannot be read gives an empty
 * catalog: the language and its direction stay, and every text shows in English. So does a
 * language this build was not made for.
 */
export function bundledCatalog(lang: UiLanguage): Catalog | null {
  if (lang === SOURCE_LANGUAGE) return null;
  if (!CARRIED_LANGUAGES.includes(lang)) return asCatalog(null);
  try {
    return asCatalog(fileOf(lang));
  } catch {
    return asCatalog(null);
  }
}

/** What the review tool last wrote about each language (draft or not). */
export function reviewStatusFile(): unknown {
  // Left out of an English-only bundle, like the catalogs: nothing there shows a draft note.
  if (typeof __FIRSTLINE_UI_LANGUAGES__ === 'string' && __FIRSTLINE_UI_LANGUAGES__ === 'en') {
    return null;
  } else {
    try {
      return require('../../../../packages/shared/src/i18n/review/status.json');
    } catch {
      return null;
    }
  }
}
