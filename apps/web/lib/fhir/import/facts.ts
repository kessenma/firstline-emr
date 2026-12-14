// lib/fhir/import/facts.ts
//
// Reads what the planner needs to know from the database for a batch of mapped resources:
// earlier links in external_identifiers (and whether their rows were edited since), possible
// duplicates by name and date of birth, items already on charts, known practitioners and code
// names. Read-only.

import { and, asc, eq, inArray, isNull, ne, notInArray, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { LOINC_SYSTEM } from "@firstline/shared/visits";
import {
  codeConcepts,
  externalIdentifiers,
  fhirJobs,
  importedPractitioners,
  notes,
  patientEncounters,
  patientListItems,
  patientMedia,
  patientObservations,
  patients,
  rxOrderItems,
} from "@/db/schema";
import type { DbOrTx } from "@/lib/clinical/listItems";
import { isUuid } from "../ids";
import { identifierSystem, linkKey } from "./ids";
import type { MappedResource } from "./mapResource";
import type { PatientFields, PlanFacts } from "./plan";
import { emptyFacts, itemKey, nameDobKey } from "./plan";
import { SIBLING_VITAL_CODES, vitalSiblingGroup, vitalSiblingKey } from "./vitalSiblings";

const CHUNK = 1000;

function chunks<T>(values: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < values.length; i += CHUNK)
    out.push(values.slice(i, i + CHUNK));
  return out;
}

function unique<T>(values: Iterable<T>): T[] {
  return [...new Set(values)];
}

/**
 * Resource types whose local rows aren't list items: the table each one's `local_id` points at.
 * Every other type (Condition, AllergyIntolerance, MedicationRequest, …) is a list item.
 */
export const VISIT_RECORD_TYPES = ["Encounter", "Observation", "DocumentReference"] as const;

/** Links of `system` for the given external ids, with the state of their local rows. */
async function loadLinks(
  handle: DbOrTx,
  system: string,
  externalIds: string[],
  into: PlanFacts["links"],
  keyOf: (resourceType: string, externalId: string) => string,
) {
  for (const ids of chunks(externalIds)) {
    const rows = await handle
      .select({
        resourceType: externalIdentifiers.resourceType,
        externalId: externalIdentifiers.externalId,
        localId: externalIdentifiers.localId,
        createdByJobId: externalIdentifiers.createdByJobId,
        localExists: sql<boolean>`(${patients.id} IS NOT NULL OR ${patientListItems.id} IS NOT NULL
          OR ${patientEncounters.id} IS NOT NULL OR ${patientObservations.id} IS NOT NULL
          OR ${notes.id} IS NOT NULL OR ${patientMedia.id} IS NOT NULL)`,
        edited: sql<boolean>`COALESCE(COALESCE(${patients.updatedAt}, ${patientListItems.updatedAt},
          ${patientEncounters.updatedAt}, ${patientObservations.updatedAt}, ${notes.updatedAt})
          > ${externalIdentifiers.lastSyncedAt}, false)`,
        sentHere: sql<boolean>`(${fhirJobs.kind} = 'send')`,
      })
      .from(externalIdentifiers)
      .leftJoin(fhirJobs, eq(fhirJobs.id, externalIdentifiers.createdByJobId))
      .leftJoin(
        patients,
        and(
          eq(externalIdentifiers.resourceType, "Patient"),
          eq(patients.id, externalIdentifiers.localId),
        ),
      )
      .leftJoin(
        patientListItems,
        and(
          notInArray(externalIdentifiers.resourceType, ["Patient", ...VISIT_RECORD_TYPES]),
          eq(patientListItems.id, externalIdentifiers.localId),
        ),
      )
      .leftJoin(
        patientEncounters,
        and(
          eq(externalIdentifiers.resourceType, "Encounter"),
          eq(patientEncounters.id, externalIdentifiers.localId),
        ),
      )
      .leftJoin(
        patientObservations,
        and(
          eq(externalIdentifiers.resourceType, "Observation"),
          eq(patientObservations.id, externalIdentifiers.localId),
        ),
      )
      .leftJoin(
        notes,
        and(
          eq(externalIdentifiers.resourceType, "DocumentReference"),
          eq(notes.id, externalIdentifiers.localId),
        ),
      )
      // A DocumentReference is a note or, for PDFs and images, a patient file (Q79). Files are
      // never edited in place, so they never read as changed here.
      .leftJoin(
        patientMedia,
        and(
          eq(externalIdentifiers.resourceType, "DocumentReference"),
          eq(patientMedia.id, externalIdentifiers.localId),
        ),
      )
      .where(
        and(
          eq(externalIdentifiers.system, system),
          inArray(externalIdentifiers.externalId, ids),
        ),
      );
    for (const r of rows) {
      into.set(keyOf(r.resourceType, r.externalId), {
        localId: r.localId,
        createdByJobId: r.createdByJobId,
        localExists: !!r.localExists,
        editedHere: !!r.edited,
        sentHere: !!r.sentHere,
      });
    }
  }
}

