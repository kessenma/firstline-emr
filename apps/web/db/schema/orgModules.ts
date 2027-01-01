// db/schema/orgModules.ts
//
// Organization modules (docs/features/org-modules/README.md, D2): one row per module an admin
// has ever switched, with who did it and when. No row means the module's default (`MODULES` in
// @firstline/shared/modules), so a server where nobody has switched anything reads as today's
// app. Same shape as `org_feature_flags` (the Beta switches), but the opposite defaults, and
// unlike that table it comes back with a backup (lib/backup/tables.ts).
//
// `id` is worked out from the key, the same on every server (lib/orgModuleRowId.ts; a check
// holds it): backups and restores match rows by `id`, so a restored switch lands on the same
// module's row wherever it is restored.
//
// Server-only: in no sync rule. Clients learn which modules are on from `modules` in
// GET /api/org/profile. Read and write it through lib/modules.ts and lib/moduleSwitches.ts.

import { sql } from "drizzle-orm";
import { boolean, check, pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { users } from "./users";

export const orgModules = pgTable(
  "org_modules",
  {
    key: varchar("key", { length: 64 }).primaryKey(),
    id: uuid("id").notNull().unique(),
    enabled: boolean("enabled").notNull(),
    // Who last switched it, and when. The name is a snapshot: it stays when the account goes.
    changedById: uuid("changed_by_id").references(() => users.id, { onDelete: "set null" }),
    changedByName: text("changed_by_name"),
    changedAt: timestamp("changed_at", { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check("org_modules_id_from_key", sql`${table.id} = md5('firstline:org_module:' || ${table.key})::uuid`),
  ],
);

export type OrgModuleRow = typeof orgModules.$inferSelect;
