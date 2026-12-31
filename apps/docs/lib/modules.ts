/**
 * Organisation modules: parts of Firstline an organization switches on or off as a whole
 * (docs/features/org-modules/README.md, D13). A page that is wholly about one module says so in
 * its frontmatter, and the page shows a small tag under its title (components/module-tag.tsx):
 *
 *   modules:
 *     - surgery
 *
 * The keys and titles are copied from `MODULES` in packages/shared/src/modules/index.ts: the docs
 * site doesn't import @firstline/shared (apps/docs/CLAUDE.md). lib/modules.test.ts fails when the
 * two lists differ, and lib/source.ts fails the build on a key that isn't listed here.
 */

export const DOCS_MODULES = [
  { key: "surgery", title: "Surgery and theatre" },
  { key: "anesthesia_record", title: "Anesthesia record" },
] as const;

export type DocsModuleKey = (typeof DOCS_MODULES)[number]["key"];

/**
 * Where a module tag links. The Beta features page for now; Phase 1 of the org-modules plan adds
 * /admin/modules/ (the page that explains the switches) and changes this line.
 */
export const MODULES_PATH = "/admin/beta-features/";

export function isDocsModuleKey(value: unknown): value is DocsModuleKey {
  return typeof value === "string" && DOCS_MODULES.some((m) => m.key === value);
}

export function moduleTitle(key: DocsModuleKey): string {
  return DOCS_MODULES.find((m) => m.key === key)!.title;
}

/**
 * Problems with a page's `modules:` frontmatter, for the page schema (lib/source.ts). Missing is
 * fine; otherwise a list of known keys, each once.
 */
export function modulesFrontmatterErrors(value: unknown): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return ["must be a list of module keys"];
  const known = DOCS_MODULES.map((m) => m.key).join(", ");
  const errors: string[] = [];
  value.forEach((v, i) => {
    if (!isDocsModuleKey(v)) errors.push(`unknown module ${JSON.stringify(v)} (known: ${known})`);
    else if (value.indexOf(v) !== i) errors.push(`${v} is listed twice`);
  });
  return errors;
}

/** The module keys of a page, from its frontmatter, in the order of DOCS_MODULES. */
export function getModules(data: unknown): DocsModuleKey[] {
  const list = (data as { modules?: unknown }).modules;
  if (!Array.isArray(list)) return [];
  return DOCS_MODULES.map((m) => m.key).filter((k) => list.includes(k));
}
