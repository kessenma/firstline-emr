// apps/web/lib/server-config/version.ts
//
// Which version this server runs and whether its branch has newer commits
// (docs/features/admin-first-class-plan.md, D3). Coolify puts SOURCE_COMMIT and
// COOLIFY_BRANCH in the container. The server asks GitHub's compare API at
// most once a day; it sends only the repository, branch and commit. The version
// number itself comes from serverVersion.ts and is never sent.

import { serverVersion } from "./serverVersion";

export interface UpdateCommit {
  sha: string;
  title: string;
  /** "new" for feat, "fix" for fix, "other" for the rest. */
  kind: "new" | "fix" | "other";
  url: string;
}

export interface VersionInfo {
  /** This server's version number (serverVersion.ts): "1.2.0", "1.2.0+12.abc1234", "0.0.0-abc1234". */
  version: string;
  commit: string | null;
  shortCommit: string | null;
  branch: string | null;
  repo: string;
  /**
   * off: FIRSTLINE_UPDATE_CHECK=off. unknown: no commit or branch to compare.
   * current / behind: the answer. error: GitHub didn't answer.
   */
  status: "off" | "unknown" | "current" | "behind" | "error";
  behindBy?: number;
  /** Newest first, at most 20. */
  commits?: UpdateCommit[];
  compareUrl?: string;
  checkedAt?: string;
  error?: string;
}

const DEFAULT_REPO = "kessenma/firstline-emr";
const DAY = 24 * 60 * 60 * 1000;
const ERROR_TTL = 60 * 60 * 1000; // after a failure, try again in an hour

const cache = new Map<string, { at: number; ttl: number; value: VersionInfo }>();

/** Coolify writes COOLIFY_BRANCH with quotes ("main"). */
export function cleanBranch(raw: string | undefined): string | null {
  const b = raw?.trim().replace(/^["']|["']$/g, "");
  return b ? b : null;
}

export function commitKind(title: string): UpdateCommit["kind"] {
  if (/^feat(\(.+\))?!?:/.test(title)) return "new";
  if (/^fix(\(.+\))?!?:/.test(title)) return "fix";
  return "other";
}

/** "feat(web): server setup section" -> "Server setup section". */
export function readableTitle(title: string): string {
  const stripped = title.replace(/^\w+(\([^)]*\))?!?:\s*/, "");
  return stripped.charAt(0).toUpperCase() + stripped.slice(1);
}

interface GithubCompare {
  status: "identical" | "ahead" | "behind" | "diverged";
  ahead_by: number;
  html_url: string;
  commits: { sha: string; html_url: string; commit: { message: string } }[];
}

export function fromCompare(base: Omit<VersionInfo, "status">, c: GithubCompare): VersionInfo {
  if (c.ahead_by === 0) return { ...base, status: "current", behindBy: 0, checkedAt: new Date().toISOString() };
  const commits = c.commits
    .slice()
    .reverse()
    .slice(0, 20)
    .map((x) => {
      const title = x.commit.message.split("\n")[0];
      return { sha: x.sha.slice(0, 7), title: readableTitle(title), kind: commitKind(title), url: x.html_url };
    });
  return {
    ...base,
    status: "behind",
    behindBy: c.ahead_by,
    commits,
    compareUrl: c.html_url,
    checkedAt: new Date().toISOString(),
  };
}

export async function getVersionInfo(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<VersionInfo> {
  const commit = env.SOURCE_COMMIT?.trim() || null;
  const branch = cleanBranch(env.COOLIFY_BRANCH);
  const repo = env.FIRSTLINE_UPDATE_REPO?.trim() || DEFAULT_REPO;
  const base = { version: serverVersion(env), commit, shortCommit: commit ? commit.slice(0, 7) : null, branch, repo };

  if (env.FIRSTLINE_UPDATE_CHECK?.trim().toLowerCase() === "off") return { ...base, status: "off" };
  if (!commit || !branch || !/^[\w.-]+\/[\w.-]+$/.test(repo)) return { ...base, status: "unknown" };

  const key = `${repo}:${commit}:${branch}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.value;

  let value: VersionInfo;
  let ttl = DAY;
  try {
    const url = `https://api.github.com/repos/${repo}/compare/${encodeURIComponent(commit)}...${encodeURIComponent(branch)}`;
    const res = await fetchImpl(url, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "firstline-update-check" },
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });
    if (!res.ok) {
      const error =
        res.status === 404
          ? "GitHub doesn't know this commit or branch (a private fork, or a commit that was never pushed)."
          : res.status === 403 || res.status === 429
            ? "GitHub's hourly limit was reached. Try again later."
            : `GitHub answered ${res.status}.`;
      value = { ...base, status: "error", error };
      ttl = ERROR_TTL;
    } else {
      value = fromCompare(base, (await res.json()) as GithubCompare);
    }
  } catch {
    value = { ...base, status: "error", error: "Couldn't reach GitHub from the server." };
    ttl = ERROR_TTL;
  }
  cache.set(key, { at: Date.now(), ttl, value });
  return value;
}

/** Tests only. */
export function clearVersionCache() {
  cache.clear();
}
