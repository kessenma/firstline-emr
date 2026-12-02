import { readFileSync } from "node:fs";
import path from "node:path";
import { FileCode2, Folder } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import {
  cleanRepoPath,
  extractValues,
  findRepoRoot,
} from "@/lib/code-refs.mjs";
import { repoFileUrl } from "@/lib/shared";

/**
 * Link to a file or folder in the repository, on GitHub's main branch.
 *
 *   <Source path="apps/web/lib/dal.ts" />
 *   <Source path="apps/web/components/adminDashboard/" />   (folders end in "/")
 *   <Source path="apps/web/lib/dal.ts">the session check</Source>
 *
 * `scripts/code-refs.mjs` fails the docs build and CI when a path stops existing.
 */
/** The path with line-break opportunities after "/", "." and "-", so long names wrap cleanly in tables. */
function Breakable({ text }: { text: string }) {
  const parts = text.split(/(?<=[/.\-])/);
  return (
    <>
      {parts.map((part, i) => (
        <Fragment key={i}>
          {part}
          {i < parts.length - 1 && <wbr />}
        </Fragment>
      ))}
    </>
  );
}

export function Source({
  path: rawPath,
  children,
}: {
  path: string;
  children?: ReactNode;
}) {
  const isDir = rawPath.trim().endsWith("/");
  const repoPath = cleanRepoPath(rawPath).replace(/\/+$/, "");
  const Icon = isDir ? Folder : FileCode2;
  return (
    <a
      href={repoFileUrl(repoPath, isDir)}
      target="_blank"
      rel="noreferrer noopener"
      title={`${repoPath} on GitHub`}
      className="inline-flex items-baseline gap-1"
    >
      <Icon className="size-3.5 shrink-0 self-center opacity-70" aria-hidden />
      {children ?? (
        <span className="font-mono text-[0.85em]">
          <Breakable text={repoPath} />
        </span>
      )}
    </a>
  );
}

/**
 * The values of an exported list in the code (patient statuses, specialties, ...),
 * read when the docs are built, so the page always matches the app.
 *
 *   <RepoValues path="packages/shared/src/patient/enums.ts" name="PATIENT_STATUS_VALUES" />
 *   <RepoValues ... inline />   (comma-separated in a sentence)
 *   <RepoValues ... quiet />    (no "From <file>" line; for pages written for non-developers)
 */
export function RepoValues({
  path: rawPath,
  name,
  inline = false,
  quiet = false,
}: {
  path: string;
  name: string;
  inline?: boolean;
  quiet?: boolean;
}) {
  const repoPath = cleanRepoPath(rawPath);
  const file = path.join(findRepoRoot(), repoPath);
  const values = extractValues(readFileSync(file, "utf8"), name);
  if (!values?.length) {
    throw new Error(
      `<RepoValues>: no values found for "${name}" in ${repoPath}`,
    );
  }
  if (inline) {
    return (
      <>
        {values.map((v, i) => (
          <span key={v}>
            {i > 0 && (i === values.length - 1 ? " and " : ", ")}
            <strong>{v}</strong>
          </span>
        ))}
      </>
    );
  }
  return (
    <>
      <ul>
        {values.map((v) => (
          <li key={v}>{v}</li>
        ))}
      </ul>
      {!quiet && (
        <p className="text-sm text-fd-muted-foreground">
          From <Source path={repoPath} />
        </p>
      )}
    </>
  );
}
