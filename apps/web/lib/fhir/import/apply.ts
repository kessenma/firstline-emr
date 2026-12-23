// lib/fhir/import/apply.ts
//
// Carries out planned writes for one batch inside one transaction (D8): practitioners, then
// patients (through the quiet insert in patients.ts), then list items through
// lib/clinical/listItems.ts with source "import" and the author's name, then visits, vitals and
// labs, and notes (visits.ts; Phase 4). Every created row gets
// an external_identifiers link with the job id, in the same transaction, so a crash leaves
// either the whole batch or none of it, and a replay finds the links and writes nothing twice
// (ids are derived from the job, see ids.ts).
//
// Each patient's writes run in a savepoint: one bad record fails alone, with a reason.

import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { db as appDb } from "@/db";
import { externalIdentifiers, importedPractitioners, patientMedia, patients } from "@/db/schema";
import {
  createListItems,
  type ClinicalTx,
  type DbOrTx,
} from "@/lib/clinical/listItems";
import { IMPORT_ACTOR } from "@/lib/patient/chartChanges";
import type { ListItemInput } from "@firstline/shared/clinical";
import type { PatientFileStore } from "./fileStore";
import {
  IMPORTED_FILE_MAX_BYTES,
  IMPORTED_FILE_SOURCE,
  patientFileKey,
  sniffFileType,
} from "./files";
import { identifierSystem } from "./ids";
import { insertImportedPatient, type ImportPlacement } from "./patients";
import { isRecordWrite, type PlannedWrite, type RecordWrite } from "./plan";
import { insertVisitRecords, type VisitRecordWrite } from "./visits";

type AppDb = typeof appDb;
type FileWrite = Extract<PlannedWrite, { op: "create_file" }>;

export interface ApplyContext {
  jobId: string;
  sourceSystem: string;
  placement: ImportPlacement;
  /** Object storage for patient files (Q79); without it file writes fail with a reason. */
  files?: PatientFileStore;
}

export interface FailedWrite {
  write: PlannedWrite;
  code: string;
  message: string;
}

export interface ApplyBatchResult {
  practitioners: number;
  patients: number;
  items: number;
  /** Visits, vitals and labs, and notes. */
  visitRecords: number;
  /** Patient files (PDFs and images). */
  files: number;
  links: number;
  failed: FailedWrite[];
}

function isTx(handle: DbOrTx): handle is ClinicalTx {
  return typeof (handle as { rollback?: unknown }).rollback === "function";
}

async function inTx<T>(
  handle: DbOrTx,
  fn: (tx: ClinicalTx) => Promise<T>,
): Promise<T> {
  if (isTx(handle)) return fn(handle);
  return (handle as AppDb).transaction(fn);
}

