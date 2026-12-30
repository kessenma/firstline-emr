// db/schema/testAccounts.ts
//
// One row per temporary test account (lib/testAccounts; `firstline test-accounts`). The account
// itself is an ordinary `users` row; this row says it is a test account, which set it belongs to,
// whose set that is, when its time runs out (or that it is kept) and when it was last used.
// Only a server whose operator switched test accounts on ever
// writes it, so on every other server the table stays empty.
//
// Server-only: not in the sync rules, the phone schema or any backup list
// (lib/testAccounts/sideLists.test.ts checks it). A test account restored from a backup has no
// row here and is refused at sign-in by its e-mail (lib/testAccounts/gate.ts).

import { index, pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { cliKeys } from "./dataExchange";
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
    // From this moment on the account can't sign in and its sessions are refused. Empty on a
    // kept account: it has no end of its own, and stops only with the switch or its removal.
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    // Whose set it is: the admin whose command-line key made it. Empty once that admin is gone.
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    // The key that made it, and both names as they were then, so the set still says who made
    // it after the key or the admin is removed.
    createdByKey: uuid("created_by_key").references(() => cliKeys.id, { onDelete: "set null" }),
    createdByName: text("created_by_name"),
    createdByKeyName: text("created_by_key_name"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    // The last request this account's session or token was accepted for, written at most once
    // every few minutes (lib/testAccounts/use.ts). Sign-ins are in users.last_login.
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  },
  (table) => [
    index("test_accounts_label_idx").on(table.label),
    index("test_accounts_expires_at_idx").on(table.expiresAt),
  ],
);

export type TestAccountRow = typeof testAccounts.$inferSelect;