/**
 * Vitals a send job linked inside the given visits (by the visits' external ids) whose value
 * OpenEMR also shows under a sibling Observation id (vitalSiblings.ts, V27), keyed by
 * vitalSiblingKey. Firstline's own vitals rows only: the links are the send's.
 */
async function loadSentVitalSiblings(
  handle: DbOrTx,
  system: string,
  encounterExternalIds: string[],
  into: PlanFacts["sentVitalSiblings"],
) {
  const visitLink = alias(externalIdentifiers, "visit_link");
  for (const ids of chunks(encounterExternalIds)) {
    const rows = await handle
      .select({
        encounterExternalId: visitLink.externalId,
        code: patientObservations.code,
        codeSystem: patientObservations.codeSystem,
        effectiveAt: patientObservations.effectiveAt,
        localId: externalIdentifiers.localId,
        createdByJobId: externalIdentifiers.createdByJobId,
        edited: sql<boolean>`COALESCE(${patientObservations.updatedAt} > ${externalIdentifiers.lastSyncedAt}, false)`,
      })
      .from(visitLink)
      .innerJoin(patientObservations, eq(patientObservations.encounterId, visitLink.localId))
      .innerJoin(
        externalIdentifiers,
        and(
          eq(externalIdentifiers.resourceType, "Observation"),
          eq(externalIdentifiers.localId, patientObservations.id),
          eq(externalIdentifiers.system, system),
        ),
      )
      .innerJoin(fhirJobs, and(eq(fhirJobs.id, externalIdentifiers.createdByJobId), eq(fhirJobs.kind, "send")))
      .where(
        and(
          eq(visitLink.system, system),
          eq(visitLink.resourceType, "Encounter"),
          inArray(visitLink.externalId, ids),
          eq(patientObservations.category, "vital_signs"),
          inArray(patientObservations.code, [...SIBLING_VITAL_CODES]),
          or(isNull(patientObservations.codeSystem), eq(patientObservations.codeSystem, LOINC_SYSTEM)),
        ),
      );
    for (const r of rows) {
      const key = vitalSiblingKey(r.encounterExternalId, r.code, r.effectiveAt, r.codeSystem);
      if (!key || into.has(key)) continue;
      into.set(key, {
        localId: r.localId,
        createdByJobId: r.createdByJobId,
        localExists: true,
        editedHere: !!r.edited,
        sentHere: true,
      });
    }
  }
}

export interface LoadFactsOptions {
  sourceSystem: string;
}

