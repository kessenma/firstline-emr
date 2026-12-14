// lib/fhir/pull/db.ts
// The pull step's database access (PullStore in types.ts) and the connection's last pull time.

import { and, eq, inArray, isNotNull, not, like, sql } from "drizzle-orm";
import { externalIdentifiers, fhirConnections, fhirJobs } from "@/db/schema/dataExchange";
import type { JobsDb } from "../jobs/runner";
import type { PullJobOptions, PullStore } from "./types";

/** `pending:<local id>` rows are a send in flight (P3-C), not an OpenEMR id. */
const PENDING_LIKE = "pending:%";

export function dbPullStore(db: JobsDb): PullStore {
  return {
    async connection() {
      const [row] = await db.select().from(fhirConnections).limit(1);
      return row ?? null;
    },

    async mergeOptions(jobId, patch: Partial<PullJobOptions>) {
      await db
        .update(fhirJobs)
        .set({ options: sql`coalesce(${fhirJobs.options}, '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb` })
        .where(eq(fhirJobs.id, jobId));
    },

    async knownPatientIds(system) {
      const rows = await db
        .selectDistinct({ id: externalIdentifiers.externalId })
        .from(externalIdentifiers)
        .where(
          and(
            eq(externalIdentifiers.system, system),
            eq(externalIdentifiers.resourceType, "Patient"),
            isNotNull(externalIdentifiers.externalId),
            not(like(externalIdentifiers.externalId, PENDING_LIKE)),
          ),
        );
      return rows.map((r) => r.id);
    },

    async linkedIds(system, resourceType, externalIds) {
      const out = new Set<string>();
      for (let i = 0; i < externalIds.length; i += 1000) {
        const rows = await db
          .select({ id: externalIdentifiers.externalId })
          .from(externalIdentifiers)
          .where(
            and(
              eq(externalIdentifiers.system, system),
              eq(externalIdentifiers.resourceType, resourceType),
              inArray(externalIdentifiers.externalId, externalIds.slice(i, i + 1000)),
            ),
          );
        for (const r of rows) if (r.id) out.add(r.id);
      }
      return out;
    },

    async markPulled(connectionId, transactionTime, at) {
      await markConnectionPulled(db, connectionId, transactionTime, at);
    },

    async setConnectionError(connectionId, message) {
      await db
        .update(fhirConnections)
        .set({ lastError: message, updatedAt: new Date() })
        .where(eq(fhirConnections.id, connectionId));
    },
  };
}

/**
 * Moves `last_pull_at` to the pull's server time, never backwards: a slower, older pull finishing
 * after a newer one keeps the newer time as the next `_since`.
 */
export async function markConnectionPulled(
  db: JobsDb,
  connectionId: string,
  transactionTime: string | null,
  at: Date,
): Promise<void> {
  const pulledAt = transactionTime && !Number.isNaN(Date.parse(transactionTime)) ? new Date(transactionTime) : null;
  await db
    .update(fhirConnections)
    .set({
      ...(pulledAt
        ? {
            lastPullAt: sql`CASE WHEN ${fhirConnections.lastPullAt} IS NULL OR ${fhirConnections.lastPullAt} < ${pulledAt.toISOString()}::timestamptz THEN ${pulledAt.toISOString()}::timestamptz ELSE ${fhirConnections.lastPullAt} END`,
          }
        : {}),
      lastOkAt: at,
      lastError: null,
      updatedAt: at,
    })
    .where(eq(fhirConnections.id, connectionId));
}
