// apps/web/lib/i18n/catalogStore.ts
//
// Where a loaded catalog is kept, by language. No imports: the server, the server's HTML pass
// of browser components and the browser all read it.
//
//   browser  the catalog script (`/api/i18n/<lang>.<hash>.js`) writes it before the app starts
//   server   `loadCatalog()` in catalogs.ts writes it when a language is first asked for
//
// A catalog is the same for everybody who reads that language, so keeping it per process is
// safe. What is never kept per process is a language: that travels with each request.
import type { Catalog, UiLanguage } from "@firstline/shared/i18n";

/** The name the catalog script writes to. Keep in step with `catalogScript()` in catalogs.ts. */
export const CATALOG_GLOBAL = "__flI18n";

type Store = Partial<Record<UiLanguage, Catalog>>;
const holder = globalThis as unknown as Record<string, Store | undefined>;

export function keepCatalog(lang: UiLanguage, catalog: Catalog): void {
  const store = holder[CATALOG_GLOBAL] ?? (holder[CATALOG_GLOBAL] = {});
  store[lang] = catalog;
}

/** The catalog of a language, or null when none was loaded (English then shows). */
export function keptCatalog(lang: UiLanguage): Catalog | null {
  const store = holder[CATALOG_GLOBAL];
  if (!store || !Object.prototype.hasOwnProperty.call(store, lang)) return null;
  const catalog = store[lang];
  return typeof catalog === "object" && catalog !== null ? catalog : null;
}