/** `ARRAY[...]::uuid[]` of the given ids. */
export function uuidArray(ids: readonly string[]): SQL {
  if (!ids.length) return sql`ARRAY[]::uuid[]`;
  return sql`ARRAY[${sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `,
  )}]::uuid[]`;
}

const WRITE_FAILED = "Couldn't be saved";

function failureCode(error: unknown): string {
  const code = (error as { code?: unknown })?.code;
  if (typeof code === "string" && /^[a-z_]+$/.test(code)) return code; // ClinicalListError codes
  if (typeof code === "string" && /^[0-9A-Z]{5}$/.test(code))
    return `db_${code}`; // Postgres
  return "write_failed";
}

/**
 * The local row of a link: `p` (patients), `i` (list items), `v` (visits), `o` (vitals and labs),
 * `n` (notes), `m` (patient files; their upload time stands in for an update time, as files are
 * never edited), joined on `e` (external_identifiers) by resource type. `localRowUpdatedAt` and
 * `localRowPatientId` read whichever matched.
 */
export const LOCAL_ROW_JOINS = sql`
    LEFT JOIN patients p ON e.resource_type = 'Patient' AND p.id = e.local_id
    LEFT JOIN patient_list_items i
      ON e.resource_type NOT IN ('Patient', 'Encounter', 'Observation', 'DocumentReference')
      AND i.id = e.local_id
    LEFT JOIN patient_encounters v ON e.resource_type = 'Encounter' AND v.id = e.local_id
    LEFT JOIN patient_observations o ON e.resource_type = 'Observation' AND o.id = e.local_id
    LEFT JOIN notes n ON e.resource_type = 'DocumentReference' AND n.id = e.local_id
    LEFT JOIN patient_media m ON e.resource_type = 'DocumentReference' AND m.id = e.local_id`;
export const LOCAL_ROW_UPDATED_AT = sql`COALESCE(p.updated_at, i.updated_at, v.updated_at, o.updated_at, n.updated_at, m.uploaded_at)`;
export const LOCAL_ROW_PATIENT_ID = sql`COALESCE(p.id, i.patient_id, v.patient_id, o.patient_id, n.patient_id, m.patient_id)`;

/**
 * Links (any job) on the given patients and their records whose rows are unchanged since they
 * were linked. Their `last_synced_at` is moved forward after this batch's own writes, so the
 * import's own side effects (summary columns rewritten, "no known allergies" retired) don't read
 * as edits made in Firstline.
 */
export async function unchangedLinks(
  tx: ClinicalTx,
  patientIds: string[],
): Promise<string[]> {
  if (!patientIds.length) return [];
  const result = await tx.execute(sql`
    SELECT e.id FROM external_identifiers e
    ${LOCAL_ROW_JOINS}
    WHERE ${LOCAL_ROW_PATIENT_ID} = ANY(${uuidArray(patientIds)})
      AND ${LOCAL_ROW_UPDATED_AT} = e.last_synced_at`);
  return (result.rows as Array<{ id: string }>).map((r) => r.id);
}

/** Sets `last_synced_at` of the given links to their row's current `updated_at`. */
export async function syncLinks(
  tx: ClinicalTx,
  linkIds: string[],
): Promise<void> {
  if (!linkIds.length) return;
  await tx.execute(sql`
    UPDATE external_identifiers x
    SET last_synced_at = r.updated_at, updated_at = now()
    FROM (
      SELECT e.id, ${LOCAL_ROW_UPDATED_AT} AS updated_at
      FROM external_identifiers e
      ${LOCAL_ROW_JOINS}
      WHERE e.id = ANY(${uuidArray(linkIds)})
    ) r
    WHERE x.id = r.id AND r.updated_at IS NOT NULL`);
}

/**
 * Recounts `record_count` of the given practitioners: imported list items, visits, vitals and
 * labs, and notes from the same source system that carry the practitioner's name. Doesn't touch
 * `updated_at` (undo reads it).
 */
export async function recountPractitioners(
  handle: DbOrTx,
  sourceSystem: string,
  sourceIds: string[] | "all",
): Promise<void> {
  const scope =
    sourceIds === "all"
      ? sql`TRUE`
      : sourceIds.length
        ? sql`ip.source_id IN (${sql.join(
            sourceIds.map((s) => sql`${s}`),
            sql`, `,
          )})`
        : null;
  if (!scope) return;
  await handle.execute(sql`
    UPDATE imported_practitioners ip
    SET record_count = (
      SELECT count(*)::int FROM patient_list_items i
      JOIN external_identifiers e ON e.local_id = i.id AND e.system = ip.source_system
      WHERE i.source = 'import' AND i.recorded_by_name = ip.name
    ) + (
      SELECT count(*)::int FROM patient_encounters v
      JOIN external_identifiers e ON e.local_id = v.id AND e.system = ip.source_system
        AND e.resource_type = 'Encounter'
      WHERE v.source = 'import' AND v.recorded_by_name = ip.name
    ) + (
      SELECT count(*)::int FROM patient_observations o
      JOIN external_identifiers e ON e.local_id = o.id AND e.system = ip.source_system
        AND e.resource_type = 'Observation'
      WHERE o.source = 'import' AND o.recorded_by_name = ip.name
    ) + (
      SELECT count(*)::int FROM notes n
      JOIN external_identifiers e ON e.local_id = n.id AND e.system = ip.source_system
        AND e.resource_type = 'DocumentReference'
      WHERE n.author_name = ip.name
    )
    WHERE ip.source_system = ${sourceSystem} AND ${scope}`);
}

async function insertLinks(
  tx: ClinicalTx,
  ctx: ApplyContext,
  links: Array<{
    resourceType: string;
    localId: string;
    system?: string;
    externalId: string;
  }>,
): Promise<string[]> {
  if (!links.length) return [];
  const rows = await tx
    .insert(externalIdentifiers)
    .values(
      links.map((l) => ({
        resourceType: l.resourceType,
        localId: l.localId,
        system: l.system ?? ctx.sourceSystem,
        externalId: l.externalId,
        createdByJobId: ctx.jobId,
      })),
    )
    .onConflictDoNothing()
    .returning({ id: externalIdentifiers.id });
  return rows.map((r) => r.id);
}

/** Runs one batch of writes in a transaction. Failures are returned, not thrown. */
export async function applyWrites(
  handle: DbOrTx,
  writes: readonly PlannedWrite[],
  ctx: ApplyContext,
): Promise<ApplyBatchResult> {
  const result: ApplyBatchResult = {
    practitioners: 0,
    patients: 0,
    items: 0,
    visitRecords: 0,
    files: 0,
    links: 0,
    failed: [],
  };
  if (!writes.length) return result;

  const practitionerWrites = writes.filter(
    (w): w is Extract<PlannedWrite, { op: "create_practitioner" }> =>
      w.op === "create_practitioner",
  );
  const patientWrites = writes.filter(
    (
      w,
    ): w is Extract<PlannedWrite, { op: "create_patient" | "link_patient" }> =>
      w.op === "create_patient" || w.op === "link_patient",
  );
  const itemWrites = writes.filter(
    (w): w is Extract<PlannedWrite, { op: "create_item" }> =>
      w.op === "create_item",
  );
  const visitWrites = writes.filter(
    (w): w is VisitRecordWrite =>
      isRecordWrite(w) && w.op !== "create_item" && w.op !== "create_file",
  );
  const fileWrites = writes.filter(
    (w): w is FileWrite => w.op === "create_file",
  );
  const recordWrites: RecordWrite[] = [...itemWrites, ...visitWrites, ...fileWrites];
  /** Objects this batch stored, removed again if the batch's transaction fails. */
  const stored: string[] = [];

  try {
    await inTx(handle, async (tx) => {
      const touched = [
        ...new Set([
          ...patientWrites
            .filter((w) => w.op === "link_patient")
            .map((w) => w.localId),
          ...recordWrites.map((w) => w.patientId),
        ]),
      ];
      const toSync = new Set(await unchangedLinks(tx, touched));

      // Practitioners (People from OpenEMR, D9): never users.
      if (practitionerWrites.length) {
        const rows = await tx
          .insert(importedPractitioners)
          .values(
            practitionerWrites.map((w) => ({
              id: w.rowId,
              sourceSystem: ctx.sourceSystem,
              sourceId: w.sourceId,
              name: w.name,
              role: w.role,
              email: w.email,
              phone: w.phone,
              createdByJobId: ctx.jobId,
            })),
          )
          .onConflictDoNothing()
          .returning({ id: importedPractitioners.id });
        result.practitioners += rows.length;
      }

      // Patients, each in a savepoint.
      for (const w of patientWrites) {
        try {
          await tx.transaction(async (sp) => {
            if (w.op === "create_patient") {
              if (
                await insertImportedPatient(
                  sp,
                  w.localId,
                  w.fields,
                  ctx.placement,
                )
              )
                result.patients++;
            }
            const links = [
              {
                resourceType: "Patient",
                localId: w.localId,
                externalId: w.externalId,
              },
              ...w.identifiers.map((id) => ({
                resourceType: "Patient",
                localId: w.localId,
                system: identifierSystem(ctx.sourceSystem, id.system),
                externalId: id.value,
              })),
            ];
            for (const id of await insertLinks(sp, ctx, links)) {
              toSync.add(id);
              result.links++;
            }
            // The patient's own link must exist now (inserted, or by a replayed batch). It is
            // missing when the local patient already carries another link from this source, e.g.
            // two incoming patients merged into the same existing one.
            const [own] = await sp
              .select({ localId: externalIdentifiers.localId })
              .from(externalIdentifiers)
              .where(
                and(
                  eq(externalIdentifiers.system, ctx.sourceSystem),
                  eq(externalIdentifiers.resourceType, "Patient"),
                  eq(externalIdentifiers.externalId, w.externalId),
                ),
              )
              .limit(1);
            if (own?.localId !== w.localId) {
              throw Object.assign(new Error("link conflict"), {
                code: "link_conflict",
              });
            }
          });
        } catch (error) {
          result.failed.push({
            write: w,
            code: failureCode(error),
            message: WRITE_FAILED,
          });
        }
      }

      // List items, grouped by patient (one savepoint each) and author (one call each).
      const byPatient = new Map<
        string,
        Array<Extract<PlannedWrite, { op: "create_item" }>>
      >();
      for (const w of itemWrites) {
        const list = byPatient.get(w.patientId) ?? [];
        list.push(w);
        byPatient.set(w.patientId, list);
      }
      for (const [patientId, group] of byPatient) {
        // A replayed batch: items whose link this job already wrote are done.
        const done = new Set(
          (
            await tx
              .select({ localId: externalIdentifiers.localId })
              .from(externalIdentifiers)
              .where(
                and(
                  eq(externalIdentifiers.createdByJobId, ctx.jobId),
                  inArray(
                    externalIdentifiers.localId,
                    group.map((w) => w.localId),
                  ),
                ),
              )
          ).map((r) => r.localId),
        );
        const fresh = group.filter((w) => !done.has(w.localId));
        if (!fresh.length) continue;
        try {
          await tx.transaction(async (sp) => {
            const byAuthor = new Map<string, typeof fresh>();
            for (const w of fresh) {
              const key = w.authorName ?? "\u0000";
              const list = byAuthor.get(key) ?? [];
              list.push(w);
              byAuthor.set(key, list);
            }
            for (const [key, list] of byAuthor) {
              const items: ListItemInput[] = list.map((w) => w.item);
              const created = await createListItems(sp, patientId, items, {
                source: "import",
                user: { id: null, name: key === "\u0000" ? null : key },
                actor: IMPORT_ACTOR,
              });
              result.items += created.length;
            }
            const ids = await insertLinks(
              sp,
              ctx,
              fresh.map((w) => ({
                resourceType: w.resourceType,
                localId: w.localId,
                externalId: w.externalId,
              })),
            );
            for (const id of ids) {
              toSync.add(id);
              result.links++;
            }
          });
        } catch (error) {
          const code = failureCode(error);
          for (const w of fresh)
            result.failed.push({ write: w, code, message: WRITE_FAILED });
        }
      }

      // Visits, vitals and labs, and notes, grouped by patient (one savepoint each).
      const visitsByPatient = new Map<string, VisitRecordWrite[]>();
      for (const w of visitWrites) {
        const list = visitsByPatient.get(w.patientId) ?? [];
        list.push(w);
        visitsByPatient.set(w.patientId, list);
      }
      for (const [patientId, group] of visitsByPatient) {
        const done = new Set(
          (
            await tx
              .select({ localId: externalIdentifiers.localId })
              .from(externalIdentifiers)
              .where(
                and(
                  eq(externalIdentifiers.createdByJobId, ctx.jobId),
                  inArray(
                    externalIdentifiers.localId,
                    group.map((w) => w.localId),
                  ),
                ),
              )
          ).map((r) => r.localId),
        );
        const fresh = group.filter((w) => !done.has(w.localId));
        if (!fresh.length) continue;
        try {
          await tx.transaction(async (sp) => {
            const [patient] = await sp
              .select({ email: patients.email })
              .from(patients)
              .where(eq(patients.id, patientId))
              .limit(1);
            if (!patient) {
              throw Object.assign(new Error("patient missing"), { code: "patient_missing" });
            }
            result.visitRecords += await insertVisitRecords(sp, patientId, fresh, {
              patientEmail: patient.email ?? "",
            });
            const ids = await insertLinks(
              sp,
              ctx,
              fresh.map((w) => ({
                resourceType: w.resourceType,
                localId: w.localId,
                externalId: w.externalId,
              })),
            );
            for (const id of ids) {
              toSync.add(id);
              result.links++;
            }
          });
        } catch (error) {
          const code = failureCode(error);
          for (const w of fresh)
            result.failed.push({ write: w, code, message: WRITE_FAILED });
        }
      }

      // Patient files (Q79), each in a savepoint: the bytes go to the patient's media folder under
      // a name made from the row id, then the row and its link are written.
      for (const w of fileWrites) {
        const [linked] = await tx
          .select({ localId: externalIdentifiers.localId })
          .from(externalIdentifiers)
          .where(
            and(
              eq(externalIdentifiers.createdByJobId, ctx.jobId),
              eq(externalIdentifiers.localId, w.localId),
            ),
          )
          .limit(1);
        if (linked) continue; // a replayed batch: already written
        let key: string | null = null;
        try {
          if (!ctx.files) throw Object.assign(new Error("no storage"), { code: "no_storage" });
          const files = ctx.files;
          await tx.transaction(async (sp) => {
            const [patient] = await sp
              .select({ id: patients.id })
              .from(patients)
              .where(eq(patients.id, w.patientId))
              .limit(1);
            if (!patient) {
              throw Object.assign(new Error("patient missing"), { code: "patient_missing" });
            }
            const bytes = w.file.stagedKey
              ? await files.get(w.file.stagedKey, IMPORTED_FILE_MAX_BYTES)
              : new Uint8Array(Buffer.from(w.file.data ?? "", "base64"));
            // Checked again on the bytes actually stored, whatever the plan said.
            const type = sniffFileType(bytes);
            if (!type || bytes.byteLength > IMPORTED_FILE_MAX_BYTES) {
              throw Object.assign(new Error("file unreadable"), { code: "file_unreadable" });
            }
            key = patientFileKey(files.env(), w.patientId, w.localId, type);
            await files.put(key, bytes, type);
            stored.push(key);
            const rows = await sp
              .insert(patientMedia)
              .values({
                id: w.localId,
                patientId: w.patientId,
                url: key,
                contentType: type,
                source: IMPORTED_FILE_SOURCE,
                uploadedAt: new Date(w.file.date),
              })
              .onConflictDoNothing()
              .returning({ id: patientMedia.id });
            result.files += rows.length;
            for (const id of await insertLinks(sp, ctx, [
              { resourceType: "DocumentReference", localId: w.localId, externalId: w.externalId },
            ])) {
              toSync.add(id);
              result.links++;
            }
          });
        } catch (error) {
          if (key && ctx.files) {
            await ctx.files.remove(key);
            stored.splice(stored.indexOf(key), 1);
          }
          result.failed.push({ write: w, code: failureCode(error), message: WRITE_FAILED });
        }
      }

      await syncLinks(tx, [...toSync]);

      const authors = [
        ...new Set(
          recordWrites.map((w) => w.authorSourceId).filter((s): s is string => !!s),
        ),
      ];
      await recountPractitioners(tx, ctx.sourceSystem, [
        ...new Set([...authors, ...practitionerWrites.map((w) => w.sourceId)]),
      ]);
    });
  } catch (error) {
    // Nothing of the batch was kept: its files go too (a replay stores them again).
    for (const key of stored) await ctx.files?.remove(key);
    throw error;
  }

  return result;
}
