// lib/fhir/send/store.ts
// The database LinkStore: `external_identifiers` rows of one connection (`system` = its base
// URL). A link is "owned" when the job that created it is a send job (D10): rows made by an
// import or a pull are never updated by sending.

import { and, eq, inArray, like } from "drizzle-orm";
import { externalIdentifiers, fhirJobs } from "@/db/schema/dataExchange";
import type { JobsDb } from "../jobs/runner";
import type { ExternalLink, LinkStore } from "./types";
import { PENDING_PREFIX, pendingExternalId } from "./types";

/** Local ids per query (Postgres parameter limit is far above; keeps queries small). */
const LOAD_CHUNK = 500;

export function dbLinkStore(db: JobsDb, system: string, jobId: string): LinkStore {
  const key = (resourceType: string, localId: string) =>
    and(
      eq(externalIdentifiers.resourceType, resourceType),
      eq(externalIdentifiers.localId, localId),
      eq(externalIdentifiers.system, system),
    );

  return {
    async load(localIds) {
      const out: ExternalLink[] = [];
      const unique = [...new Set(localIds)];
      for (let i = 0; i < unique.length; i += LOAD_CHUNK) {
        const chunk = unique.slice(i, i + LOAD_CHUNK);
        const rows = await db
          .select({
            resourceType: externalIdentifiers.resourceType,
            localId: externalIdentifiers.localId,
            externalId: externalIdentifiers.externalId,
            altId: externalIdentifiers.externalAltId,
            version: externalIdentifiers.externalVersion,
            lastSyncedAt: externalIdentifiers.lastSyncedAt,
            createdAt: externalIdentifiers.createdAt,
            jobKind: fhirJobs.kind,
          })
          .from(externalIdentifiers)
          .leftJoin(fhirJobs, eq(fhirJobs.id, externalIdentifiers.createdByJobId))
          .where(and(eq(externalIdentifiers.system, system), inArray(externalIdentifiers.localId, chunk)));
        for (const r of rows) {
          out.push({
            resourceType: r.resourceType,
            localId: r.localId,
            externalId: r.externalId,
            altId: r.altId,
            version: r.version,
            lastSyncedAt: r.lastSyncedAt,
            owned: r.jobKind === "send",
            pending: r.externalId.startsWith(PENDING_PREFIX),
            createdAt: r.createdAt,
          });
        }
      }
      return out;
    },

    async markPending(resourceType, localId) {
      const now = new Date();
      await db
        .insert(externalIdentifiers)
        .values({
          resourceType,
          localId,
          system,
          externalId: pendingExternalId(localId),
          createdByJobId: jobId,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing();
    },

    async save(resourceType, localId, value) {
      const now = new Date();
      await db
        .insert(externalIdentifiers)
        .values({
          resourceType,
          localId,
          system,
          externalId: value.externalId,
          externalAltId: value.altId ?? null,
          externalVersion: value.version,
          createdByJobId: jobId,
          lastSyncedAt: value.syncedAt,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [externalIdentifiers.resourceType, externalIdentifiers.localId, externalIdentifiers.system],
          set: {
            externalId: value.externalId,
            ...(value.altId !== undefined ? { externalAltId: value.altId } : {}),
            externalVersion: value.version,
            lastSyncedAt: value.syncedAt,
            updatedAt: now,
          },
        });
    },

    async touch(resourceType, localId, value) {
      const set: Partial<typeof externalIdentifiers.$inferInsert> = { updatedAt: new Date() };
      if (value.version !== undefined) set.externalVersion = value.version;
      if (value.altId !== undefined) set.externalAltId = value.altId;
      if (value.syncedAt !== undefined) set.lastSyncedAt = value.syncedAt;
      await db.update(externalIdentifiers).set(set).where(key(resourceType, localId));
    },

    async dropPending(resourceType, localId) {
      await db
        .delete(externalIdentifiers)
        .where(and(key(resourceType, localId), like(externalIdentifiers.externalId, `${PENDING_PREFIX}%`)));
    },
  };
}