/** Facts for one batch of mapped resources (or a whole file for the preview). */
export async function loadFacts(
  handle: DbOrTx,
  batch: readonly MappedResource[],
  opts: LoadFactsOptions,
): Promise<PlanFacts> {
  const facts = emptyFacts();
  const { sourceSystem } = opts;

  const externalIds = new Set<string>();
  const ownIds = new Set<string>();
  const practitionerIds = new Set<string>();
  const emails = new Set<string>();
  const dobs = new Set<string>();
  const codes = new Map<string, Set<string>>();
  const identifierKeys: Array<{ system: string; value: string }> = [];
  const incomingPatients: PatientFields[] = [];
  const siblingVisits = new Set<string>();

  for (const m of batch) {
    switch (m.kind) {
      case "patient": {
        externalIds.add(m.externalId);
        if (m.ownId && isUuid(m.ownId)) ownIds.add(m.ownId);
        for (const id of m.identifiers ?? []) {
          identifierKeys.push({
            system: identifierSystem(sourceSystem, id.system),
            value: id.value,
          });
        }
        const fields = m.fields as unknown as PatientFields;
        incomingPatients.push(fields);
        if (fields.dob) dobs.add(fields.dob);
        break;
      }
      case "list_item": {
        externalIds.add(m.externalId);
        externalIds.add(m.patientExternalId);
        if (m.ownId && isUuid(m.ownId)) ownIds.add(m.ownId);
        if (m.authorExternalId) practitionerIds.add(m.authorExternalId);
        if (m.textFromCode && m.item.codeSystem && m.item.code) {
          const set = codes.get(m.item.codeSystem) ?? new Set<string>();
          set.add(m.item.code);
          codes.set(m.item.codeSystem, set);
        }
        break;
      }
      case "file":
        externalIds.add(m.externalId);
        externalIds.add(m.patientExternalId);
        if (m.ownId && isUuid(m.ownId)) ownIds.add(m.ownId);
        if (m.encounterExternalId) externalIds.add(m.encounterExternalId);
        break;
      case "encounter":
      case "observation":
      case "note":
        externalIds.add(m.externalId);
        externalIds.add(m.patientExternalId);
        if (m.ownId && isUuid(m.ownId)) ownIds.add(m.ownId);
        if (m.authorExternalId) practitionerIds.add(m.authorExternalId);
        if (m.kind !== "encounter" && m.encounterExternalId) {
          externalIds.add(m.encounterExternalId);
          if (m.ownId && isUuid(m.encounterExternalId)) ownIds.add(m.encounterExternalId);
        }
        if (
          m.kind === "observation" &&
          m.encounterExternalId &&
          vitalSiblingGroup(m.observation.code, m.observation.codeSystem)
        )
          siblingVisits.add(m.encounterExternalId);
        break;
      case "practitioner":
        practitionerIds.add(m.externalId);
        if (m.email) emails.add(m.email.toLowerCase());
        break;
      case "not_taken":
        if (m.externalId) externalIds.add(m.externalId);
        break;
      case "skip":
        break;
    }
    if (m.kind === "list_item" && m.encounterExternalId) externalIds.add(m.encounterExternalId);
  }

  await loadLinks(
    handle,
    sourceSystem,
    unique(externalIds),
    facts.links,
    linkKey,
  );

  if (siblingVisits.size)
    await loadSentVitalSiblings(handle, sourceSystem, unique(siblingVisits), facts.sentVitalSiblings);

  // Record-number links (identifier rows), keyed by `${system}|${value}`.
  if (identifierKeys.length) {
    const systems = unique(identifierKeys.map((k) => k.system));
    for (const system of systems) {
      const values = unique(
        identifierKeys.filter((k) => k.system === system).map((k) => k.value),
      );
      await loadLinks(
        handle,
        system,
        values,
        facts.identifierLinks,
        (_type, value) => `${system}|${value}`,
      );
    }
  }

  // Rows of this very server (a Firstline export coming back).
  const own = unique(ownIds);
  for (const ids of chunks(own)) {
    const p = await handle
      .select({ id: patients.id })
      .from(patients)
      .where(inArray(patients.id, ids));
    const i = await handle
      .select({ id: patientListItems.id })
      .from(patientListItems)
      .where(inArray(patientListItems.id, ids));
    const v = await handle
      .select({ id: patientEncounters.id, patientId: patientEncounters.patientId, startAt: patientEncounters.startAt })
      .from(patientEncounters)
      .where(inArray(patientEncounters.id, ids));
    const o = await handle
      .select({ id: patientObservations.id })
      .from(patientObservations)
      .where(inArray(patientObservations.id, ids));
    const n = await handle.select({ id: notes.id }).from(notes).where(inArray(notes.id, ids));
    const f = await handle.select({ id: patientMedia.id }).from(patientMedia).where(inArray(patientMedia.id, ids));
    // Prescription lines this server exported (their ids are the item rows' ids).
    const rx = await handle
      .select({ id: rxOrderItems.id })
      .from(rxOrderItems)
      .where(inArray(rxOrderItems.id, ids));
    for (const r of [...p, ...i, ...v, ...o, ...n, ...f, ...rx]) facts.ownRowIds.add(r.id);
    for (const r of v)
      facts.encounterRows.set(r.id, { patientId: r.patientId, startAt: r.startAt.toISOString() });
  }

  // Visits earlier imports linked: their patient and date (vitals and notes go into them).
  const linkedVisits = [...facts.links.entries()]
    .filter(([key, link]) => key.startsWith("Encounter|") && link.localExists)
    .map(([, link]) => link.localId);
  for (const ids of chunks(unique(linkedVisits))) {
    const rows = await handle
      .select({ id: patientEncounters.id, patientId: patientEncounters.patientId, startAt: patientEncounters.startAt })
      .from(patientEncounters)
      .where(inArray(patientEncounters.id, ids));
    for (const r of rows)
      facts.encounterRows.set(r.id, { patientId: r.patientId, startAt: r.startAt.toISOString() });
  }

  // Possible duplicates: same date of birth (nearest UTC midnight, as exported), then names.
  const wanted = new Set(
    incomingPatients
      .map((f) => nameDobKey(f.firstName, f.lastName, f.dob))
      .filter((k): k is string => !!k),
  );
  for (const dobChunk of chunks(unique(dobs))) {
    const rows = await handle
      .select({
        id: patients.id,
        mrn: patients.mrn,
        firstName: patients.firstName,
        lastName: patients.lastName,
        dob: sql<string>`to_char(date_trunc('day', (${patients.dob} AT TIME ZONE 'UTC') + interval '12 hours'), 'YYYY-MM-DD')`,
      })
      .from(patients)
      .where(
        inArray(
          sql`to_char(date_trunc('day', (${patients.dob} AT TIME ZONE 'UTC') + interval '12 hours'), 'YYYY-MM-DD')`,
          dobChunk,
        ),
      )
      .orderBy(asc(patients.createdAt), asc(patients.id));
    for (const r of rows) {
      const key = nameDobKey(r.firstName, r.lastName, r.dob);
      if (!key || !wanted.has(key)) continue;
      const list = facts.patientsByNameDob.get(key) ?? [];
      list.push(r.id);
      facts.patientsByNameDob.set(key, list);
      facts.recordNumbers.set(r.id, r.mrn ?? null);
    }
  }

  // Items already on the charts of patients this batch may write to.
  const chartPatients = new Set<string>();
  for (const [key, link] of facts.links) {
    if (key.startsWith("Patient|") && link.localExists)
      chartPatients.add(link.localId);
  }
  for (const link of facts.identifierLinks.values())
    if (link.localExists) chartPatients.add(link.localId);
  for (const ids of facts.patientsByNameDob.values())
    for (const id of ids) chartPatients.add(id);
  for (const id of facts.ownRowIds) chartPatients.add(id);
  for (const ids of chunks(unique(chartPatients))) {
    const rows = await handle
      .select({
        patientId: patientListItems.patientId,
        kind: patientListItems.kind,
        text: patientListItems.text,
      })
      .from(patientListItems)
      .where(
        and(
          inArray(patientListItems.patientId, ids),
          ne(patientListItems.status, "entered_in_error"),
        ),
      );
    for (const r of rows) {
      const set = facts.existingItemKeys.get(r.patientId) ?? new Set<string>();
      set.add(itemKey(r.kind, r.text));
      facts.existingItemKeys.set(r.patientId, set);
    }
  }

  // Practitioners imported before (this source by id; any source by email).
  for (const ids of chunks(unique(practitionerIds))) {
    const rows = await handle
      .select({
        id: importedPractitioners.id,
        sourceId: importedPractitioners.sourceId,
        name: importedPractitioners.name,
        createdByJobId: importedPractitioners.createdByJobId,
      })
      .from(importedPractitioners)
      .where(
        and(
          eq(importedPractitioners.sourceSystem, sourceSystem),
          inArray(importedPractitioners.sourceId, ids),
        ),
      );
    for (const r of rows) {
      facts.practitioners.set(r.sourceId, {
        id: r.id,
        name: r.name,
        createdByJobId: r.createdByJobId,
      });
    }
  }
  for (const list of chunks(unique(emails))) {
    const rows = await handle
      .select({
        id: importedPractitioners.id,
        email: importedPractitioners.email,
        name: importedPractitioners.name,
        createdByJobId: importedPractitioners.createdByJobId,
      })
      .from(importedPractitioners)
      .where(inArray(sql`lower(${importedPractitioners.email})`, list))
      .orderBy(asc(importedPractitioners.createdAt));
    for (const r of rows) {
      const key = r.email!.toLowerCase();
      if (!facts.practitionersByEmail.has(key)) {
        facts.practitionersByEmail.set(key, {
          id: r.id,
          name: r.name,
          createdByJobId: r.createdByJobId,
        });
      }
    }
  }

  // Names of bare codes (ICD-10-CM is loaded on every server; other systems when present).
  for (const [system, set] of codes) {
    for (const list of chunks(unique(set))) {
      const rows = await handle
        .select({ code: codeConcepts.code, display: codeConcepts.display })
        .from(codeConcepts)
        .where(
          and(
            eq(codeConcepts.system, system),
            inArray(codeConcepts.code, list),
          ),
        );
      for (const r of rows)
        facts.codeDisplays.set(`${system}|${r.code}`, r.display);
    }
  }

  return facts;
}
