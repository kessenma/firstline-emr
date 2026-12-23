// apps/mobile/src/i18n/catalogs.ts
//
// The translations that travel inside the app bundle (docs/features/languages, contract.md
// → Catalogs and files). The phone never fetches a catalog: it works offline from its first
// start. The files are the ones the review tool writes; nothing here edits them.
//
// The shared package has no export for its generated files, so they are named by path, as
// the web does. Each file is read only when its language is asked for.
import { SOURCE_LANGUAGE, type Catalog, type UiLanguage } from '@firstline/shared/i18n';

/** The languages this bundle carries: English, and one catalog file each for the others. */
export const CARRIED_LANGUAGES: readonly UiLanguage[] = ['en', 'ar', 'de'];

function fileOf(lang: UiLanguage): unknown {
  switch (lang) {
    case 'ar':
      return require('../../../../packages/shared/src/i18n/catalogs/ar.json');
    case 'de':
      return require('../../../../packages/shared/src/i18n/catalogs/de.json');
    default:
      return null;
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
 * catalog: the language and its direction stay, and every text shows in English.
 */
export function bundledCatalog(lang: UiLanguage): Catalog | null {
  if (lang === SOURCE_LANGUAGE) return null;
  try {
    return asCatalog(fileOf(lang));
  } catch {
    return asCatalog(null);
  }
}

/** What the review tool last wrote about each language (draft or not). */
export function reviewStatusFile(): unknown {
  try {
    return require('../../../../packages/shared/src/i18n/review/status.json');
  } catch {
    return null;
  }
}
