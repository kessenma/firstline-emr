// apps/web/lib/sessions/phoneBuilds.ts
//
// Which build each phone runs (PRG10; docs/features/programs/README.md, PRG9 step 2).
//
// A phone states its platform, version and build in the X-Firstline-App header
// (@firstline/shared/version) on the requests it already sends: the sync token refresh and
// its API calls. The latest statement is kept on the phone's staff session row (one row per
// phone sign-in, so per person and phone), next to `last_active_at`, which is the phone's last
// request. Nothing else of the request is kept.
//
// A row is written only when what the phone states differs from what this process last wrote
// for it, so a phone's build is written once per update, not once per request.
//
// The minimum build per platform is a server setting (PHONE_MIN_BUILD_IOS,
// PHONE_MIN_BUILD_ANDROID; empty means no minimum). A phone that states a lower build gets
// "update required" from the sync token route. A phone that states nothing (a build from
// before the header) is never refused: it could not show the notice.

import { errorSummary } from "@/lib/errorSummary";
import {
  DEFAULT_UPDATE_URL,
  UPDATE_REQUIRED_CODE,
  UPDATE_REQUIRED_MESSAGE,
  countPhoneBuilds,
  mustUpdate,
  parseMinimumBuild,
  parsePhoneAppHeader,
  phoneBuildLabel,
  phoneBuildStatus,
  type PhoneApp,
  type PhoneBuildRow,
  type PhoneBuildsReport,
  type PhoneMinimums,
  type PhonePlatform,
  type UpdateRequiredBody,
} from "@firstline/shared/version";
import { isStaffSessionId } from "./rules";

export { PHONE_APP_HEADER } from "@firstline/shared/version";

/** The minimum build per platform, read from the server's settings on every call. */
export function phoneMinimums(): PhoneMinimums {
  return {
    ios: parseMinimumBuild(process.env.PHONE_MIN_BUILD_IOS),
    android: parseMinimumBuild(process.env.PHONE_MIN_BUILD_ANDROID),
  };
}

/** The store link for a platform: the server's own (https only), else the Firstline download page. */
export function updateUrlFor(platform: PhonePlatform): string {
  const own = (platform === "ios" ? process.env.APP_STORE_URL : process.env.PLAY_STORE_URL)?.trim();
  return own && /^https:\/\/\S+$/.test(own) ? own : DEFAULT_UPDATE_URL;
}

/**
 * The sync token route's refusal for a phone below its platform's minimum, or null when the
 * phone may sync (no header, no minimum, or a build at or above it).
 */
export function updateRequiredFor(
  app: PhoneApp | null,
  minimums: PhoneMinimums = phoneMinimums(),
): UpdateRequiredBody | null {
  if (!app || !mustUpdate(app, minimums)) return null;
  return {
    success: false,
    error: UPDATE_REQUIRED_MESSAGE,
    code: UPDATE_REQUIRED_CODE,
    platform: app.platform,
    minimumBuild: minimums[app.platform]!,
    updateUrl: updateUrlFor(app.platform),
  };
}

type Pool = { query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> };

// Loaded when first used, so importing this module connects to nothing.
async function pool(): Promise<Pool> {
  const { getPool } = await import("@/db/connection");
  return getPool() as unknown as Pool;
}

// Process-wide (a bundler may load this module more than once), like the activity note.
const globalForBuilds = globalThis as unknown as { __firstlinePhoneBuildsWritten?: Map<string, string> };
/** Session ids remembered; the map starts over beyond this. */
const IDS_KEPT = 5_000;

function written(): Map<string, string> {
  if (!globalForBuilds.__firstlinePhoneBuildsWritten) globalForBuilds.__firstlinePhoneBuildsWritten = new Map();
  return globalForBuilds.__firstlinePhoneBuildsWritten;
}

/**
 * Keep what a phone states on its session row. Takes the raw header value; a missing or
 * malformed value writes nothing. Only an open phone row is written, and only when the values
 * differ. Never throws and is not awaited by request handlers (except where the answer
 * depends on it); the promise answers whether a row changed (tests).
 */
export async function notePhoneApp(sessionId: unknown, header: string | null | undefined): Promise<boolean> {
  if (!isStaffSessionId(sessionId)) return false;
  const app = parsePhoneAppHeader(header);
  if (!app) return false;
  const key = `${app.platform}/${app.version}/${app.build}`;
  const seen = written();
  if (seen.get(sessionId) === key) return false;
  if (seen.size >= IDS_KEPT) seen.clear();
  seen.set(sessionId, key);
  try {
    const { rows } = await (await pool()).query(
      `update staff_sessions set app_platform = $2, app_version = $3, app_build = $4
        where id = $1 and kind = 'phone' and ended_at is null
          and (app_platform, app_version, app_build) is distinct from ($2::varchar, $3::varchar, $4::integer)
       returning id`,
      [sessionId, app.platform, app.version, app.build],
    );
    return rows.length > 0;
  } catch (error) {
    seen.delete(sessionId);
    console.error("[sessions] could not note a phone's build:", errorSummary(error));
    return false;
  }
}

/** Tests only: forget what this process wrote. */
export function _forgetPhoneBuildsWritten(): void {
  written().clear();
}

/** The platform a session's device label names, for phones that state none. */
function platformFromLabel(label: unknown): PhonePlatform | null {
  if (label === "Firstline on iPhone") return "ios";
  if (label === "Firstline on Android") return "android";
  return null;
}

/**
 * Every open phone sign-in of an approved account, newest first per person, with its build
 * and where it stands against the minimum. `hideOtherVisitors`, on a demo, keeps out other
 * demo visitors' phones (lib/demo/visitorTargets.ts).
 */
export async function readPhoneBuilds(
  options: { now?: Date; viewerId?: string; hideOtherVisitors?: boolean } = {},
): Promise<PhoneBuildsReport> {
  const now = options.now ?? new Date();
  const minimums = phoneMinimums();
  const values: unknown[] = [now];
  let visitorFilter = "";
  if (options.hideOtherVisitors && options.viewerId) {
    values.push(options.viewerId);
    visitorFilter = `and (u.demo_visitor_id is null or u.id = $2)`;
  }
  const { rows } = await (await pool()).query(
    `select s.user_id, s.device_label, s.app_platform, s.app_version, s.app_build, s.last_active_at,
            u.first_name, u.last_name, u.email
       from staff_sessions s
       join users u on u.id = s.user_id
      where s.kind = 'phone' and s.ended_at is null and s.expires_at > $1
        and u.authorized = true ${visitorFilter}
      order by lower(coalesce(u.last_name, '')), lower(coalesce(u.first_name, '')), u.id,
               s.last_active_at desc`,
    values,
  );
  const list: PhoneBuildRow[] = rows.map((r) => {
    const stated =
      r.app_build !== null && r.app_build !== undefined && typeof r.app_version === "string" && r.app_platform
        ? { platform: r.app_platform as PhonePlatform, version: r.app_version, build: Number(r.app_build) }
        : null;
    const name = [r.first_name, r.last_name].filter((p) => typeof p === "string" && p.trim()).join(" ");
    return {
      userId: String(r.user_id),
      name: name || "(no name)",
      email: (r.email as string | null) ?? null,
      platform: stated?.platform ?? platformFromLabel(r.device_label),
      version: stated?.version ?? null,
      build: stated?.build ?? null,
      label: phoneBuildLabel(stated),
      status: phoneBuildStatus(stated, minimums),
      lastSeenAt: new Date(r.last_active_at as string | Date).toISOString(),
    };
  });
  return { minimums, rows: list, counts: countPhoneBuilds(list) };
}
