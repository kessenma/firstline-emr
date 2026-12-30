// @firstline/shared/version — version numbers and the compatibility table
// (docs/features/versions-and-whats-new/plan.md, D1, D5, D12).
//
// A server's version is a SemVer string: "1.2.0" on a release tag, "1.2.0+12.abc1234" twelve
// commits after it (the build metadata holds the count and the commit), "0.0.0-abc1234" from a
// build before any release tag, "0.0.0-unknown" when not even the commit is known.

import compat from "./compat.json";

// Which build each phone runs, and the minimum build (PRG10).
export * from "./phoneBuild";

export interface Semver {
  major: number;
  minor: number;
  patch: number;
  /** The part after "-", or null. */
  prerelease: string | null;
  /** The part after "+", or null. */
  build: string | null;
}

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?$/;

/** Parses "1.2.3", "1.2.3-rc.1", "1.2.3+4.abc1234". Anything else is null. */
export function parseSemver(value: unknown): Semver | null {
  if (typeof value !== "string") return null;
  const m = SEMVER.exec(value.trim());
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    prerelease: m[4] ?? null,
    build: m[5] ?? null,
  };
}

/** True for a plain release number: "1.2.3", no prerelease or build part. */
export function isReleaseVersion(value: unknown): value is string {
  const v = parseSemver(value);
  return v !== null && v.prerelease === null && v.build === null;
}

/** Orders two release numbers ("1.10.0" after "1.9.0"); null when either is not one. */
export function compareReleases(a: string, b: string): number | null {
  if (!isReleaseVersion(a) || !isReleaseVersion(b)) return null;
  const x = parseSemver(a)!;
  const y = parseSemver(b)!;
  return x.major - y.major || x.minor - y.minor || x.patch - y.patch;
}

/** The version a server shows when it was built before any release tag. */
export const NO_RELEASE = "0.0.0";

/**
 * A short line for people: "1.2.0", "1.2.0 plus 12 commits", "no release yet".
 * Anything that is not a version comes back as it is.
 */
export function versionLabel(version: string): string {
  const v = parseSemver(version);
  if (!v) return version;
  const base = `${v.major}.${v.minor}.${v.patch}`;
  if (base === NO_RELEASE && v.prerelease !== null) return "no release yet";
  const plus = v.build ? /^(\d+)\.[0-9a-f]{7,40}$/.exec(v.build) : null;
  const pre = v.prerelease ? `-${v.prerelease}` : "";
  if (plus) {
    const n = Number(plus[1]);
    return `${base}${pre} plus ${n} commit${n === 1 ? "" : "s"}`;
  }
  return `${base}${pre}`;
}

/** The commit a version names in its prerelease or build part, if any ("abc1234"). */
export function versionCommit(version: string): string | null {
  const v = parseSemver(version);
  if (!v) return null;
  const fromBuild = v.build ? /^\d+\.([0-9a-f]{7,40})$/.exec(v.build) : null;
  if (fromBuild) return fromBuild[1];
  if (v.prerelease && /^[0-9a-f]{7,40}$/.test(v.prerelease)) return v.prerelease;
  return null;
}

/** One row of compat.json: which phone and server releases share a data shape. */
export interface CompatRow {
  /** The data shape number (DATA_SHAPE in @firstline/shared/user). */
  dataShape: number;
  /** The oldest phone shape a server of this shape still serves. */
  oldestPhoneShape: number;
  /** The oldest server shape a phone of this shape still uses. */
  oldestServerShape: number;
  /** The first server release with this shape; null until that release is tagged. */
  firstServerVersion: string | null;
  /** The first phone release with this shape; null until that release ships. */
  firstPhoneVersion: string | null;
  /** When the shape took effect, YYYY-MM-DD. */
  date: string;
  note: string;
}

/** Newest first. A test keeps the top row equal to the code's constants. */
export const COMPAT_ROWS: readonly CompatRow[] = compat.rows;
