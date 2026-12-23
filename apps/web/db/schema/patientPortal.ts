// db/schema/patientPortal.ts
//
// The patient portal's tables (docs/features/patient-portal/contract.md → Tables; README →
// Data model). New tables only: nothing on a synced table changes (D6). None is in the sync
// rules; the `powersync` publication is FOR ALL TABLES, so each has a primary key.
//
// Tokens and secrets are stored as SHA-256 hex only. Pairing codes are plain (short-lived,
// guarded by the attempt limit and the browser secret).
//
// No settings row means Telegram (D19): `portal_settings` gets its one row from the migration
// (db/migrations/patient_portal.sql), and a mission without a row is a Telegram mission.
//
// The three tables keyed by a mission, a patient or a scope also carry an `id`: backups and
// restores match rows on `id` (lib/backup/restoreService.ts), and the natural key is unique.

import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  char,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import type {
  ChannelChoice,
  ChoiceVia,
  DoorbellState,
  MessageVia,
  NoticeBoilerplate,
  NoticeKind,
  NoticeStatus,
  NoticeTextChoice,
  PairingStatus,
  PortalMode,
  SessionEndReason,
} from "@firstline/shared/patient-portal";
import { users } from "./users";
import { patients } from "./patients";
import { missions } from "./missions";
import { telegramMessages } from "./telegramMessages";

const at = (name: string) => timestamp(name, { withTimezone: true });

/** The organization's portal settings: one row, id 'org'. */
export const portalSettings = pgTable(
  "portal_settings",
  {
    id: varchar("id", { length: 8 }).primaryKey().default("org"),
    // For patients without a mission.
    defaultMode: varchar("default_mode", { length: 16 })
      .$type<PortalMode>()
      .notNull()
      .default("telegram"),
    idleMinutes: integer("idle_minutes").notNull().default(30),
    maxHours: integer("max_hours").notNull().default(12),
    noticeChoice: varchar("notice_choice", { length: 16 })
      .$type<NoticeTextChoice>()
      .notNull()
      .default("plain"),
    // The boilerplate a custom text was started from (its fallback for an empty language).
    noticeBasedOn: varchar("notice_based_on", { length: 16 }).$type<NoticeBoilerplate>(),
    // "Clinicians may share notes with patients" (Phase 14). Off until an admin turns it on.
    shareNotes: boolean("share_notes").notNull().default(false),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
    updatedAt: at("updated_at").defaultNow().notNull(),
  },
  (t) => [check("portal_settings_one_row", sql`${t.id} = 'org'`)],
);

/** A mission's portal settings. Nulls follow the organization's. */
export const portalMissionSettings = pgTable(
  "portal_mission_settings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    missionId: uuid("mission_id")
      .notNull()
      .references(() => missions.id, { onDelete: "cascade" }),
    mode: varchar("mode", { length: 16 }).$type<PortalMode>().notNull().default("telegram"),
    idleMinutes: integer("idle_minutes"),
    maxHours: integer("max_hours"),
    noticeChoice: varchar("notice_choice", { length: 16 }).$type<NoticeTextChoice>(),
    noticeBasedOn: varchar("notice_based_on", { length: 16 }).$type<NoticeBoilerplate>(),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
    updatedAt: at("updated_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("portal_mission_settings_mission_idx").on(t.missionId)],
);

/**
 * An admin's own notice text per scope ('org' or a mission id) and language. No foreign key
 * (the scope is either one), so deleting a mission does not remove its rows by itself.
 */
export const portalNoticeTexts = pgTable(
  "portal_notice_texts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    scopeKey: varchar("scope_key", { length: 40 }).notNull(),
    language: varchar("language", { length: 16 }).notNull(),
    text: text("text").notNull(),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
    updatedAt: at("updated_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("portal_notice_texts_scope_language_idx").on(t.scopeKey, t.language)],
);

/** Per patient: the channel choice (Patient chooses), read marker, doorbell state. */
export const portalPatientState = pgTable(
  "portal_patient_state",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    channelChoice: varchar("channel_choice", { length: 16 }).$type<ChannelChoice>(),
    choiceAt: at("choice_at"),
    choiceVia: varchar("choice_via", { length: 8 }).$type<ChoiceVia>(),
    readThrough: at("read_through"),
    lastOpenedAt: at("last_opened_at"),
    lastDoorbellAt: at("last_doorbell_at"),
    doorbellState: varchar("doorbell_state", { length: 8 })
      .$type<DoorbellState>()
      .notNull()
      .default("ok"),
    // When the "this clinic uses the portal" reply last went to this patient's chat.
    portalReplyAt: at("portal_reply_at"),
  },
  (t) => [uniqueIndex("portal_patient_state_patient_idx").on(t.patientId)],
);

/** One sign-in. The cookie value is never stored, only its hash. */
export const portalSessions = pgTable(
  "portal_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull().unique(),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    chatId: varchar("chat_id", { length: 255 }).notNull(),
    deviceLabel: varchar("device_label", { length: 80 }).notNull(),
    // "Just for now" language of this sign-in.
    language: varchar("language", { length: 16 }),
    idleMinutes: integer("idle_minutes").notNull(),
    createdAt: at("created_at").defaultNow().notNull(),
    lastSeenAt: at("last_seen_at").defaultNow().notNull(),
    lastVisibleAt: at("last_visible_at"),
    expiresAt: at("expires_at").notNull(),
    endedAt: at("ended_at"),
    endReason: varchar("end_reason", { length: 32 }).$type<SessionEndReason>(),
  },
  (t) => [
    index("portal_sessions_live_patient_idx").on(t.patientId).where(sql`${t.endedAt} IS NULL`),
  ],
);

