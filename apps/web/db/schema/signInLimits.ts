// db/schema/signInLimits.ts
import { pgTable, text, varchar, integer, timestamp, index } from "drizzle-orm/pg-core";

// Limits on sign-in tries, and second-step proofs that were used once
// (lib/signInLimits.ts). One row per thing counted, keyed by `id`:
// - "account:<user id>": wrong passwords and codes of one account in a row.
// - "address:<hash>": wrong tries from one client address in the current hour
//   (only when SIGN_IN_ADDRESS_TRIES is set).
// - "reset-code:<hash>" / "invite-code:<hash>": wrong emailed codes per email
//   address (hashed, so no address is stored in plain text).
// - "used-code:<user id>:<step>" / "used-proof:<hash>": an authenticator code
//   or a second-step proof that was accepted once.
// A row whose `expires_at` has passed counts as absent and is removed later.
// Server-only: not synced to phones and not in backups.
export const signInLimits = pgTable(
  "sign_in_limits",
  {
    id: text("id").primaryKey(),
    kind: varchar("kind", { length: 20 }).notNull(),
    failures: integer("failures").notNull().default(0),
    blockedUntil: timestamp("blocked_until", { withTimezone: true }),
    windowStartedAt: timestamp("window_started_at", { withTimezone: true }),
    lastFailureAt: timestamp("last_failure_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    expiresAtIdx: index("sign_in_limits_expires_at_idx").on(table.expiresAt),
  }),
);

export type SignInLimitRow = typeof signInLimits.$inferSelect;
