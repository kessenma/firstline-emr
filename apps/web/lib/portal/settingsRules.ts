// apps/web/lib/portal/settingsRules.ts
//
// The pure part of the portal settings (docs/features/patient-portal/phases/4-settings-and-
// channel.md): reading a settings save from a request body, the words the admin cards show, and
// who leaves the portal when a mode changes (D26). No database, no React: the routes, the cards
// and the tests (settings.test.ts) all use it. lib/portal/settings.ts does the reads and writes.

import {
  decideChannel,
  NOTICE_TEXT_CHOICES,
  PORTAL_MODES,
  SESSION_BOUNDS,
  type ChannelChoice,
  type NoticeBoilerplate,
  type NoticeTextChoice,
  type PortalMode,
  type SessionBound,
} from "@firstline/shared/patient-portal";

// ── Words (staff texts are English: the staff UI isn't translated) ─────────────────────────

export const MODE_OPTIONS: { value: PortalMode; title: string; text: string }[] = [
  {
    value: "telegram",
    title: "Telegram chat (today)",
    text: "Messages, photos and voice notes go through the Telegram bot, as they always have.",
  },
  {
    value: "portal",
    title: "Portal",
    text: "Messages stay on this server. Telegram only tells the patient that something is new.",
  },
  {
    value: "chooser",
    title: "Patient chooses",
    text: "Each patient picks the Telegram chat or the portal. Until they pick, Telegram.",
  },
];

/** "Telegram chat (today)", "Portal", "Patient chooses". */
export function modeTitle(mode: PortalMode): string {
  return MODE_OPTIONS.find((o) => o.value === mode)?.title ?? MODE_OPTIONS[0].title;
}

/** "5–240 minutes", "1–72 hours". */
export function boundRangeText(bound: SessionBound): string {
  const b = SESSION_BOUNDS[bound];
  return `${b.min}–${b.max} ${bound === "idleMin" ? "minutes" : "hours"}`;
}

/** What a settings save tells the admin: sign-ins ended and "Telegram again" notices queued. */
export function saveOutcomeText(outcome: { endedSessions?: number; modeChangedNotices?: number }): string {
  const parts = ["Saved."];
  const ended = outcome.endedSessions ?? 0;
  const notices = outcome.modeChangedNotices ?? 0;
  if (ended > 0) parts.push(`${ended} portal sign-in${ended === 1 ? "" : "s"} ended.`);
  if (notices > 0) {
    parts.push(`${notices} patient${notices === 1 ? " gets" : "s get"} one Telegram message saying you write in Telegram again.`);
  }
  return parts.join(" ");
}

// ── Reading a save ─────────────────────────────────────────────────────────────────────────

/** What a save changes. A field left out keeps its stored value. */
export interface OrgSettingsPatch {
  defaultMode?: PortalMode;
  idleMinutes?: number;
  maxHours?: number;
  noticeChoice?: NoticeTextChoice;
  noticeBasedOn?: NoticeBoilerplate | null;
}

/** What a mission save changes. Null session lengths and notice choice follow the organization. */
export interface MissionSettingsPatch {
  mode?: PortalMode;
  idleMinutes?: number | null;
  maxHours?: number | null;
  noticeChoice?: NoticeTextChoice | null;
  noticeBasedOn?: NoticeBoilerplate | null;
}

export type Parsed<T> = { ok: true; patch: T } | { ok: false; errors: Record<string, string> };

const isMode = (v: unknown): v is PortalMode =>
  typeof v === "string" && (PORTAL_MODES as readonly string[]).includes(v);
const isChoice = (v: unknown): v is NoticeTextChoice =>
  typeof v === "string" && (NOTICE_TEXT_CHOICES as readonly string[]).includes(v);
const isBoilerplate = (v: unknown): v is NoticeBoilerplate => isChoice(v) && v !== "custom";

/** Why a session length can't be saved, or null. Whole numbers within SESSION_BOUNDS only. */
export function sessionBoundProblem(bound: SessionBound, value: unknown): string | null {
  const b = SESSION_BOUNDS[bound];
  if (typeof value !== "number" || !Number.isInteger(value) || value < b.min || value > b.max) {
    return `A whole number from ${b.min} to ${b.max}.`;
  }
  return null;
}

