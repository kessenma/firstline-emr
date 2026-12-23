// packages/shared/src/patient-portal/rules.ts
//
// The patient portal's pure rules (docs/features/patient-portal/contract.md): which channel a
// patient's replies take, the timings, session bounds, pairing codes and notice texts. No I/O;
// tests in rules.test.ts. Changed only by the lead (single-writer file).

import type {
  ChannelChoice,
  NoticeBoilerplate,
  NoticeTextChoice,
  PatientChannel,
  PortalMode,
} from "./types";
import { NOTICE_TEXT_CHOICES, PORTAL_MODES } from "./types";

// ── Timings ────────────────────────────────────────────────────────────────────────────────

export const PORTAL_TIMINGS = {
  linkTtlMin: 10,
  maxLiveLinks: 3,
  pairingTtlMin: 5,
  maxBadCodes: 5,
  badCodeWindowMin: 15,
  pairingStartsPerIp: 10,
  pairingStartWindowMin: 10,
  doorbellGatherMin: 2,
  presenceWindowMin: 2,
  doorbellRecheckMin: 1,
  doorbellRemindAfterHours: 6,
  doorbellMaxPerDay: 4,
  /** The "this clinic uses the portal" reply, at most once per chat in this time. */
  portalReplyEveryMin: 10,
  pollEverySec: 10,
  pairingPollSec: 2,
  tickEveryMs: 15_000,
  tickMaxNotices: 20,
} as const;

// ── Session lengths ────────────────────────────────────────────────────────────────────────

export const SESSION_BOUNDS = {
  idleMin: { min: 5, max: 240, default: 30 },
  maxHours: { min: 1, max: 72, default: 12 },
} as const;

export type SessionBound = keyof typeof SESSION_BOUNDS;

/**
 * A session length within its bounds: whole numbers, clamped to min..max. Anything that isn't a
 * finite number (null, a string, NaN) gives the default.
 */
export function clampSessionBound(bound: SessionBound, value: unknown): number {
  const b = SESSION_BOUNDS[bound];
  if (typeof value !== "number" || !Number.isFinite(value)) return b.default;
  return Math.min(b.max, Math.max(b.min, Math.round(value)));
}

/**
 * The session lengths that apply to a patient: the mission's own (null follows the
 * organization), then the organization's, each clamped to SESSION_BOUNDS.
 */
export function resolveSessionLengths(
  org: { idleMinutes: number | null; maxHours: number | null } | null,
  mission: { idleMinutes: number | null; maxHours: number | null } | null,
): { idleMinutes: number; maxHours: number } {
  return {
    idleMinutes: clampSessionBound("idleMin", mission?.idleMinutes ?? org?.idleMinutes ?? null),
    maxHours: clampSessionBound("maxHours", mission?.maxHours ?? org?.maxHours ?? null),
  };
}

// ── The channel decision ───────────────────────────────────────────────────────────────────

/** A stored mode word, or Telegram for anything else (D19: no row, no portal). */
export function toPortalMode(value: unknown): PortalMode {
  return typeof value === "string" && (PORTAL_MODES as readonly string[]).includes(value)
    ? (value as PortalMode)
    : "telegram";
}

/**
 * Where staff replies to this patient go (README → Flows → "Which channel"):
 *
 *   no Telegram chat                  → none
 *   mode = the mission's mode, or the organization default when there is no mission
 *     telegram                        → telegram
 *     portal                          → portal
 *     chooser, patient picked portal  → portal
 *     chooser, telegram or not yet    → telegram
 *
 * `missionMode` null means the patient has no mission; a mission without a settings row is
 * passed as "telegram" by the caller.
 */
export function decideChannel(f: {
  hasTelegramChat: boolean;
  missionMode: PortalMode | null;
  orgDefaultMode: PortalMode;
  choice: ChannelChoice | null;
}): PatientChannel {
  if (!f.hasTelegramChat) return "none";
  const mode = f.missionMode ?? f.orgDefaultMode;
  switch (mode) {
    case "portal":
      return "portal";
    case "chooser":
      return f.choice === "portal" ? "portal" : "telegram";
    default:
      return "telegram";
  }
}

// ── Pairing codes ──────────────────────────────────────────────────────────────────────────

/** The deep-link start payload prefix: `/start pp_123456`. */
export const PAIRING_START_PREFIX = "pp_";
export const PAIRING_CODE_LENGTH = 6;

