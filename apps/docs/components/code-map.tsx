import { Code2, History } from "lucide-react";
import Link from "next/link";
import { Source } from "@/components/source";
import { GROUPS, groupOf } from "@/lib/code-map.mjs";

/**
 * The collapsed "For developers" box at the bottom of a page: the files that implement
 * what the page describes, from the page's `keyFiles` / `code` frontmatter, grouped by
 * what they are. Plus a link to the page's history when it has one.
 *
 * Paths are checked by scripts/code-refs.mjs; see lib/code-map.mjs for the format.
 */
export function CodeMap({
  keyFiles = [],
  code = [],
  historyUrl,
}: {
  keyFiles?: string[];
  code?: string[];
  historyUrl?: string;
}) {
  if (!keyFiles.length && !code.length) {
    return historyUrl ? <HistoryLink url={historyUrl} /> : null;
  }
  const keys = new Set(keyFiles.map(clean));
  const all = [...keys, ...code.map(clean).filter((p) => !keys.has(p))];
  const isDir = (p: string) =>
    code.some((c) => c.trim().endsWith("/") && clean(c) === p);
  const groups = GROUPS.map((g) => ({
    ...g,
    paths: all.filter((p) => !keys.has(p) && groupOf(p).id === g.id),
  })).filter((g) => g.paths.length);

  return (
    <section className="not-prose mt-12 border-t pt-6" aria-label="For developers">
      <details className="group rounded-xl border bg-fd-card text-sm">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 font-medium text-fd-foreground [&::-webkit-details-marker]:hidden">
          <Code2 className="size-4 opacity-70" aria-hidden />
          For developers: where this lives in the code
          <span className="ms-auto text-xs font-normal text-fd-muted-foreground">
            {all.length} {all.length === 1 ? "path" : "paths"}
            <span className="ms-2 inline-block transition-transform group-open:rotate-90" aria-hidden>
              ›
            </span>
          </span>
        </summary>
        <div className="space-y-4 border-t px-4 py-4">
          {keys.size > 0 && (
            <Group label="Start here" paths={[...keys]} isDir={isDir} />
          )}
          {groups.map((g) => (
            <Group key={g.id} label={g.label} paths={g.paths} isDir={isDir} />
          ))}
          <p className="text-xs text-fd-muted-foreground">
            Links go to the <code>main</code> branch on GitHub. Files under “Start here” carry a{" "}
            <code>Docs:</code> comment pointing back to this page.
          </p>
        </div>
      </details>
      {historyUrl && <HistoryLink url={historyUrl} />}
    </section>
  );
}

function Group({
  label,
  paths,
  isDir,
}: {
  label: string;
  paths: string[];
  isDir: (p: string) => boolean;
}) {
  return (
    <div>
      <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-fd-muted-foreground">
        {label}
      </h3>
      <ul className="space-y-1">
        {paths.map((p) => (
          <li key={p}>
            <Source path={isDir(p) ? `${p}/` : p} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function HistoryLink({ url }: { url: string }) {
  return (
    <p className="mt-3 text-sm">
      <Link
        href={url}
        className="inline-flex items-center gap-1.5 text-fd-muted-foreground hover:text-fd-foreground"
      >
        <History className="size-3.5" aria-hidden />
        History of this page
      </Link>
    </p>
  );
}

function clean(p: string) {
  return p.trim().replace(/^\.?\/+/, "").replace(/\/+$/, "");
}
