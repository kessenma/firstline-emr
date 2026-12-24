// db/schema/twoFactorResetRequests.ts
import { pgTable, uuid, varchar, timestamp, index } from "drizzle-orm/pg-core";
import type { TwoFactorResetRequestStatus } from "@firstline/shared/2fa";
import { users } from "./users";

// A two-factor reset that waits for a second administrator, under the
// organization setting "two_admins" (lib/twoFactorResetPolicy.ts). One
// administrator asks; another approves (the reset happens then) or declines.
// `expires_at` is when a pending request lapses, and after approval when the
// temporary code must be made by. Server-only: not synced, not in backups.
export const twoFactorResetRequests = pgTable(
  "two_factor_reset_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // The person whose two-factor sign-in is reset.
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    requestedBy: uuid("requested_by").references(() => users.id, { onDelete: "set null" }),
    approvedBy: uuid("approved_by").references(() => users.id, { onDelete: "set null" }),
    declinedBy: uuid("declined_by").references(() => users.id, { onDelete: "set null" }),
    status: varchar("status", { length: 16 })
      .$type<TwoFactorResetRequestStatus>()
      .default("pending")
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => ({
    userIdIdx: index("two_factor_reset_requests_user_id_idx").on(table.userId),
    statusIdx: index("two_factor_reset_requests_status_idx").on(table.status),
  }),
);

export type TwoFactorResetRequest = typeof twoFactorResetRequests.$inferSelect;
