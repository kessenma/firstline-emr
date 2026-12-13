// lib/fhir/send/memoryStore.ts
// An in-memory LinkStore with the same rules as the database one (store.ts): one link per
// (resource type, local id), one local row per (resource type, external id). For tests and the
// smoke script's dry run; never used by the app.

import type { ExternalLink, LinkStore } from "./types";
import { PENDING_PREFIX, pendingExternalId } from "./types";

export interface MemoryLinkStore extends LinkStore {
  rows: ExternalLink[];
}

export function memoryLinkStore(
  initial: ExternalLink[] = [],
  clock: () => Date = () => new Date(),
): MemoryLinkStore {
  const rows: ExternalLink[] = initial.map((r) => ({ ...r }));
  const find = (resourceType: string, localId: string) =>
    rows.find((r) => r.resourceType === resourceType && r.localId === localId);

  return {
    rows,
    async load(localIds) {
      const set = new Set(localIds);
      return rows.filter((r) => set.has(r.localId)).map((r) => ({ ...r }));
    },
    async markPending(resourceType, localId) {
      if (find(resourceType, localId)) return;
      rows.push({
        resourceType,
        localId,
        externalId: pendingExternalId(localId),
        altId: null,
        version: null,
        lastSyncedAt: null,
        owned: true,
        pending: true,
        createdAt: clock(),
      });
    },
    async save(resourceType, localId, value) {
      const clash = rows.find(
        (r) => r.resourceType === resourceType && r.externalId === value.externalId && r.localId !== localId,
      );
      if (clash) throw Object.assign(new Error("duplicate external id"), { code: "23505" });
      const row = find(resourceType, localId);
      if (row) {
        row.externalId = value.externalId;
        if (value.altId !== undefined) row.altId = value.altId;
        row.version = value.version;
        row.lastSyncedAt = value.syncedAt;
        row.pending = value.externalId.startsWith(PENDING_PREFIX);
        return;
      }
      rows.push({
        resourceType,
        localId,
        externalId: value.externalId,
        altId: value.altId ?? null,
        version: value.version,
        lastSyncedAt: value.syncedAt,
        owned: true,
        pending: value.externalId.startsWith(PENDING_PREFIX),
        createdAt: clock(),
      });
    },
    async touch(resourceType, localId, value) {
      const row = find(resourceType, localId);
      if (!row) return;
      if (value.version !== undefined) row.version = value.version;
      if (value.altId !== undefined) row.altId = value.altId;
      if (value.syncedAt !== undefined) row.lastSyncedAt = value.syncedAt;
    },
    async dropPending(resourceType, localId) {
      const i = rows.findIndex(
        (r) => r.resourceType === resourceType && r.localId === localId && r.externalId.startsWith(PENDING_PREFIX),
      );
      if (i >= 0) rows.splice(i, 1);
    },
  };
}
