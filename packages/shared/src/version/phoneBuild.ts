// @firstline/shared/version — which build each phone runs, and the minimum build a server serves
// (docs/features/programs/README.md, PRG9 and PRG10).
//
// A phone states its build on the requests it already sends, in one header:
//
//   X-Firstline-App: ios/1.0.142 (143)
//
// the platform, the app version and the build number in brackets. The build number only grows
// on each platform (iOS raises it on every upload, Android's versionCode must grow), so the
// minimum is a build number per platform. Builds from before the header send nothing: they are
// "unknown", never refused (they could not show the update notice), and the admin list shows
// them as older than the first build that sends it.

/** The request header a phone states its build in. */
export const PHONE_APP_HEADER = "X-Firstline-App";

/** The first phone version that sends PHONE_APP_HEADER (iOS; Android ships the same code). */
export const FIRST_VERSION_THAT_REPORTS = "1.0.142";

export const PHONE_PLATFORMS = ["ios", "android"] as const;
export type PhonePlatform = (typeof PHONE_PLATFORMS)[number];

/** What a phone states about itself. */
export interface PhoneApp {
  platform: PhonePlatform;
  /** The app version as the phone shows it ("1.0.142"). */
  version: string;
  /** The build number, a whole number that only grows per platform. */
  build: number;
}

/** Longest version text kept (the column holds 50). */
const VERSION_MAX = 40;
/** Builds are whole numbers below a billion (Android's versionCode stays below 2.1 billion). */
const BUILD = /^[0-9]{1,9}$/;
const VERSION = /^[0-9A-Za-z][0-9A-Za-z.+-]*$/;

/** The header's value for a phone, or null when the parts can't make a valid one. */
export function phoneAppHeaderValue(
  platform: string,
  version: string | null | undefined,
  build: string | number | null | undefined,
): string | null {
  const app = phoneAppFrom(platform, version, build);
  return app ? `${app.platform}/${app.version} (${app.build})` : null;
}

/** The parts read the way the header is read, or null. */
function phoneAppFrom(
  platform: unknown,
  version: unknown,
  build: unknown,
): PhoneApp | null {
  if (typeof platform !== "string") return null;
  const p = platform.trim().toLowerCase();
  if (!(PHONE_PLATFORMS as readonly string[]).includes(p)) return null;
  const v = typeof version === "string" ? version.trim() : "";
  if (!v || v.length > VERSION_MAX || !VERSION.test(v)) return null;
  const b = typeof build === "number" ? String(build) : typeof build === "string" ? build.trim() : "";
  if (!BUILD.test(b)) return null;
  return { platform: p as PhonePlatform, version: v, build: Number(b) };
}

const HEADER = /^([A-Za-z]{1,10})\/(\S{1,64}) \(([0-9]{1,9})\)$/;

/**
 * Reads the header's value. Anything that is not exactly "<ios|android>/<version> (<build>)"
 * is null, which counts as a phone that stated nothing.
 */
export function parsePhoneAppHeader(value: string | null | undefined): PhoneApp | null {
  if (typeof value !== "string" || value.length > 100) return null;
  const m = HEADER.exec(value.trim());
  if (!m) return null;
  return phoneAppFrom(m[1], m[2], m[3]);
}

/**
 * Reads a minimum build setting. Empty, absent or anything that is not a whole number of 1 or
 * more means no minimum (null), which is how every server starts.
 */
export function parseMinimumBuild(value: string | null | undefined): number | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  if (!BUILD.test(v)) return null;
  const n = Number(v);
  return n >= 1 ? n : null;
}

/** The minimum build per platform; null for a platform with none. */
export type PhoneMinimums = Record<PhonePlatform, number | null>;

/**
 * Where a phone stands against the minimum:
 * - "unknown": it stated no build (a build from before the header): never refused,
 * - "below_minimum": its build is lower than its platform's minimum: refused until updated,
 * - "ok": anything else, including every phone while its platform has no minimum.
 */