/** A one-time sign-in link from the bot (10 minutes, once). */
export const portalSigninLinks = pgTable(
  "portal_signin_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull().unique(),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    chatId: varchar("chat_id", { length: 255 }).notNull(),
    createdAt: at("created_at").defaultNow().notNull(),
    expiresAt: at("expires_at").notNull(),
    usedAt: at("used_at"),
    revokedAt: at("revoked_at"),
  },
  (t) => [
    index("portal_signin_links_live_patient_idx")
      .on(t.patientId)
      .where(sql`${t.usedAt} IS NULL AND ${t.revokedAt} IS NULL`),
  ],
);

/** Sign-in on another device: a 6-digit code typed to the bot, then "Yes, it's me". */
export const portalPairings = pgTable(
  "portal_pairings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    code: char("code", { length: 6 }).notNull(),
    browserSecretHash: text("browser_secret_hash").notNull(),
    deviceLabel: varchar("device_label", { length: 80 }).notNull(),
    status: varchar("status", { length: 16 }).$type<PairingStatus>().notNull().default("pending"),
    chatId: varchar("chat_id", { length: 255 }),
    patientId: uuid("patient_id").references(() => patients.id, { onDelete: "cascade" }),
    createdAt: at("created_at").defaultNow().notNull(),
    expiresAt: at("expires_at").notNull(),
  },
  (t) => [
    uniqueIndex("portal_pairings_live_code_idx")
      .on(t.code)
      .where(sql`${t.status} IN ('pending', 'claimed')`),
  ],
);

/** A wrong code typed to the bot (the attempt limit). */
export const portalCodeAttempts = pgTable(
  "portal_code_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    chatId: varchar("chat_id", { length: 255 }).notNull(),
    at: at("at").defaultNow().notNull(),
  },
  (t) => [index("portal_code_attempts_chat_idx").on(t.chatId, t.at)],
);

/** An outgoing bot notice: the doorbell, a portal invite, a mode-change notice. */
export const portalNotices = pgTable(
  "portal_notices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    chatId: varchar("chat_id", { length: 255 }).notNull(),
    kind: varchar("kind", { length: 16 }).$type<NoticeKind>().notNull(),
    status: varchar("status", { length: 16 }).$type<NoticeStatus>().notNull().default("pending"),
    dueAt: at("due_at").notNull(),
    firstEventAt: at("first_event_at").defaultNow().notNull(),
    eventCount: integer("event_count").notNull().default(1),
    attempts: integer("attempts").notNull().default(0),
    sentAt: at("sent_at"),
    telegramMessageId: bigint("telegram_message_id", { mode: "number" }),
    errorCode: varchar("error_code", { length: 32 }),
    createdAt: at("created_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("portal_notices_pending_doorbell_idx")
      .on(t.patientId)
      .where(sql`${t.kind} = 'doorbell' AND ${t.status} = 'pending'`),
    index("portal_notices_due_idx").on(t.status, t.dueAt),
  ],
);

/** Which way a message of a portal-enabled patient travelled. */
export const portalMessageMeta = pgTable("portal_message_meta", {
  messageId: uuid("message_id")
    .primaryKey()
    .references(() => telegramMessages.id, { onDelete: "cascade" }),
  via: varchar("via", { length: 16 }).$type<MessageVia>().notNull(),
  createdAt: at("created_at").defaultNow().notNull(),
});

export type PortalSettingsRow = typeof portalSettings.$inferSelect;
export type PortalMissionSettingsRow = typeof portalMissionSettings.$inferSelect;
export type PortalNoticeTextRow = typeof portalNoticeTexts.$inferSelect;
export type PortalPatientStateRow = typeof portalPatientState.$inferSelect;
export type PortalSessionRow = typeof portalSessions.$inferSelect;
export type PortalSigninLinkRow = typeof portalSigninLinks.$inferSelect;
export type PortalPairingRow = typeof portalPairings.$inferSelect;
export type PortalNoticeRow = typeof portalNotices.$inferSelect;
export type PortalMessageMetaRow = typeof portalMessageMeta.$inferSelect;
