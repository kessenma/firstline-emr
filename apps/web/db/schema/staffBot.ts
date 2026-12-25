// db/schema/staffBot.ts
// Staff Telegram bot: settings, account links, one-time link tokens, and the
// outbox the telegram-bots container drains. See docs/features/staff-bot-plan.md.
//
// None of these tables are in the PowerSync sync rules on purpose: clients read
// them through the API.
import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  boolean,
  integer,
  smallint,
  bigint,
  index,
  uniqueIndex,
  jsonb,
} from "drizzle-orm/pg-core";
import { users } from "./users";
import { notifications } from "./notifications";

/**
 * One row (id = 1). The admin owns the policy columns; the notifications
 * server owns the bot_* runtime columns and writes nothing else.
 */
export const staffBotSettings = pgTable("staff_bot_settings", {
  id: integer("id").primaryKey().default(1),

  // Policy (admin dashboard)
  enabled: boolean("enabled").default(false).notNull(),
  // 'bot_only' | 'push_first' | 'both'. Null until an admin turns the bot on;
  // the default then depends on whether Apple push is configured.
  mode: varchar("mode", { length: 20 }),
  // 'minimal' | 'standard' | 'full'
  detailLevel: varchar("detail_level", { length: 20 }).default("minimal").notNull(),
  // 'drop' | 'silent'
  quietHoursBehavior: varchar("quiet_hours_behavior", { length: 10 })
    .default("drop")
    .notNull(),
  callsEnabled: boolean("calls_enabled").default(false).notNull(),
  // Remove a Telegram notice once its notification is read in the app
  // (Telegram allows bots to delete for 48 hours).
  deleteOnRead: boolean("delete_on_read").default(false).notNull(),
  // Staff with a connected account may approve sign-ins in Telegram instead
  // of typing an authenticator code (organization sign-in plan, D7).
  signInApproval: boolean("sign_in_approval").default(true).notNull(),
  // Stopgap until the organization/branding section exists; read it through
  // getOrgDisplayName() only.
  orgDisplayName: varchar("org_display_name", { length: 200 }),
  updatedBy: uuid("updated_by").references(() => users.id, {
    onDelete: "set null",
  }),

  // Runtime (telegram-bots container)
  botId: bigint("bot_id", { mode: "number" }),
  botUsername: varchar("bot_username", { length: 64 }),
  // First two and last two characters of the token, e.g. "71…xQ".
  botTokenHint: varchar("bot_token_hint", { length: 16 }),
  botHeartbeatAt: timestamp("bot_heartbeat_at", { withTimezone: true }),
  botLastError: text("bot_last_error"),
  botLastErrorAt: timestamp("bot_last_error_at", { withTimezone: true }),
  // Unused since the push gateway; drop in a later release. Nothing writes or reads it any more
  // (the running release still reads it, and the deploy gate refuses a DROP).
  apnsConfigured: boolean("apns_configured").default(false).notNull(),

  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * A confirmed link between a staff account and a Telegram account. One per
 * user and one per Telegram account. Unlinking deletes the row.
 */
export const staffBotLinks = pgTable(
  "staff_bot_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    telegramUserId: bigint("telegram_user_id", { mode: "number" })
      .notNull()
      .unique(),
    // Equal to telegram_user_id for private chats; stored separately anyway.
    chatId: bigint("chat_id", { mode: "number" }).notNull(),
    telegramUsername: varchar("telegram_username", { length: 64 }),
    telegramFirstName: varchar("telegram_first_name", { length: 128 }),
    // The bot this link was made with. A different bot can't message people
    // who never started it, so a mismatch means "needs relink".
    botId: bigint("bot_id", { mode: "number" }).notNull(),
    // 'active' | 'paused' | 'blocked' | 'needs_relink'
    status: varchar("status", { length: 20 }).default("active").notNull(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }).defaultNow().notNull(),
    lastDeliveryAt: timestamp("last_delivery_at", { withTimezone: true }),
    lastError: text("last_error"),
    lastErrorAt: timestamp("last_error_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    statusIdx: index("staff_bot_links_status_idx").on(table.status),
  }),
);

/**
 * One-time link tokens. Created in the app, claimed in Telegram (which fills
 * the telegram_* columns), then confirmed in the app. Only hashes are stored.
 */
export const staffBotLinkTokens = pgTable(
  "staff_bot_link_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    // The 8-digit fallback code, hashed.
    codeHash: varchar("code_hash", { length: 64 }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    telegramUserId: bigint("telegram_user_id", { mode: "number" }),
    chatId: bigint("chat_id", { mode: "number" }),
    telegramUsername: varchar("telegram_username", { length: 64 }),
    telegramFirstName: varchar("telegram_first_name", { length: 128 }),
    botId: bigint("bot_id", { mode: "number" }),
    // Set when the user confirms or rejects in the app.
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    userIdx: index("staff_bot_link_tokens_user_idx").on(table.userId),
    codeIdx: index("staff_bot_link_tokens_code_idx").on(table.codeHash),
  }),
);

/**
 * Outbox and delivery log. The web app inserts rows; the telegram-bots container
 * claims, paces (see "Rate limits" in the plan), sends and records the result.
 */
