import Link from "next/link";
import { MODULES_PATH, moduleTitle, type DocsModuleKey } from "@/lib/modules";

/**
 * The tags under a page's title for the organisation modules the page is about, from its
 * `modules:` frontmatter (lib/modules.ts). Greyscale like the Beta badge (components/beta.tsx);
 * square corners so the two don't read as one kind of mark. Each tag links to the page that
 * explains switching parts of Firstline on and off.
 */
export function ModuleTags({ modules }: { modules: readonly DocsModuleKey[] }) {
  if (!modules.length) return null;
  return (
    <div className="not-prose -mt-1 flex flex-wrap items-center gap-1.5">
      {modules.map((key) => (
        <ModuleTag key={key} module={key} />
      ))}
    </div>
  );
}

export function ModuleTag({ module }: { module: DocsModuleKey }) {
  const title = moduleTitle(module);
  return (
    <Link
      href={MODULES_PATH}
      title={`Part of the ${title} module, which an organization can switch on or off`}
      className="inline-flex items-center rounded-md border border-fd-foreground/40 bg-fd-muted px-2 py-1 text-xs font-medium leading-none text-fd-foreground no-underline transition-colors hover:bg-fd-accent"
    >
      {title}
    </Link>
  );
}
