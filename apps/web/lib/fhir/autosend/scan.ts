// lib/fhir/autosend/scan.ts
// The change scan (AD2): patients whose rows in the watched tables (tables.ts) have an
// `updated_at` after the scan mark, in scope, folded into their queue rows with mergeChange
// (rules.ts). One grouped query per table; the window re-reads SCAN_OVERLAP_MS before the mark
// (scanFrom), so a slow transaction or another process's clock can't slip past, and a change
// already sent or already queued is a no-op. Never reads anything but ids and times.

import { and, eq, gt, inArray, isNotNull, lte, sql } from "drizzle-orm";
import { patients } from "@/db/schema";
import { fhirOutbox } from "@/db/schema/dataExchange";
import type { JobsDb } from "../jobs/runner";
import { inScope, mergeChange, scanFrom, type OutboxRowState, type ScannedChange } from "./rules";
import { CHANGE_TABLES } from "./tables";
import type { AutoSendSettings } from "./types";

/** Patient ids per query when reading patients and queue rows. */
const CHUNK = 500;

export interface ScanResult {
  /** Patients with a change in the window (any scope). */
  found: number;
  /** Queue rows created or moved (new round of waiting, or a later due time). */
  queued: number;
  /** The new mark: the scan's own start; changes after it are found next time. */
  scannedUntil: Date;
}

/** Earliest and latest change per patient in (from, until] across the watched tables. */
export async function changedPatients(db: JobsDb, from: Date, until: Date): Promise<Map<string, ScannedChange>> {
  const found = new Map<string, ScannedChange>();
  for (const t of CHANGE_TABLES) {
    const rows = await db
      .select({
        patientId: sql<string>`${t.patientId}`,
        firstAt: sql<Date>`min(${t.updatedAt})`.mapWith(t.updatedAt),
        lastAt: sql<Date>`max(${t.updatedAt})`.mapWith(t.updatedAt),
      })
      .from(t.table)
      .where(
        and(
          gt(t.updatedAt, from),
          lte(t.updatedAt, until),
          isNotNull(t.patientId),
          ...(t.where ? [t.where()] : []),
        ),
      )
      .groupBy(t.patientId);
    for (const row of rows) {
      const r = { patientId: row.patientId, firstAt: row.firstAt as Date, lastAt: row.lastAt as Date };
      if (!r.patientId) continue;
      const prev = found.get(r.patientId);
      found.set(
        r.patientId,
        prev
          ? {
              firstAt: r.firstAt < prev.firstAt ? r.firstAt : prev.firstAt,
              lastAt: r.lastAt > prev.lastAt ? r.lastAt : prev.lastAt,
            }
          : { firstAt: r.firstAt, lastAt: r.lastAt },
      );
    }
  }
  return found;
}

/**
 * Scan once and upsert the queue. Rows are updated only if nobody changed them since they were
 * read (a manual send finishing meanwhile wins; the next scan's overlap finds anything newer).
 */
export async function scanChanges(db: JobsDb, settings: AutoSendSettings, now: Date): Promise<ScanResult> {
  const from = scanFrom(settings.scannedUntil, settings.onSince);
  if (!from || settings.mode === "off") return { found: 0, queued: 0, scannedUntil: settings.scannedUntil ?? now };
  const until = now;
  const changes = await changedPatients(db, from, until);
  const ids = [...changes.keys()];
  let queued = 0;
  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK);
    const people = await db
      .select({ id: patients.id, missionId: patients.missionId })
      .from(patients)
      .where(inArray(patients.id, chunk));
    const inside = people.filter((p) => inScope(settings, p)).map((p) => p.id);
    if (!inside.length) continue;
    const rows = await db
      .select()
      .from(fhirOutbox)
      .where(and(eq(fhirOutbox.connectionId, settings.connectionId), inArray(fhirOutbox.patientId, inside)));
    const byPatient = new Map(rows.map((r) => [r.patientId, r]));
    for (const patientId of inside) {
      const row = byPatient.get(patientId) ?? null;
      const state: OutboxRowState | null = row
        ? {
            state: row.state,
            firstChangedAt: row.firstChangedAt,
            changedAt: row.changedAt,
            dueAt: row.dueAt,
            attempts: row.attempts,
            sentThrough: row.sentThrough,
          }
        : null;
      const merged = mergeChange(state, changes.get(patientId)!, now, settings);
      if (!merged) continue;
      if (row) {
        const updated = await db
          .update(fhirOutbox)
          .set({ ...merged, lastError: null, updatedAt: now })
          .where(and(eq(fhirOutbox.id, row.id), eq(fhirOutbox.updatedAt, row.updatedAt)))
          .returning({ id: fhirOutbox.id });
        queued += updated.length;
      } else {
        const inserted = await db
          .insert(fhirOutbox)
          .values({ connectionId: settings.connectionId, patientId, ...merged, createdAt: now, updatedAt: now })
          .onConflictDoNothing()
          .returning({ id: fhirOutbox.id });
        queued += inserted.length;
      }
    }
  }
  return { found: ids.length, queued, scannedUntil: until };
}
