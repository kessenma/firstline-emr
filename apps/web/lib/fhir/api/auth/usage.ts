// lib/fhir/api/auth/usage.ts
//
// Counts token requests in `fhir_api_usage` (RD13): one upsert per request, per client and hour,
// interaction "token", resource type "-". Counts only; no patient ids, no key material.
// The token route uses the guard's usage hook when one is wired (P7-B's), and this otherwise.

import { sql } from "drizzle-orm";
import type { db as appDb } from "@/db";
import { usageHour } from "../rules";
import type { UsageEvent } from "../guard";

export type UsageDb = Pick<typeof appDb, "execute">;

/** One request into the client's usage row of that hour; a refusal also counts under its reason. */
export async function recordUsage(db: UsageDb, event: UsageEvent): Promise<void> {
  const hour = usageHour(event.at);
  const type = event.resourceType ?? "-";
  const reason = event.refused ?? null;
  await db.execute(sql`
    INSERT INTO fhir_api_usage (client_id, hour, interaction, resource_type, requests, resources, refused)
    VALUES (
      ${event.clientId}, ${hour.toISOString()}::timestamptz, ${event.interaction}, ${type}, 1, ${event.resources},
      CASE WHEN ${reason}::text IS NULL THEN '{}'::jsonb ELSE jsonb_build_object(${reason}::text, 1) END
    )
    ON CONFLICT (client_id, hour, interaction, resource_type) DO UPDATE SET
      requests = fhir_api_usage.requests + 1,
      resources = fhir_api_usage.resources + EXCLUDED.resources,
      refused = CASE
        WHEN ${reason}::text IS NULL THEN fhir_api_usage.refused
        ELSE fhir_api_usage.refused || jsonb_build_object(
          ${reason}::text, COALESCE((fhir_api_usage.refused ->> ${reason}::text)::int, 0) + 1)
      END
  `);
}
