// db/schema/twoFactorRecoveryCodes.ts
import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  index,
} from "drizzle-orm/pg-core";
import { users } from "./users";

// One-time codes that stand in for the second sign-in step
// (lib/recoveryCodes.ts, @firstline/shared/2fa recovery.ts):
// - "backup": a set the person made for themselves; no expiry.
// - "admin_reset": one temporary code from an administrator; expires.
// Only bcrypt hashes are stored. Server-only: not synced to phones and not in
// backups (people make a new set after a move; temporary codes expire).
export const twoFactorRecoveryCodes = pgTable(
  "two_factor_recovery_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: varchar("kind", { length: 20 }).$type<"backup" | "admin_reset">().notNull(),
    codeHash: text("code_hash").notNull(),
    // The administrator who made a temporary code.
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => ({
    userIdIdx: index("two_factor_recovery_codes_user_id_idx").on(table.userId),
  }),
);

export type TwoFactorRecoveryCode = typeof twoFactorRecoveryCodes.$inferSelect;
