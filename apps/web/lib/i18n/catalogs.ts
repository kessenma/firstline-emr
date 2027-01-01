// apps/web/lib/i18n/catalogs.ts
//
// The translation catalogs on the web server: loaded once per language, kept for the server's
// own renders, and turned into the script a browser loads (docs/features/languages,
// contract.md → Web specifics; finding F25: the page carries only the language code).
//
// Server only. The files are the ones the review tool writes; nothing here edits them.
import "server-only";
import { createHash } from "crypto";
import { SOURCE_LANGUAGE, type Catalog, type UiLanguage } from "@firstline/shared/i18n";
import { CATALOG_GLOBAL, keepCatalog } from "./catalogStore";
import { catalogScriptSrc } from "./languages";
// The shared package has no export for its generated files yet, so they are named by path.
import reviewStatus from "../../../../packages/shared/src/i18n/review/status.json";

type Translated = Exclude<UiLanguage, "en">;

// Each file is its own piece of the server build and is read only when its language is asked for.
const FILES: Record<Translated, () => Promise<{ default: unknown }>> = {
  ar: () => import("../../../../packages/shared/src/i18n/catalogs/ar.json"),
  de: () => import("../../../../packages/shared/src/i18n/catalogs/de.json"),
};

export interface LoadedCatalog {
  catalog: Catalog;
  /** The script a browser runs to get the same catalog. */
  script: string;
  /** Changes when the catalog does, so the script can be cached for good. */
  hash: string;
  src: string;
}

const loaded = new Map<Translated, Promise<LoadedCatalog>>();

/** Only text entries count; anything else in the file is dropped. */
function asCatalog(data: unknown): Catalog {
  const out: Record<string, string> = Object.create(null);
  if (typeof data !== "object" || data === null || Array.isArray(data)) return out;
  for (const [key, value] of Object.entries(data)) {
    if (typeof value === "string" && value !== "") out[key] = value;
  }
  return out;
}

/** `self.__flI18n.<lang> = <catalog>`, with the catalog as JSON text so no key can act as code. */
function catalogScript(lang: Translated, catalog: Catalog): string {
  const json = JSON.stringify(JSON.stringify(catalog));
  return `(self.${CATALOG_GLOBAL}=self.${CATALOG_GLOBAL}||{}).${lang}=JSON.parse(${json});\n`;
}

/** The catalog of a language. English has none. */
export function loadCatalog(lang: UiLanguage): Promise<LoadedCatalog | null> {
  if (lang === SOURCE_LANGUAGE || !Object.prototype.hasOwnProperty.call(FILES, lang)) return Promise.resolve(null);
  const code = lang as Translated;
  let entry = loaded.get(code);
  if (!entry) {
    entry = FILES[code]().then((file) => {
      const catalog = asCatalog(file.default);
      const script = catalogScript(code, catalog);
      const hash = createHash("sha256").update(script).digest("hex").slice(0, 12);
      keepCatalog(code, catalog);
      return { catalog, script, hash, src: catalogScriptSrc(code, hash) };
    });
    // A failed read is tried again by the next request instead of being remembered.
    entry.catch(() => loaded.delete(code));
    loaded.set(code, entry);
  }
  return entry;
}

/** What the review tool last wrote about each language (draft or not). */
export function reviewStatusFile(): unknown {
  return reviewStatus;
}
