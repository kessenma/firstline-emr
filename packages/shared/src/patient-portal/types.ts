// packages/shared/src/patient-portal/types.ts
//
// The patient portal's shared words: enums, the stored shapes and every request and answer the
// web, the portal page and the Go bot agree on (docs/features/patient-portal/contract.md).
// Changed only by the lead (single-writer file); workers ask under "Needs from lead".

import type { PatientLanguage } from "../org/types";

// ── Enums ──────────────────────────────────────────────────────────────────────────────────

/** How a mission (or the organization, for patients without one) talks with patients. */
export const PORTAL_MODES = ["telegram", "portal", "chooser"] as const;
export type PortalMode = (typeof PORTAL_MODES)[number];

/** Where staff replies to one patient go. `none`: the patient has no Telegram chat. */
export const PATIENT_CHANNELS = ["telegram", "portal", "none"] as const;
export type PatientChannel = (typeof PATIENT_CHANNELS)[number];

/** What a patient picks on a "Patient chooses" mission. */
export const CHANNEL_CHOICES = ["telegram", "portal"] as const;
export type ChannelChoice = (typeof CHANNEL_CHOICES)[number];

/** Where the patient made the choice. */
export const CHOICE_VIAS = ["bot", "portal"] as const;
export type ChoiceVia = (typeof CHOICE_VIAS)[number];

export const SESSION_END_REASONS = [
  "signed_out",
  "signed_out_everywhere",
  "idle",
  "max_age",
  "mode_changed",
  "relinked",
  "admin_ended",
] as const;
export type SessionEndReason = (typeof SESSION_END_REASONS)[number];

export const NOTICE_KINDS = ["doorbell", "invite", "mode_changed"] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];

export const NOTICE_STATUSES = ["pending", "sending", "sent", "skipped", "failed"] as const;
export type NoticeStatus = (typeof NOTICE_STATUSES)[number];

/** Whether bot notices reach the patient (`blocked`: Telegram said the bot was blocked). */
export const DOORBELL_STATES = ["ok", "blocked"] as const;
export type DoorbellState = (typeof DOORBELL_STATES)[number];

export const MESSAGE_VIAS = ["portal", "telegram", "staff_portal", "staff_telegram"] as const;
export type MessageVia = (typeof MESSAGE_VIAS)[number];

export const PAIRING_STATUSES = [
  "pending",
  "claimed",
  "approved",
  "denied",
  "done",
  "expired",
] as const;
export type PairingStatus = (typeof PAIRING_STATUSES)[number];

export const CHART_CHANGE_ACTORS = ["staff", "patient", "system"] as const;
export type ChartChangeActor = (typeof CHART_CHANGE_ACTORS)[number];

export const CHART_CHANGE_VIAS = ["web", "phone", "portal", "import"] as const;
export type ChartChangeVia = (typeof CHART_CHANGE_VIAS)[number];

export const CHART_CHANGE_ACTIONS = ["create", "update", "remove"] as const;
export type ChartChangeAction = (typeof CHART_CHANGE_ACTIONS)[number];

export const CHART_CHANGE_TARGETS = ["patient", "list_item"] as const;
export type ChartChangeTarget = (typeof CHART_CHANGE_TARGETS)[number];

/** The notice text an admin picked: one of three boilerplates, or their own text. */
export const NOTICE_TEXT_CHOICES = ["plain", "clinic", "care_team", "custom"] as const;
export type NoticeTextChoice = (typeof NOTICE_TEXT_CHOICES)[number];
/** The boilerplates (every choice but `custom`). */
export type NoticeBoilerplate = Exclude<NoticeTextChoice, "custom">;

// ── Stored shapes ──────────────────────────────────────────────────────────────────────────

/** One field of a chart change, as `chart_changes.changes` holds it. */
export interface ChartFieldChange {
  field: string;
  before: unknown;
  after: unknown;
}

/** One row of the chart change record, as the staff History reads it (Phase 8). */
export interface ChartChangeRow {
  id: string;
  occurredAt: string;
  actor: ChartChangeActor;
  actorName: string | null;
  via: ChartChangeVia;
  target: ChartChangeTarget;
  targetId: string | null;
  itemKind: string | null;
  action: ChartChangeAction;
  changes: ChartFieldChange[];
}

/** GET/PUT `/api/admin/portal/settings` (Phase 4). */
export interface PortalOrgSettings {
  /** For patients without a mission. */
  defaultMode: PortalMode;
  idleMinutes: number;
  maxHours: number;
  noticeChoice: NoticeTextChoice;
  /** The boilerplate a custom text was started from (its fallback for an empty language). */
  noticeBasedOn: NoticeBoilerplate | null;
  updatedAt: string | null;
}

/** GET/PUT `/api/admin/portal/missions/{missionId}` (Phase 4). Nulls follow the organization. */
export interface PortalMissionSettings {
  missionId: string;
  mode: PortalMode;
  idleMinutes: number | null;
  maxHours: number | null;
  noticeChoice: NoticeTextChoice | null;
  noticeBasedOn: NoticeBoilerplate | null;
  updatedAt: string | null;
}

// ── Patient portal API (/api/portal/*) ─────────────────────────────────────────────────────

/** Every refusal the portal API answers with. */
export type PortalErrorCode =
  | "not_found"
  | "signed_out"
  | "link_not_usable"
  | "bad_origin"
  | "too_many"
  | "bad_request";

