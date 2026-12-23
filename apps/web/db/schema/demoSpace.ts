// apps/web/db/schema/demoSpace.ts
//
// The `demo_space` column (docs/features/demo-per-visitor.md, step B). On a demo server each
// visitor gets their own copy of the made-up patients and charts; every row of such a copy
// carries the visitor's space id. Rows of the organization itself (every row on a server that
// isn't a demo, and the demo's seeded clinic) have NULL.
//
// Database triggers fill it on insert from the patient, the Telegram thread or the user the row
// belongs to (db/migrations/demo_spaces.sql), so no code path has to remember it. The sync rules
// keep space rows out of the organization's buckets and send them in the visitor's own buckets.

import { uuid } from "drizzle-orm/pg-core";

export const demoSpace = () => uuid("demo_space");
