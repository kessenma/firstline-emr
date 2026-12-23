// db/schema/testAccounts.ts
//
// One row per temporary test account (lib/testAccounts; `firstline test-accounts`). The account
// itself is an ordinary `users` row; this row says it is a test account, which set it belongs to
// and when its time runs out. Only a server whose operator switched test accounts on ever
// writes it, so on every other server the table stays empty.
//
// Server-only: not in the sync rules, the phone schema or any backup list
// (lib/testAccounts/sideLists.test.ts checks it). A test account restored from a backup has no
// row here and is refused at sign-in by its e-mail (lib/testAccounts/gate.ts).

import { index, pgTable, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { users } from "./users";

export const testAccounts = pgTable(
  "test_accounts",
  {
    // The account. Removing the account removes this row.
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    // The set the account was made in (lower-case letters, digits, dashes).
    label: varchar("label", { length: 24 }).notNull(),
    // From this moment on the account can't sign in and its sessions are refused.
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    // The admin whose command-line key made the set.
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("test_accounts_label_idx").on(table.label),
    index("test_accounts_expires_at_idx").on(table.expiresAt),
  ],
);

export type TestAccountRow = typeof testAccounts.$inferSelect;