/** Arabic-Indic (U+0660-0669) and Extended Arabic-Indic (U+06F0-06F9, Farsi and Urdu) digits. */
function toWesternDigits(text: string): string {
  return text.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (d) => {
    const code = d.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
}

/**
 * A pairing code as typed to the bot, or null when the text is anything else.
 *
 * Accepts six digits, Western or Arabic-Indic, with spaces anywhere between them ("123 456",
 * "١٢٣٤٥٦"), and the deep-link form `/start pp_123456`. Refuses everything else (letters, other
 * punctuation, five or seven digits), so other messages fall through to today's handling.
 */
export function normalizePairingCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let text = raw.trim();
  if (text.length > 64) return null;
  const start = /^\/start\s+pp_/i.exec(text);
  if (start) text = text.slice(start[0].length);
  // Ordinary, no-break and thin spaces between the digits.
  const digits = toWesternDigits(text.replace(/[\s\u00A0\u2009\u202F]+/g, ""));
  return /^[0-9]{6}$/.test(digits) ? digits : null;
}

/** Callback data the bot buttons carry (≤ 64 bytes; contract.md → Bot ↔ web). */
export const PORTAL_CALLBACKS = {
  open: "pp:open",
  pairingYes: (pairingId: string) => `pp:y:${pairingId}`,
  pairingNo: (pairingId: string) => `pp:n:${pairingId}`,
  choosePortal: "pp:ch:portal",
  chooseTelegram: "pp:ch:telegram",
} as const;

export type PortalCallback =
  | { kind: "open" }
  | { kind: "pairing"; answer: "yes" | "no"; pairingId: string }
  | { kind: "choose"; channel: ChannelChoice };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reads callback data from a portal button; null for anything that isn't one. */
export function parsePortalCallback(data: unknown): PortalCallback | null {
  if (typeof data !== "string" || !data.startsWith("pp:")) return null;
  if (data === PORTAL_CALLBACKS.open) return { kind: "open" };
  if (data === PORTAL_CALLBACKS.choosePortal) return { kind: "choose", channel: "portal" };
  if (data === PORTAL_CALLBACKS.chooseTelegram) return { kind: "choose", channel: "telegram" };
  const pairing = /^pp:([yn]):(.+)$/.exec(data);
  if (pairing && UUID.test(pairing[2]!)) {
    return { kind: "pairing", answer: pairing[1] === "y" ? "yes" : "no", pairingId: pairing[2]! };
  }
  return null;
}

// ── Notice texts ───────────────────────────────────────────────────────────────────────────

export const NOTICE_TEXT_MAX = 300;
export const NOTICE_PLACEHOLDER = "{clinic}";

export type NoticeTextProblem =
  | "empty"
  | "too_long"
  | "unknown_placeholder"
  | "link"
  | "placeholder_only_line";

/**
 * An admin's own notice text: 1-300 characters after trimming; `{clinic}` is the only
 * placeholder; no address (`http`, `www.`, `t.me`); no line that holds only the placeholder.
 */
export function checkNoticeText(
  text: unknown,
): { ok: true; text: string } | { ok: false; problem: NoticeTextProblem } {
  if (typeof text !== "string") return { ok: false, problem: "empty" };
  const trimmed = text.trim();
  const length = [...trimmed].length;
  if (length === 0) return { ok: false, problem: "empty" };
  if (length > NOTICE_TEXT_MAX) return { ok: false, problem: "too_long" };
  if (/[{}]/.test(trimmed.split(NOTICE_PLACEHOLDER).join(""))) {
    return { ok: false, problem: "unknown_placeholder" };
  }
  if (/http|www\.|\bt\.me\b/i.test(trimmed)) return { ok: false, problem: "link" };
  if (trimmed.split(/\r?\n/).some((line) => line.trim() === NOTICE_PLACEHOLDER)) {
    return { ok: false, problem: "placeholder_only_line" };
  }
  return { ok: true, text: trimmed };
}

/** A notice text with `{clinic}` filled in (every occurrence). */
export function fillNoticeText(text: string, values: { clinic: string }): string {
  return text.split(NOTICE_PLACEHOLDER).join(values.clinic.trim());
}

/** A stored notice choice word, or `plain` for anything else. */
export function toNoticeTextChoice(value: unknown): NoticeTextChoice {
  return typeof value === "string" && (NOTICE_TEXT_CHOICES as readonly string[]).includes(value)
    ? (value as NoticeTextChoice)
    : "plain";
}

/** A stored "based on" word, or null when it isn't a boilerplate. */
export function toNoticeBoilerplate(value: unknown): NoticeBoilerplate | null {
  return value === "plain" || value === "clinic" || value === "care_team" ? value : null;
}