export const notificationDeliveries = pgTable(
  "notification_deliveries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // 'staff_bot' for now.
    channel: varchar("channel", { length: 20 }).default("staff_bot").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    notificationId: uuid("notification_id").references(() => notifications.id, {
      onDelete: "set null",
    }),
    // Notification type, or 'admin_notification', 'patient_message',
    // 'call_invite', 'test', 'link_event'.
    kind: varchar("kind", { length: 40 }).notNull(),
    // '<notificationId>:<userId>:<channel>' — stops a double enqueue.
    dedupeKey: varchar("dedupe_key", { length: 200 }).unique(),
    collapseKey: varchar("collapse_key", { length: 200 }),
    // 0 call invite, 1 ordinary, 2 bulk.
    priority: smallint("priority").default(1).notNull(),
    // Nulled once the row reaches a final state.
    text: text("text"),
    // Opaque /go/<id> link; never a record id.
    buttonUrl: varchar("button_url", { length: 500 }),
    // Where /go/<id> sends the signed-in user. Stays on the server.
    targetPath: varchar("target_path", { length: 500 }),
    buttonLabel: varchar("button_label", { length: 64 }),
    // Buttons that answer back to the bot instead of opening a link, as rows:
    // [[{ "text": "47", "data": "c:<id>:47" }]]. Only confirmations use them.
    callbackButtons: jsonb("callback_buttons").$type<{ text: string; data: string }[][]>(),
    silent: boolean("silent").default(false).notNull(),
    // 'send' | 'edit' | 'delete' — edits and deletes target an earlier row.
    action: varchar("action", { length: 10 }).default("send").notNull(),
    targetDeliveryId: uuid("target_delivery_id"),
    // 'pending' | 'sending' | 'sent' | 'failed' | 'dropped'
    status: varchar("status", { length: 12 }).default("pending").notNull(),
    // 'expired' | 'unlinked' | 'blocked' | 'user_inactive' | 'disabled' | 'superseded'
    dropReason: varchar("drop_reason", { length: 20 }),
    attempts: integer("attempts").default(0).notNull(),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    // The chat it was sent to, kept so it can be edited or deleted later.
    chatId: bigint("chat_id", { mode: "number" }),
    providerMessageId: bigint("provider_message_id", { mode: "number" }),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
  },
  (table) => ({
    queueIdx: index("notification_deliveries_queue_idx").on(
      table.status,
      table.priority,
      table.nextAttemptAt,
    ),
    userIdx: index("notification_deliveries_user_idx").on(table.userId, table.createdAt),
    collapseIdx: index("notification_deliveries_collapse_idx").on(table.collapseKey),
    createdIdx: index("notification_deliveries_created_idx").on(table.createdAt),
  }),
);

/**
 * "This person has been told about new patient messages in this chat and
 * hasn't opened the thread since." One notice per thread per person until
 * they open it (plan, Phase 2B). Cleared by the reset-unread route.
 */
export const patientMessageNotices = pgTable(
  "patient_message_notices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    chatId: varchar("chat_id", { length: 255 }).notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    notifiedAt: timestamp("notified_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    chatUserIdx: uniqueIndex("patient_message_notices_chat_user_idx").on(
      table.chatId,
      table.userId,
    ),
  }),
);

export type StaffBotSettings = typeof staffBotSettings.$inferSelect;
export type StaffBotLink = typeof staffBotLinks.$inferSelect;
export type StaffBotLinkToken = typeof staffBotLinkTokens.$inferSelect;
export type NotificationDelivery = typeof notificationDeliveries.$inferSelect;
export type NewNotificationDelivery = typeof notificationDeliveries.$inferInsert;

/**
 * Something a staff member confirms in Telegram, such as a sign-in
 * (organization sign-in plan, D6 and D9). The web app creates and decides
 * every row; the bot only relays the tap. Short-lived and not clinical, so not
 * in backups or sync.
 */
export const staffConfirmations = pgTable(
  "staff_confirmations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // 'sign_in' for now.
    kind: varchar("kind", { length: 30 }).notNull(),
    // 'pending' | 'approved' | 'denied' | 'expired' | 'cancelled' | 'used'
    status: varchar("status", { length: 20 }).default("pending").notNull(),
    // The number shown on the device (10-99); Telegram offers it among others.
    matchNumber: smallint("match_number").notNull(),
    choices: jsonb("choices").$type<number[]>().notNull(),
    // { platform, device, serverHost }. No IP addresses, no location.
    context: jsonb("context").$type<Record<string, string>>().notNull(),
    // Hash of the sign-in attempt's loginToken: only that attempt can read
    // the result.
    loginTokenHash: varchar("login_token_hash", { length: 64 }),
    // The outbox row that carried the message, for editing it later.
    deliveryId: uuid("delivery_id"),
    // 'wrong_number' | 'not_me' when denied.
    reason: varchar("reason", { length: 20 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    // 'telegram' | 'expired' | 'cancelled'
    decidedVia: varchar("decided_via", { length: 20 }),
  },
  (table) => ({
    userIdx: index("staff_confirmations_user_idx").on(table.userId, table.createdAt),
  }),
);

export type StaffConfirmation = typeof staffConfirmations.$inferSelect;