export interface PortalErrorBody {
  code: PortalErrorCode;
  reason?: SessionEndReason;
}

export interface SignInLinkRequest {
  token: string;
}

export interface PairingStartAnswer {
  pairingId: string;
  code: string;
  expiresAt: string;
  botLink: string;
}

export interface PairingPollAnswer {
  status: "waiting" | "denied" | "expired" | "gone" | "signed_in";
}

export interface SignOutRequest {
  everywhere?: boolean;
}

export interface PortalSessionInfo {
  patient: { firstName: string | null; language: PatientLanguage; storedLanguage: string | null };
  /** "Just for now" language of this sign-in. */
  sessionLanguage: PatientLanguage | null;
  rtl: boolean;
  clinic: { name: string; logoUrl: string | null };
  mission: { name: string } | null;
  channel: PatientChannel;
  mode: PortalMode;
  session: { idleMinutes: number; expiresAt: string };
}

export interface PortalMessage {
  id: string;
  at: string;
  from: "me" | "care_team";
  /** Staff display name as stored; null for "me". */
  senderName: string | null;
  type: "text" | "image" | "audio" | "video" | "file";
  text: string;
  translatedText: string | null;
  /** Fetch through /api/portal/media. */
  mediaKey: string | null;
  via: MessageVia | null;
  card?: { kind: "call"; url: string } | { kind: "prescription"; id: string };
}

export interface PortalMessagesAnswer {
  messages: PortalMessage[];
  readThrough: string | null;
}

export interface PortalSendMessageRequest {
  text: string;
  /** Makes a resend idempotent. */
  clientId: string;
}

export interface PortalMessageAnswer {
  message: PortalMessage;
}

export interface PortalReadRequest {
  through: string;
}

export interface PortalPresenceRequest {
  visible: boolean;
}

export interface PortalMe {
  details: {
    firstName: string | null;
    lastName: string | null;
    dob: string | null;
    phone: string | null;
    email: string | null;
    city: string | null;
    country: string | null;
    occupation: string | null;
    language: string | null;
  };
  devices: { id: string; label: string; lastSeenAt: string; current: boolean }[];
  doorbell: DoorbellState;
  careTeam: { name: string; role: string | null }[];
}

export interface PortalLanguageRequest {
  language: PatientLanguage;
  scope: "session" | "profile";
}

export interface PortalChannelRequest {
  channel: ChannelChoice;
}

export interface PortalListItem {
  id: string;
  kind: "allergy" | "medication" | "problem";
  text: string;
  reaction: string | null;
  doseText: string | null;
  status: string;
  fromPatient: boolean;
  updatedAt: string;
}

export interface PortalHealthAnswer {
  allergies: PortalListItem[];
  medications: PortalListItem[];
  problems: PortalListItem[];
}

/** PATCH `/api/portal/me` (Phase 9). */
export type PortalMeUpdate = Partial<{
  phone: string;
  email: string;
  city: string;
  country: string;
  occupation: string;
}>;

export interface PortalHealthItemCreate {
  kind: "allergy" | "medication";
  text: string;
  reaction?: string;
  doseText?: string;
}

export interface PortalHealthItemUpdate {
  text?: string;
  reaction?: string;
  doseText?: string;
  status?: "inactive";
}

// PortalPrescription, PortalPrescriptionDetail, PortalVisit, PortalIntake: Phase 7 adds them.

// ── Bot ↔ web (/api/portal-bot/*) ──────────────────────────────────────────────────────────

export interface BotReply {
  /** Plain text, no parse mode. */
  text: string;
  /** Sign-in link (https only; Telegram refuses others). */
  urlButton?: { label: string; url: string };
  callbackButtons?: { text: string; data: string }[][];
}

export interface BotLinkRequest {
  chatId: string;
}

export interface BotLinkAnswer {
  reply: BotReply;
}

export interface BotPairingClaimRequest {
  chatId: string;
  /** Raw text as typed; the web normalizes it (normalizePairingCode). */
  code: string;
}

export interface BotPairingClaimAnswer {
  matched: boolean;
  reply?: BotReply;
}

export interface BotCallbackRequest {
  chatId: string;
  fromId: string;
  data: string;
  messageId: number;
}

export interface BotCallbackAnswer {
  answer: string;
  editText?: string;
  reply?: BotReply;
}

export interface BotTickAnswer {
  state: "off" | "on";
  sent: number;
  waiting: number;
  nextInMs: number | null;
}

// ── Staff side ─────────────────────────────────────────────────────────────────────────────

/** GET `/api/patient/{id}/channel` (Phase 4). */
export interface PatientChannelAnswer {
  channel: PatientChannel;
  mode: PortalMode;
  doorbell: DoorbellState | null;
  portalLastSeenAt: string | null;
}

/** GET `/api/patient/{id}/chart-changes` (Phase 8). */
export interface ChartChangesAnswer {
  changes: ChartChangeRow[];
}

/** GET/PUT `/api/admin/portal/notice-texts` (Phase 6). */
export interface PortalNoticeTextsBody {
  choice: NoticeTextChoice;
  basedOn: NoticeBoilerplate | null;
  texts: Partial<Record<PatientLanguage, string>>;
}

export interface PortalInviteAnswer {
  queued: number;
}