function readCommon(
  body: Record<string, unknown>,
  errors: Record<string, string>,
  nullable: boolean,
): {
  idleMinutes?: number | null;
  maxHours?: number | null;
  noticeChoice?: NoticeTextChoice | null;
  noticeBasedOn?: NoticeBoilerplate | null;
} {
  const out: ReturnType<typeof readCommon> = {};
  for (const [field, bound] of [
    ["idleMinutes", "idleMin"],
    ["maxHours", "maxHours"],
  ] as const) {
    if (!(field in body)) continue;
    const value = body[field];
    if (value === null && nullable) {
      out[field] = null;
      continue;
    }
    const problem = sessionBoundProblem(bound, value);
    if (problem) errors[field] = problem;
    else out[field] = value as number;
  }
  if ("noticeChoice" in body) {
    const value = body.noticeChoice;
    if (value === null && nullable) out.noticeChoice = null;
    else if (isChoice(value)) out.noticeChoice = value;
    else errors.noticeChoice = "Not a notice choice.";
  }
  if ("noticeBasedOn" in body) {
    const value = body.noticeBasedOn;
    if (value === null) out.noticeBasedOn = null;
    else if (isBoilerplate(value)) out.noticeBasedOn = value;
    else errors.noticeBasedOn = "Not a notice text.";
  }
  return out;
}

const asObject = (body: unknown): Record<string, unknown> | null =>
  body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;

/** PUT /api/admin/portal/settings body → what to change. */
export function parseOrgSettingsInput(body: unknown): Parsed<OrgSettingsPatch> {
  const obj = asObject(body);
  if (!obj) return { ok: false, errors: { body: "Send the settings as a JSON object." } };
  const errors: Record<string, string> = {};
  const patch: OrgSettingsPatch = {};
  if ("defaultMode" in obj) {
    if (isMode(obj.defaultMode)) patch.defaultMode = obj.defaultMode;
    else errors.defaultMode = "Not a mode.";
  }
  const common = readCommon(obj, errors, false);
  if (typeof common.idleMinutes === "number") patch.idleMinutes = common.idleMinutes;
  if (typeof common.maxHours === "number") patch.maxHours = common.maxHours;
  if (common.noticeChoice) patch.noticeChoice = common.noticeChoice;
  if (common.noticeBasedOn !== undefined) patch.noticeBasedOn = common.noticeBasedOn;
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, patch };
}

/** PUT /api/admin/portal/missions/{missionId} body → what to change. */
export function parseMissionSettingsInput(body: unknown): Parsed<MissionSettingsPatch> {
  const obj = asObject(body);
  if (!obj) return { ok: false, errors: { body: "Send the settings as a JSON object." } };
  const errors: Record<string, string> = {};
  const patch: MissionSettingsPatch = {};
  if ("mode" in obj) {
    if (isMode(obj.mode)) patch.mode = obj.mode;
    else errors.mode = "Not a mode.";
  }
  Object.assign(patch, readCommon(obj, errors, true));
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, patch };
}

// ── Who leaves the portal (D26) ────────────────────────────────────────────────────────────

/** A patient the mode change may concern: their id and their own pick (Patient chooses). */
export interface ScopePatient {
  id: string;
  choice: ChannelChoice | null;
}

/**
 * Where a patient with a Telegram chat talks under a mode (the channel rule, decideChannel).
 */
export function channelUnderMode(mode: PortalMode, choice: ChannelChoice | null) {
  return decideChannel({ hasTelegramChat: true, missionMode: mode, orgDefaultMode: mode, choice });
}

/**
 * What a change of mode does to the patients it applies to, in the same request as the save:
 *
 * - `endSessions`: a portal sign-in lives only while the mode is portal or chooser (a chooser
 *   patient may sign in to choose), so moving to Telegram ends every sign-in (`mode_changed`).
 * - `skipDoorbells`: patients whose replies went to the portal and now don't; their pending
 *   doorbells are skipped (Phase 6's queue).
 *
 * Nothing changes when the mode stays the same.
 */
export function leavingPortal(
  oldMode: PortalMode,
  newMode: PortalMode,
  patients: ScopePatient[],
): { endSessions: string[]; skipDoorbells: string[] } {
  if (oldMode === newMode) return { endSessions: [], skipDoorbells: [] };
  const endSessions = newMode === "telegram" ? patients.map((p) => p.id) : [];
  const skipDoorbells = patients
    .filter((p) => channelUnderMode(oldMode, p.choice) === "portal")
    .filter((p) => channelUnderMode(newMode, p.choice) !== "portal")
    .map((p) => p.id);
  return { endSessions, skipDoorbells };
}
