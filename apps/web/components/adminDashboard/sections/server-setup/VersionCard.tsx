"use client";
import { clinicalDateOr } from "@firstline/shared/i18n";
// Server Setup: the running version and newer commits on its branch
// (docs/features/admin-first-class-plan.md, phase 2; the version number:
// docs/features/versions-and-whats-new/plan.md, D12).
import { useState } from "react";
import { ArrowUpCircle, CheckCircle2, ExternalLink, GitCommitHorizontal } from "lucide-react";
import { versionLabel } from "@firstline/shared/version";
import type { VersionInfo } from "@/lib/server-config/version";

const DOCS = "https://docs.firstline.care";

export default function VersionCard({ version }: { version: VersionInfo }) {
  const [showAll, setShowAll] = useState(false);
  const commitUrl =
    version.commit && version.status !== "unknown" ? `https://github.com/${version.repo}/commit/${version.commit}` : null;
  const notable = (version.commits ?? []).filter((c) => c.kind !== "other");
  const others = (version.commits ?? []).length - notable.length;
  const shown = showAll ? (version.commits ?? []) : notable.slice(0, 8);
  // "1.2.0", "1.2.0 plus 12 commits", "No release yet" (D12 of the versions plan).
  const raw = version.version ? versionLabel(version.version) : "unknown";
  const label = raw.charAt(0).toUpperCase() + raw.slice(1);

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border p-4" aria-labelledby="version-title">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h3 id="version-title" className="font-semibold text-foreground">
            Version
          </h3>
          <p className="flex flex-wrap items-baseline gap-2 text-sm" data-testid="server-version">
            <span className="font-medium text-foreground">{label}</span>
            {label !== version.version && <span className="font-mono text-xs text-muted-foreground">{version.version}</span>}
          </p>
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <GitCommitHorizontal className="h-4 w-4" aria-hidden="true" />
            {version.shortCommit ? (
              commitUrl ? (
                <a href={commitUrl} target="_blank" rel="noopener noreferrer" className="font-mono text-sm text-foreground hover:underline">
                  {version.shortCommit}
                </a>
              ) : (
                <span className="font-mono text-foreground">{version.shortCommit}</span>
              )
            ) : (
              <span>unknown commit</span>
            )}
            {version.branch && (
              <span>
                on <span className="font-mono text-foreground">{version.branch}</span>
              </span>
            )}
          </p>
        </div>
        {version.status === "current" && (
          <span className="inline-flex items-center gap-1 rounded bg-green-100 px-2 py-0.5 text-xs text-green-800 dark:bg-green-900/40 dark:text-green-300">
            <CheckCircle2 className="h-3.5 w-3.5" /> Up to date
          </span>
        )}
        {version.status === "behind" && (
          <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
            <ArrowUpCircle className="h-3.5 w-3.5" /> {`${version.behindBy} newer commit${version.behindBy === 1 ? "" : "s"}`}
          </span>
        )}
      </div>

      {version.status === "behind" && (
        <>
          {shown.length > 0 && (
            <ul className="flex flex-col gap-1 text-sm">
              {shown.map((c) => (
                <li key={c.sha} className="flex items-start gap-2">
                  <span
                    className={`mt-0.5 rounded px-1.5 text-caption font-medium ${
                      c.kind === "new"
                        ? "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300"
                        : c.kind === "fix"
                          ? "bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-300"
                          : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {c.kind === "new" ? "New" : c.kind === "fix" ? "Fix" : "Other"}
                  </span>
                  <a href={c.url} target="_blank" rel="noopener noreferrer" className="text-sm text-foreground hover:underline">
                    {c.title}
                  </a>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {!showAll && (others > 0 || notable.length > 8) && (
              <button type="button" onClick={() => setShowAll(true)} className="underline underline-offset-4 hover:text-foreground">
                Show all {(version.commits ?? []).length} recent commits
              </button>
            )}
            {version.compareUrl && (
              <a href={version.compareUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                Every change on GitHub <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            To update, open Coolify → your project → firstline and press <span className="font-medium text-foreground">Redeploy</span>, or run
            the install command on the server again. Your data and settings stay.{" "}
            <a href={`${DOCS}/self-hosting/running-your-server/#updating`} target="_blank" rel="noopener noreferrer" className="text-sm text-primary hover:underline">
              Before you update
            </a>
          </p>
        </>
      )}

      {version.status === "error" && <p className="text-sm text-muted-foreground">Couldn&apos;t check for updates: {version.error}</p>}
      {version.status === "off" && (
        <p className="text-sm text-muted-foreground">The update check is off (FIRSTLINE_UPDATE_CHECK=off).</p>
      )}
      {version.status === "unknown" && (
        <p className="text-sm text-muted-foreground">
          Coolify sets the commit and branch on each deploy; this server doesn&apos;t have them, so there&apos;s nothing to compare.
        </p>
      )}
      {version.checkedAt && (
        <p className="text-xs text-muted-foreground">
          Checked {clinicalDateOr(new Date(version.checkedAt).toLocaleString(), new Date(version.checkedAt), "dateTime")} against {version.repo}. Only the repository, branch and commit are sent to
          GitHub.
        </p>
      )}
    </section>
  );
}