export type PhoneBuildStatus = "ok" | "below_minimum" | "unknown";

export function phoneBuildStatus(
  app: Pick<PhoneApp, "platform" | "build"> | null,
  minimums: PhoneMinimums,
): PhoneBuildStatus {
  if (!app) return "unknown";
  const minimum = minimums[app.platform];
  return minimum !== null && app.build < minimum ? "below_minimum" : "ok";
}

/** True only for a phone that stated a build lower than its platform's minimum. */
export function mustUpdate(app: PhoneApp | null, minimums: PhoneMinimums): boolean {
  return phoneBuildStatus(app, minimums) === "below_minimum";
}

/** How a build reads in the admin list: "1.0.142 (143)", or the unknown wording. */
export function phoneBuildLabel(app: Pick<PhoneApp, "version" | "build"> | null): string {
  if (!app) return `unknown (older than ${FIRST_VERSION_THAT_REPORTS})`;
  return app.version === String(app.build) ? app.version : `${app.version} (${app.build})`;
}

/** The sync token route's answer to a phone below the minimum: HTTP 426 with this code. */
export const UPDATE_REQUIRED_STATUS = 426;
export const UPDATE_REQUIRED_CODE = "UPDATE_REQUIRED";
export const UPDATE_REQUIRED_MESSAGE = "Update Firstline to keep syncing.";

/** The body of that answer. `updateUrl` is worked out by the server for the phone's platform. */
export interface UpdateRequiredBody {
  success: false;
  error: string;
  code: typeof UPDATE_REQUIRED_CODE;
  platform: PhonePlatform;
  minimumBuild: number;
  updateUrl: string;
}

/** Reads an answer as "update required", or null for any other answer. */
export function readUpdateRequired(status: number, body: unknown): UpdateRequiredBody | null {
  if (status !== UPDATE_REQUIRED_STATUS || !body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (b.code !== UPDATE_REQUIRED_CODE) return null;
  const platform = typeof b.platform === "string" && (PHONE_PLATFORMS as readonly string[]).includes(b.platform)
    ? (b.platform as PhonePlatform)
    : null;
  const minimumBuild = typeof b.minimumBuild === "number" && Number.isSafeInteger(b.minimumBuild)
    ? b.minimumBuild
    : null;
  const updateUrl = typeof b.updateUrl === "string" && /^https:\/\/\S+$/.test(b.updateUrl)
    ? b.updateUrl
    : null;
  if (!platform || minimumBuild === null || !updateUrl) return null;
  return {
    success: false,
    error: typeof b.error === "string" && b.error ? b.error : UPDATE_REQUIRED_MESSAGE,
    code: UPDATE_REQUIRED_CODE,
    platform,
    minimumBuild,
    updateUrl,
  };
}

/** Where a phone gets Firstline when the server names no store link of its own. */
export const DEFAULT_UPDATE_URL = "https://firstline.care/download/";

/** One phone in the admin list (one open phone sign-in of an approved account). */
export interface PhoneBuildRow {
  userId: string;
  name: string;
  email: string | null;
  /** The stated platform, or the one read from the phone's sign-in ("ios" for an iPhone), or null. */
  platform: PhonePlatform | null;
  version: string | null;
  build: number | null;
  /** "1.0.142 (143)" or "unknown (older than 1.0.142)". */
  label: string;
  status: PhoneBuildStatus;
  /** ISO time of the phone's last request. */
  lastSeenAt: string;
}

/** What the admin route answers. */
export interface PhoneBuildsReport {
  minimums: PhoneMinimums;
  rows: PhoneBuildRow[];
  counts: { phones: number; belowMinimum: number; unknown: number };
}

/** The counts over a list of rows. */
export function countPhoneBuilds(rows: readonly Pick<PhoneBuildRow, "status">[]): PhoneBuildsReport["counts"] {
  return {
    phones: rows.length,
    belowMinimum: rows.filter((r) => r.status === "below_minimum").length,
    unknown: rows.filter((r) => r.status === "unknown").length,
  };
}
