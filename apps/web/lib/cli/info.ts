// lib/cli/info.ts
// GET /api/cli/info (OpenEMR plan, Phase 8 → CD13): the CLI contract and the server's short
// commit, so `firstline` can stop on a contract it doesn't speak and `doctor` can name the build.
// No sign-in, no counts, no names. The commit comes from SOURCE_COMMIT (Coolify puts it in the
// container), else FIRSTLINE_BUILD_COMMIT (baked into the image at build time, apps/web/Dockerfile).

import { CLI_CONTRACT, type CliInfo } from "@firstline/shared/cli";

/** A commit id as its first 7 characters; null for anything that isn't a hex commit id. */
export function shortCommit(raw: string | null | undefined): string | null {
  const v = raw?.trim().toLowerCase();
  return v && /^[0-9a-f]{7,64}$/.test(v) ? v.slice(0, 7) : null;
}

export function cliInfo(env: Record<string, string | undefined> = process.env): CliInfo {
  return {
    contract: CLI_CONTRACT,
    commit: shortCommit(env.SOURCE_COMMIT) ?? shortCommit(env.FIRSTLINE_BUILD_COMMIT),
  };
}

/** Headers of the info answer: never cached, and a Date for the CLI's clock check. */
export function cliInfoHeaders(now: Date = new Date()): Record<string, string> {
  return { "Cache-Control": "no-store", Date: now.toUTCString() };
}
