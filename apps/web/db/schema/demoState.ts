// db/schema/demoState.ts
//
// The demo marker. A server is a demo only when DEMO_MODE=true AND this table
// has its one row (docs/features/demo-mode-plan.md, D2). The row is written
// only by seeding an empty database, so setting the switch on a real server
// changes nothing.
//
// Server-only, on purpose:
//   - not in the PowerSync sync rules or the mobile schema
//   - not in any backup or restore list (a restore must never make a real
//     server a demo, or stop a demo being one)
//   - no foreign keys, so deleting patients or users can't touch it
// lib/demo/demoState.test.ts keeps those three true. Read it through
// lib/demo/config.ts (isDemo), never directly from routes.

import { sql } from "drizzle-orm";
import {
  pgTable,
  smallint,
  integer,
  varchar,
  timestamp,
  date,
  check,
} from "drizzle-orm/pg-core";

// Single row (id = 1).
export const demoState = pgTable(
  "demo_state",
  {
    id: smallint("id").primaryKey().default(1),
    // SEED_VERSION of the seed that filled this database (lib/demo/seed.ts).
    seedVersion: varchar("seed_version", { length: 64 }).notNull(),
    seededAt: timestamp("seeded_at", { withTimezone: true }).defaultNow().notNull(),
    lastResetAt: timestamp("last_reset_at", { withTimezone: true }),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }),
    // When a request that can change data last passed (lib/demo/activity.ts).
    // Later than lastResetAt means "visitors changed something": a reset with
    // nothing to undo is skipped (lib/demo/resetPlan.ts).
    lastWriteAt: timestamp("last_write_at", { withTimezone: true }),
    // Visitors who entered on `entriesDay` (UTC). The only count kept.
    entriesToday: integer("entries_today").default(0).notNull(),
    entriesDay: date("entries_day"),
    // The key visitor addresses are hashed with for the entry limits
    // (lib/demo/visitors.ts), and the demo day it belongs to. A new key every
    // day at 03:00 UTC, so a hash can't be linked to one from another day.
    ipKey: varchar("ip_key", { length: 64 }),
    ipKeyDay: date("ip_key_day"),
  },
  (table) => [check("demo_state_single_row", sql`${table.id} = 1`)],
);

export type DemoStateRow = typeof demoState.$inferSelect;
