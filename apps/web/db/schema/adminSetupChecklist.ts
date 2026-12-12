// db/schema/adminSetupChecklist.ts
//
// The admin dashboard's setup checklist: the steps an admin ticks by hand
// (the app can't see them) and whether the checklist is hidden. Steps the app
// can detect are never stored here. Server-only: not in the sync rules.
// Plan: docs/features/admin-first-class-plan.md. Read and write it through
// lib/admin/setupChecklist.ts.

import { pgTable, varchar, uuid, timestamp } from "drizzle-orm/pg-core";
import { users } from "./users";

export const adminSetupChecklist = pgTable("admin_setup_checklist", {
  itemKey: varchar("item_key", { length: 64 }).primaryKey(),
  doneAt: timestamp("done_at", { withTimezone: true }).defaultNow().notNull(),
  doneBy: uuid("done_by").references(() => users.id, { onDelete: "set null" }),
});

export type AdminSetupChecklistRow = typeof adminSetupChecklist.$inferSelect;
