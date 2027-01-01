// db/schema/demoVisitors.ts
//
// One row per demo visitor's own account (docs/features/demo-per-visitor.md). A demo server
// makes a copy of a seeded account for each visitor; this row says whose copy it is and when it
// was last used. Only a demo server ever writes it, so on an organization's server the table
// stays empty.
//
// What is stored, and what is not:
//   - key_hash: SHA-256 of the random id the visitor's browser (cookie) or phone holds. The id
//     itself is never stored. Null once the visitor left the demo: the copy can't be found again.
//   - ip_hash: HMAC-SHA256 of the address with a key that is replaced every day at 03:00 UTC
//     (demo_state.ip_key), cut to 16 bytes. Used only to count new copies per network for the
//     limits. Never the address.
//
// Server-only, like demo_state: not in the sync rules, the phone schema or any backup list
// (lib/demo/demoState.test.ts checks it). users.demo_visitor_id points here (no foreign key, so
// the demo reset can remove both in any order).

import { sql } from "drizzle-orm";
import { pgTable, uuid, varchar, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core";

export const demoVisitors = pgTable(
  "demo_visitors",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // SHA-256 (hex) of the visitor's random id. One copy per id and role.
    keyHash: varchar("key_hash", { length: 64 }),
    // The role entered as ("admin", "doctor"): which seeded account was copied.
    role: varchar("role", { length: 16 }).notNull(),
    // HMAC of the address with the day's key, hex, 16 bytes (see above).
    ipHash: varchar("ip_hash", { length: 32 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    // Entering again and signed-in requests move this forward (at most every few minutes).
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
    // Set by "Leave the demo": the copy is no longer found and goes at the next cleanup.
    leftAt: timestamp("left_at", { withTimezone: true }),
    // The visitor's answer to "Surgical missions or telehealth?" (org-modules D14): "surgical" or
    // "telehealth", null while not asked (today's demo). Written on every row of the visitor (their
    // admin and doctor copies share it) and read by their space (lib/demo/visitorSetup.ts). It
    // narrows only what this visitor sees; the server's own switches never change.
    setup: varchar("setup", { length: 16 }),
  },
  (table) => [
    uniqueIndex("demo_visitors_key_role_idx")
      .on(table.keyHash, table.role)
      .where(sql`${table.keyHash} is not null`),
    index("demo_visitors_ip_created_idx").on(table.ipHash, table.createdAt),
    index("demo_visitors_last_seen_idx").on(table.lastSeenAt),
  ],
);

export type DemoVisitorRow = typeof demoVisitors.$inferSelect;
