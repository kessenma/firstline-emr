// app/api/admin/data-exchange/connection/_lib/counts.ts
// How many records are linked with the connected OpenEMR server (the status panel's "Linked with
// OpenEMR" line). Kept apart from service.ts so a DB test can run it without the session code.

import { sql } from "drizzle-orm";
import type { ConnectionCounts } from "./rules";

/** Anything with drizzle's `execute` (the app's db, a test's own drizzle instance). */
interface Executor {
  execute(query: ReturnType<typeof sql>): Promise<{ rows?: unknown[] }>;
}

/**
 * Links of one connection by what they point at. Every MedicationRequest link counts as a
 * medicine order, whether it points at a medicine list row (pulled, or sent from the medicine
 * list) or a mission order line (no list row): the pull preview calls them "Medicine orders"
 * too (Q56). List items are the other list rows (problems, allergies, surgeries). Each link
 * counts once; links still waiting for an answer (`pending:`) don't count.
 */
export async function linkCounts(handle: Executor, system: string): Promise<ConnectionCounts> {
  const result = await handle.execute(sql`
    SELECT
      count(*) FILTER (WHERE e.resource_type = 'Patient')::int AS patients,
      count(*) FILTER (WHERE e.resource_type = 'DocumentReference' AND n.id IS NOT NULL)::int AS notes,
      count(*) FILTER (
        WHERE e.resource_type NOT IN ('Patient', 'DocumentReference', 'MedicationRequest') AND li.id IS NOT NULL
      )::int AS list_items,
      count(*) FILTER (WHERE e.resource_type = 'MedicationRequest')::int AS orders
    FROM external_identifiers e
    LEFT JOIN patient_list_items li ON li.id = e.local_id
    -- Firstline summary documents (Q17) are DocumentReference links too, keyed by a derived id.
    LEFT JOIN notes n ON n.id = e.local_id
    WHERE e.system = ${system} AND e.external_id NOT LIKE 'pending:%'
  `);
  const r = (result.rows?.[0] ?? {}) as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);
  return { patients: n(r.patients), listItems: n(r.list_items), notes: n(r.notes), orders: n(r.orders) };
}
