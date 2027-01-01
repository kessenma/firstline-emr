// db/schema/pushGateway.ts
// iPhone push through the push gateway (docs/features/push-gateway/plan.md, D5, D7, Phase 3):
// the admin's switch, this install's key and registration, and what the admin card shows.
//
// Server-only: not in the PowerSync sync rules, not in backups (the key is encrypted with this
// install's TOTP_ENCRYPTION_KEY, and a restore must not turn push on). Read and written only
// through apps/web/lib/push/settings.ts.
import { pgTable, uuid, varchar, text, timestamp, boolean, integer } from "drizzle-orm/pg-core";
import { users } from "./users";

/** One row (id = 1). */
export const pushGatewaySettings = pgTable("push_gateway_settings", {
  id: integer("id").primaryKey().default(1),

  // The admin's switch (Q3: off until an admin turns it on). PUSH_GATEWAY_ENABLED=true in env
  // turns push on whatever this says.
  enabled: boolean("enabled").default(false).notNull(),
  // A gateway other than Firstline's (an organization that publishes its own app, Q13).
  // PUSH_GATEWAY_URL in env wins.
  gatewayUrl: text("gateway_url"),

  // This install on the gateway. The key is AES-256-GCM sealed with TOTP_ENCRYPTION_KEY
  // (lib/totp.ts, as the stored sign-in key in oidc_signing_keys); never stored in plain text.
  installId: varchar("install_id", { length: 64 }),
  keyEncrypted: text("key_encrypted"),
  keyIv: varchar("key_iv", { length: 32 }),
  keyTag: varchar("key_tag", { length: 32 }),
  registeredAt: timestamp("registered_at", { withTimezone: true }),

  // An open registration challenge: /.well-known/firstline-push/<token> answers it until it
  // expires (10 minutes at most). Kept here so every web process sees it.
  challengeToken: varchar("challenge_token", { length: 128 }),
  challengeExpiresAt: timestamp("challenge_expires_at", { withTimezone: true }),

  // For the admin card.
  lastCheckAt: timestamp("last_check_at", { withTimezone: true }),
  lastCheckOk: boolean("last_check_ok"),
  lastCheckDetail: varchar("last_check_detail", { length: 200 }),
  lastProblem: varchar("last_problem", { length: 40 }),
  lastProblemDetail: varchar("last_problem_detail", { length: 200 }),
  lastProblemAt: timestamp("last_problem_at", { withTimezone: true }),

  updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export type PushGatewaySettings = typeof pushGatewaySettings.$inferSelect;
