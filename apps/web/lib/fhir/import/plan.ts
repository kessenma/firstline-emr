// Docs: https://docs.firstline.care/openemr/import/
// lib/fhir/import/plan.ts
//
// The import's decisions, without any database call: mapped resources + facts read from the
// database beforehand → the writes to make and the report (preview before the admin confirms,
// result after). The same planner runs for the preview and, batch by batch, while applying, so
// the two follow one set of rules (README → Flows, "Import: matching rules"):
//
//   - An `external_identifiers` hit wins: the record is matched, never created again.
//   - A matched row edited in Firstline since its import is kept as it is ("changed here, kept").
//   - Otherwise a patient with the same name and date of birth as an existing one is a possible
//     duplicate: the admin decides (merge or new). Nothing merges by itself.
//   - Practitioners and patients come first, then visits, then everything else (vitals, labs and
//     notes name their visit); a record whose patient isn't imported is skipped.
//   - A link the same job already wrote counts as done by this job (a replayed batch after a
//     crash writes nothing twice and reports the same numbers).
//
// Report strings never contain patient content.

import type { FhirResource } from "fhir/r4";
import type { ListItemInput } from "@firstline/shared/clinical";
import { formatMrn, normalizeLine } from "@firstline/shared/clinical";
import type {
  ImportContext,
  JobReport,
  PossibleDuplicate,
  ResourceTypeReport,
} from "../jobs/types";
import { emptyTypeReport } from "../jobs/types";
import {
  FILE_SOURCE_SYSTEM,
  identifierSystem,
  importedRowId,
  linkKey,
} from "./ids";
import { mapResource, type MappedResource } from "./mapResource";
import { FILE_REPORT_TYPE, type ImportedFileType } from "./files";
import { vitalSiblingKey } from "./vitalSiblings";
import {
  fitNote,
  joinNotes,
  SKIP_REASONS,
  VISIT_NOT_IN_FILE_NOTE,
  type EncounterIntent,
  type FileIntent,
  type ListItemIntent,
  type NoteIntent,
  type ObservationIntent,
  type PatientIntent,
  type PractitionerIntent,
  type SkipReason,
  type VisitRecordIntent,
} from "./mappers/shared";

// ── Facts ────────────────────────────────────────────────────────────────────────────────────

export interface ExistingLink {
  localId: string;
  createdByJobId: string | null;
  /** The local row still exists. */
  localExists: boolean;
  /** The local row changed after the import that linked it. */
  editedHere: boolean;
  /** Firstline sent this record to the server (the link was made by a send job). */
  sentHere?: boolean;
}

export interface KnownPractitioner {
  id: string;
  name: string;
  createdByJobId: string | null;
}

/** What the planner needs to know about the database. Missing entries mean "not there". */
export interface PlanFacts {
  /** This source system's `external_identifiers`, by linkKey(resourceType, externalId). */
  links: Map<string, ExistingLink>;
  /** Patient links by kept identifier: `${identifierSystem(...)}|${value}`. */
  identifierLinks: Map<string, ExistingLink>;
  /** Local patient / list-item ids that exist (resources coming back from this server). */
  ownRowIds: Set<string>;
  /** Existing patients by nameDobKey, oldest first. */
  patientsByNameDob: Map<string, string[]>;
  /** Record numbers of the patients in `patientsByNameDob` (for the possible-duplicate label). */
  recordNumbers: Map<string, number | null>;
  /** Items already on existing patients: patient id → `${kind}|${normalized text}`. */
  existingItemKeys: Map<string, Set<string>>;
  /** `imported_practitioners` of this source system by source id. */
  practitioners: Map<string, KnownPractitioner>;
  /** `imported_practitioners` by lower-cased email (any source system). */
  practitionersByEmail: Map<string, KnownPractitioner>;
  /** Code names by `${system}|${code}`, for records that arrive with a bare code. */
  codeDisplays: Map<string, string>;
  /** Visits that `links` (or own rows) point at: local id → patient and start (ISO). */
  encounterRows: Map<string, { patientId: string; startAt: string }>;
  /**
   * Vitals a send job linked whose value OpenEMR also shows under another Observation id
   * (vitalSiblings.ts, V27), by vitalSiblingKey(visit external id, code, time).
   */
  sentVitalSiblings: Map<string, ExistingLink>;
}

export function emptyFacts(): PlanFacts {
  return {
    links: new Map(),
    identifierLinks: new Map(),
    ownRowIds: new Set(),
    patientsByNameDob: new Map(),
    recordNumbers: new Map(),
    existingItemKeys: new Map(),
    practitioners: new Map(),
    practitionersByEmail: new Map(),
    codeDisplays: new Map(),
    encounterRows: new Map(),
    sentVitalSiblings: new Map(),
  };
}

/** Merges `more` into `into` (facts loaded batch by batch). */
export function mergeFacts(into: PlanFacts, more: PlanFacts): PlanFacts {
  for (const [k, v] of more.links) into.links.set(k, v);
  for (const [k, v] of more.identifierLinks) into.identifierLinks.set(k, v);
  for (const v of more.ownRowIds) into.ownRowIds.add(v);
  for (const [k, v] of more.patientsByNameDob) into.patientsByNameDob.set(k, v);
  for (const [k, v] of more.recordNumbers) into.recordNumbers.set(k, v);
  for (const [k, v] of more.existingItemKeys) into.existingItemKeys.set(k, v);
  for (const [k, v] of more.practitioners) into.practitioners.set(k, v);
  for (const [k, v] of more.practitionersByEmail)
    into.practitionersByEmail.set(k, v);
  for (const [k, v] of more.codeDisplays) into.codeDisplays.set(k, v);
  for (const [k, v] of more.encounterRows) into.encounterRows.set(k, v);
  for (const [k, v] of more.sentVitalSiblings) into.sentVitalSiblings.set(k, v);
  return into;
}

function fold(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase();
}

/** Key for the possible-duplicate check: first name, last name, date of birth. Null if any is missing. */
export function nameDobKey(
  firstName: string | null | undefined,
  lastName: string | null | undefined,
  dob: string | null | undefined,
): string | null {
  if (!firstName?.trim() || !lastName?.trim() || !dob) return null;
  return `${fold(firstName)}|${fold(lastName)}|${dob}`;
}

function initialOf(name: string | null | undefined): string | null {
  const first = [...(name ?? "").trim()][0];
  return first ? `${first.toLocaleUpperCase()}.` : null;
}

/**
 * The incoming side of a possible duplicate, without a full name (the report is stored):
 * position among the file's patients, initials and birth year.
 */
export function incomingPatientLabel(
  position: number,
  fields: { firstName: string | null; lastName: string | null; dob: string | null },
): string {
  const initials = [initialOf(fields.firstName), initialOf(fields.lastName)]
    .filter(Boolean)
    .join(" ");
  const year = /^\d{4}/.exec(fields.dob ?? "")?.[0];
  const parts = [initials, year ? `born ${year}` : ""].filter(Boolean);
  const base = `Patient ${position} in the file`;
  return parts.length ? `${base}: ${parts.join(", ")}` : base;
}

/** The existing side of a possible duplicate: its record number. */
export function existingChartLabel(mrn: number | null | undefined): string {
  const shown = formatMrn(mrn);
  return shown ? `record no. ${shown}` : "the existing chart";
}

/** Key for "already on the chart". */
export function itemKey(kind: string, text: string): string {
  return `${kind}|${normalizeLine(text)}`;
}

// ── Writes ───────────────────────────────────────────────────────────────────────────────────

export interface PatientFields {
  firstName: string | null;
  lastName: string | null;
  /** `YYYY-MM-DD`. */
  dob: string | null;
  gender: "Male" | "Female" | "Other" | "Prefer not to say" | null;
  phone: { countryCode: string; phoneNumber: string } | null;
  email: string | null;
  city: string | null;
  country: string | null;
  language: string | null;
}

export type PlannedWrite =
  | {
      op: "create_practitioner";
      rowId: string;
      sourceId: string;
      name: string;
      role: string | null;
      email: string | null;
      phone: string | null;
    }
  | {
      op: "create_patient";
      localId: string;
      externalId: string;
      fields: PatientFields;
      identifiers: Array<{ system: string | null; value: string }>;
    }
  | {
      /** Link an incoming patient to an existing one (admin chose merge, or an identifier hit). */
      op: "link_patient";
      localId: string;
      externalId: string;
      identifiers: Array<{ system: string | null; value: string }>;
    }
  | {
      op: "create_item";
      localId: string;
      externalId: string;
      resourceType: string;
      patientId: string;
      item: ListItemInput & { id: string };
      authorName: string | null;
      authorSourceId: string | null;
    }
  | {
      op: "create_encounter";
      localId: string;
      externalId: string;
      resourceType: "Encounter";
      patientId: string;
      encounter: EncounterIntent["encounter"];
      authorName: string | null;
      authorSourceId: string | null;
    }
  | {
      op: "create_observation";
      localId: string;
      externalId: string;
      resourceType: "Observation";
      patientId: string;
      /** Local visit id, or null (no visit named, or not in the file). */
      encounterId: string | null;
      observation: ObservationIntent["observation"];
      authorName: string | null;
      authorSourceId: string | null;
    }
  | {
      op: "create_note";
      localId: string;
      externalId: string;
      resourceType: "DocumentReference";
      patientId: string;
      encounterId: string | null;
      note: NoteIntent["note"];
      authorName: string | null;
      authorSourceId: string | null;
    }
  | {
      /** A PDF or an image → a patient file (Q79); reported under FILE_REPORT_TYPE. */
      op: "create_file";
      localId: string;
      externalId: string;
      resourceType: "DocumentReference";
      patientId: string;
      /** The visit the document names, when Firstline has it (kept once files can hold one). */
      encounterId: string | null;
      file: {
        contentType: ImportedFileType;
        size: number;
        date: string;
        /** Where the bytes wait (plan step); `data` instead when planned in one go (tests). */
        stagedKey?: string;
        data?: string;
      };
      authorName: string | null;
      authorSourceId: string | null;
    };

/** Writes that create a record on a chart (everything but staff and patients). */
export type RecordWrite = Extract<
  PlannedWrite,
  { op: "create_item" | "create_encounter" | "create_observation" | "create_note" | "create_file" }
>;

export function isRecordWrite(w: PlannedWrite): w is RecordWrite {
  return (
    w.op === "create_item" ||
    w.op === "create_encounter" ||
    w.op === "create_observation" ||
    w.op === "create_note" ||
    w.op === "create_file"
  );
}

/** The resource type a planned write reports under. */
export function writeResourceType(w: PlannedWrite): string {
  if (w.op === "create_file") return FILE_REPORT_TYPE;
  if (isRecordWrite(w)) return w.resourceType;
  return w.op === "create_practitioner" ? "Practitioner" : "Patient";
}

export interface PlanOptions {
  jobId: string;
  sourceSystem: string;
  /** "preview": possible duplicates wait for the admin. "apply": their decisions are used. */
  mode: "preview" | "apply";
  /** Admin's choices by incoming patient key; missing ones mean "new". */
  decisions?: Record<string, "merge" | "new">;
}

type PatientResolution =
  | { state: "new"; localId: string }
  | { state: "existing"; localId: string }
  | { state: "pending" };

export interface PlannerSnapshot {
  byType: Record<string, ResourceTypeReport>;
  notTaken: Record<string, number>;
  notes: Array<[string, number]>;
  duplicates: PossibleDuplicate[];
  /** Patient resources read so far (their position in the file). */
  patientsSeen?: number;
  /** Existing charts the admin chose to add to, and the records added to them so far. */
  merged?: { patientIds: string[]; records: number };
}

/** Number of phases `phaseOf` returns. */
export const IMPORT_PHASES = 4;

/**
 * Order resources are planned and applied in: staff, then patients, then visits, then everything
 * else (vitals, labs and notes point at their visit, so visits are written first).
 */
export function phaseOf(mapped: MappedResource): 0 | 1 | 2 | 3 {
  if (mapped.kind === "practitioner") return 0;
  if (mapped.kind === "patient") return 1;
  if (mapped.kind === "encounter") return 2;
  return 3;
}

type EncounterResolution = { localId: string; patientId: string; startAt: string | null };

export class ImportPlanner {
  private byType: Record<string, ResourceTypeReport> = {};
  private notTaken: Record<string, number> = {};
  private notes = new Map<string, number>();
  private duplicates: PossibleDuplicate[] = [];
  private patients = new Map<string, PatientResolution>();
  private encounters = new Map<string, EncounterResolution>();
  private practitionerNames = new Map<string, string>();
  private seen = new Set<string>();
  private patientsSeen = 0;
  private mergedPatientIds = new Set<string>();
  private mergedRecords = 0;

  constructor(
    private readonly facts: PlanFacts,
    private readonly opts: PlanOptions,
  ) {}

  /** Facts for the next batch (apply mode loads them batch by batch). */
  addFacts(more: PlanFacts): void {
    mergeFacts(this.facts, more);
  }

  /** Counts so far, to carry across steps in the job's cursor (no patient content). */
  snapshot(): PlannerSnapshot {
    return {
      byType: structuredClone(this.byType),
      notTaken: { ...this.notTaken },
      notes: [...this.notes],
      duplicates: [...this.duplicates],
      patientsSeen: this.patientsSeen,
      merged: { patientIds: [...this.mergedPatientIds], records: this.mergedRecords },
    };
  }

  /** Continues counting from a snapshot taken in an earlier step. */
  restore(snapshot: PlannerSnapshot | null | undefined): this {
    if (!snapshot) return this;
    this.byType = structuredClone(snapshot.byType ?? {});
    this.notTaken = { ...(snapshot.notTaken ?? {}) };
    this.notes = new Map(snapshot.notes ?? []);
    this.duplicates = [...(snapshot.duplicates ?? [])];
    this.patientsSeen = snapshot.patientsSeen ?? 0;
    this.mergedPatientIds = new Set(snapshot.merged?.patientIds ?? []);
    this.mergedRecords = snapshot.merged?.records ?? 0;
    return this;
  }

  private type(resourceType: string): ResourceTypeReport {
    return (this.byType[resourceType] ??= emptyTypeReport());
  }

  private skipped(
    resourceType: string,
    code: SkipReason | string,
    message?: string,
  ) {
    const t = this.type(resourceType);
    const msg = message ?? SKIP_REASONS[code as SkipReason] ?? code;
    const hit = t.skipped.find((r) => r.code === code);
    if (hit) hit.count++;
    else t.skipped.push({ code, message: msg, count: 1 });
  }

  /** Records a write that failed while applying. */
  failed(resourceType: string, code: string, message: string, count = 1) {
    const t = this.type(resourceType);
    const hit = t.failed.find((r) => r.code === code);
    if (hit) hit.count += count;
    else t.failed.push({ code, message, count });
  }

  /** Takes back a count for a write that then failed. */
  uncount(resourceType: string, field: "new" | "matched") {
    const t = this.type(resourceType);
    if (t[field] > 0) t[field]--;
  }

  /** Takes a failed write out of the "added to an existing chart" counts. */
  uncountMerged(write: PlannedWrite) {
    if (write.op === "link_patient") this.mergedPatientIds.delete(write.localId);
    else if (
      isRecordWrite(write) &&
      this.mergedPatientIds.has(write.patientId) &&
      this.mergedRecords > 0
    )
      this.mergedRecords--;
  }

  private isMergedPatient(externalId: string): boolean {
    const p = this.resolvePatient(externalId);
    return !!p && p.state === "existing" && this.mergedPatientIds.has(p.localId);
  }

  private note(message: string) {
    this.notes.set(message, (this.notes.get(message) ?? 0) + 1);
  }

  private firstSeen(resourceType: string, externalId: string): boolean {
    const key = linkKey(resourceType, externalId);
    if (this.seen.has(key)) {
      this.skipped(resourceType, "duplicate_in_file");
      return false;
    }
    this.seen.add(key);
    return true;
  }

  /** Decides one mapped resource; returns the writes it needs (none for matched or skipped). */
  add(mapped: MappedResource): PlannedWrite[] {
    switch (mapped.kind) {
      case "not_taken": {
        if (
          mapped.externalId &&
          this.facts.links.has(linkKey(mapped.resourceType, mapped.externalId))
        ) {
          this.skipped(mapped.resourceType, "sent_from_firstline");
        } else {
          this.notTaken[mapped.resourceType] =
            (this.notTaken[mapped.resourceType] ?? 0) + 1;
        }
        return [];
      }
      case "skip":
        this.skipped(mapped.resourceType, mapped.reason, mapped.message);
        return [];
      case "practitioner":
        return this.addPractitioner(mapped);
      case "patient":
        return this.addPatient(mapped);
      case "list_item":
        return this.addItem(mapped);
      case "encounter":
      case "observation":
      case "note":
        return this.addVisitRecord(mapped);
      case "file":
        return this.addFile(mapped);
    }
  }

  private addPractitioner(p: PractitionerIntent): PlannedWrite[] {
    if (!this.firstSeen("Practitioner", p.externalId)) return [];
    const t = this.type("Practitioner");
    const known =
      this.facts.practitioners.get(p.externalId) ??
      (p.email
        ? this.facts.practitionersByEmail.get(p.email.toLowerCase())
        : undefined);
    this.practitionerNames.set(p.externalId, p.name);
    if (known) {
      if (known.createdByJobId === this.opts.jobId) t.new++;
      else t.matched++;
      return [];
    }
    t.new++;
    return [
      {
        op: "create_practitioner",
        rowId: importedRowId(this.opts.jobId, "Practitioner", p.externalId),
        sourceId: p.externalId,
        name: p.name,
        role: p.role ?? null,
        email: p.email ?? null,
        phone: p.phone ?? null,
      },
    ];
  }

  /**
   * Record numbers name a patient only within one server. A file without a stated source shares
   * one generic system with every other such file, where "1001" may be anyone: they aren't kept.
   */
  private keptIdentifiers(
    p: PatientIntent,
  ): Array<{ system: string | null; value: string }> {
    return this.opts.sourceSystem === FILE_SOURCE_SYSTEM
      ? []
      : (p.identifiers ?? []);
  }

  private patientLink(
    p: PatientIntent,
  ): { link: ExistingLink; byIdentifier: boolean } | null {
    const direct = this.facts.links.get(linkKey("Patient", p.externalId));
    if (direct) return { link: direct, byIdentifier: false };
    for (const id of this.keptIdentifiers(p)) {
      const hit = this.facts.identifierLinks.get(
        `${identifierSystem(this.opts.sourceSystem, id.system)}|${id.value}`,
      );
      if (hit && hit.localExists) return { link: hit, byIdentifier: true };
    }
    return null;
  }

  private addPatient(p: PatientIntent): PlannedWrite[] {
    const position = ++this.patientsSeen;
    if (!this.firstSeen("Patient", p.externalId)) return [];
    const t = this.type("Patient");
    const { jobId } = this.opts;
    const createdId = importedRowId(jobId, "Patient", p.externalId);
    const identifiers = this.keptIdentifiers(p);

    const found = this.patientLink(p);
    if (found) {
      const { link, byIdentifier } = found;
      if (!byIdentifier && link.createdByJobId === jobId) {
        if (link.localId === createdId) {
          t.new++;
          for (const w of p.warnings) this.note(w);
        } else {
          t.matched++;
          // Replayed after a crash: the admin's merge was already linked.
          if (this.opts.decisions?.[p.externalId] === "merge")
            this.mergedPatientIds.add(link.localId);
        }
        this.patients.set(
          p.externalId,
          link.localId === createdId
            ? { state: "new", localId: link.localId }
            : { state: "existing", localId: link.localId },
        );
        return [];
      }
      if (!link.localExists) {
        this.skipped("Patient", "removed_here");
        return [];
      }
      if (link.editedHere) t.changedHereKept++;
      else t.matched++;
      this.patients.set(p.externalId, {
        state: "existing",
        localId: link.localId,
      });
      // Matched by a record number only: link this id too, so the next import matches directly.
      return byIdentifier
        ? [
            {
              op: "link_patient",
              localId: link.localId,
              externalId: p.externalId,
              identifiers: [],
            },
          ]
        : [];
    }

    if (p.ownId && this.facts.ownRowIds.has(p.ownId)) {
      t.matched++;
      this.patients.set(p.externalId, { state: "existing", localId: p.ownId });
      return [];
    }

    for (const w of p.warnings) this.note(w);
    const fields = p.fields as unknown as PatientFields;
    const key = nameDobKey(fields.firstName, fields.lastName, fields.dob);
    const candidates = key ? this.facts.patientsByNameDob.get(key) : undefined;
    if (candidates?.length) {
      const existingPatientId = candidates[0];
      const labels = {
        incomingLabel: incomingPatientLabel(position, fields),
        existingLabel: existingChartLabel(
          this.facts.recordNumbers.get(existingPatientId),
        ),
      };
      if (this.opts.mode === "preview") {
        t.possibleDuplicate++;
        this.duplicates.push({
          incomingKey: p.externalId,
          existingPatientId,
          ...labels,
        });
        this.patients.set(p.externalId, { state: "pending" });
        return [];
      }
      const decision = this.opts.decisions?.[p.externalId] ?? "new";
      this.duplicates.push({
        incomingKey: p.externalId,
        existingPatientId,
        decision,
        ...labels,
      });
      if (decision === "merge") {
        t.matched++;
        this.mergedPatientIds.add(existingPatientId);
        this.patients.set(p.externalId, {
          state: "existing",
          localId: existingPatientId,
        });
        return [
          {
            op: "link_patient",
            localId: existingPatientId,
            externalId: p.externalId,
            identifiers,
          },
        ];
      }
    }

    t.new++;
    this.patients.set(p.externalId, { state: "new", localId: createdId });
    return [
      {
        op: "create_patient",
        localId: createdId,
        externalId: p.externalId,
        fields,
        identifiers,
      },
    ];
  }

  /** Forgets a patient whose write failed, so its records are skipped rather than failed. */
  dropPatient(externalId: string): void {
    this.patients.delete(externalId);
  }

  /** Forgets a visit whose write failed, so its vitals and notes are kept without it. */
  dropEncounter(externalId: string): void {
    this.encounters.delete(externalId);
  }

  /** The local visit an incoming reference names: planned in this run, or linked before. */
  private resolveEncounter(externalId: string | null | undefined): EncounterResolution | null {
    if (!externalId) return null;
    const planned = this.encounters.get(externalId);
    if (planned) return planned;
    const link = this.facts.links.get(linkKey("Encounter", externalId));
    if (link?.localExists) {
      const row = this.facts.encounterRows.get(link.localId);
      if (row) {
        const resolution = { localId: link.localId, patientId: row.patientId, startAt: row.startAt };
        this.encounters.set(externalId, resolution);
        return resolution;
      }
    }
    // A visit of this very server (own export coming back): its row id is the reference.
    if (this.facts.ownRowIds.has(externalId)) {
      const row = this.facts.encounterRows.get(externalId);
      if (row) return { localId: externalId, patientId: row.patientId, startAt: row.startAt };
    }
    return null;
  }

  /** Author name and practitioner writes for a record naming its author (D9). */
  private author(i: {
    authorExternalId?: string;
    authorDisplay?: string | null;
  }): { authorName: string | null; authorSourceId: string | null; writes: PlannedWrite[] } {
    const writes: PlannedWrite[] = [];
    let authorName: string | null = null;
    let authorSourceId: string | null = null;
    if (i.authorExternalId) {
      authorSourceId = i.authorExternalId;
      const known =
        this.practitionerNames.get(i.authorExternalId) ??
        this.facts.practitioners.get(i.authorExternalId)?.name;
      if (known) {
        authorName = known;
      } else if (i.authorDisplay) {
        // Named only in the reference: list them under People from OpenEMR too (D9).
        authorName = i.authorDisplay;
        writes.push(
          ...this.addPractitioner({
            kind: "practitioner",
            externalId: i.authorExternalId,
            name: i.authorDisplay,
          }),
        );
      }
    } else if (i.authorDisplay) {
      authorName = i.authorDisplay;
    }
    return { authorName, authorSourceId, writes };
  }

  /**
   * The vital Firstline sent that this Observation is another id of (OpenEMR shows one oxygen
   * saturation as 2708-6 and as 59408-5, V27), or undefined.
   */
  private sentSibling(i: VisitRecordIntent): ExistingLink | undefined {
    if (i.kind !== "observation" || i.observation.category !== "vital_signs") return undefined;
    const key = vitalSiblingKey(i.encounterExternalId, i.observation.code, i.observation.effectiveAt, i.observation.codeSystem);
    return key ? this.facts.sentVitalSiblings.get(key) : undefined;
  }

  /**
   * A visit, a vital or lab result, or a note: matched by an earlier link (or as this server's
   * own row), else created on its patient's chart. Vitals and notes go into their visit when
   * it is in the file or was imported before; otherwise they are kept without one, with a note.
   */
  private addVisitRecord(i: VisitRecordIntent): PlannedWrite[] {
    if (!this.firstSeen(i.resourceType, i.externalId)) return [];
    const t = this.type(i.resourceType);
    const { jobId } = this.opts;
    const createdId = importedRowId(jobId, i.resourceType, i.externalId);
    const patientOf = () => this.resolvePatient(i.patientExternalId);

    const remember = (localId: string) => {
      if (i.kind !== "encounter") return;
      const p = patientOf();
      if (p)
        this.encounters.set(i.externalId, {
          localId,
          // A possible duplicate still waiting for the admin (preview) has no local id yet.
          patientId: p.state === "pending" ? "" : p.localId,
          startAt: i.encounter.startAt,
        });
    };

    const link = this.facts.links.get(linkKey(i.resourceType, i.externalId)) ?? this.sentSibling(i);
    if (link) {
      if (link.createdByJobId === jobId && link.localId === createdId) {
        // Written by this job in a batch that is being replayed: same count, same notes.
        t.new++;
        if (this.isMergedPatient(i.patientExternalId)) this.mergedRecords++;
        for (const n of i.notes ?? []) this.note(n);
        for (const w of i.warnings) this.note(w);
        if (i.kind !== "encounter" && i.encounterExternalId && !this.resolveEncounter(i.encounterExternalId))
          this.note(VISIT_NOT_IN_FILE_NOTE);
        remember(link.localId);
      } else if (!link.localExists)
        this.skipped(i.resourceType, link.sentHere ? "sent_from_firstline" : "removed_here");
      else {
        if (link.editedHere) t.changedHereKept++;
        else t.matched++;
        remember(link.localId);
      }
      return [];
    }
    if (i.ownId && this.facts.ownRowIds.has(i.ownId)) {
      t.matched++;
      remember(i.ownId);
      return [];
    }

    const patient = patientOf();
    if (!patient) {
      this.skipped(i.resourceType, "patient_not_imported");
      return [];
    }
    const patientId = patient.state === "pending" ? "" : patient.localId;

    let encounterId: string | null = null;
    if (i.kind !== "encounter" && i.encounterExternalId) {
      const visit = this.resolveEncounter(i.encounterExternalId);
      if (visit && visit.patientId === patientId) encounterId = visit.localId;
      else this.note(VISIT_NOT_IN_FILE_NOTE);
    }

    const { authorName, authorSourceId, writes } = this.author(i);
    for (const n of i.notes ?? []) this.note(n);
    for (const w of i.warnings) this.note(w);
    t.new++;
    if (patient.state === "existing" && this.mergedPatientIds.has(patient.localId))
      this.mergedRecords++;
    const base = { localId: createdId, externalId: i.externalId, patientId, authorName, authorSourceId };
    switch (i.kind) {
      case "encounter":
        remember(createdId);
        writes.push({ op: "create_encounter", resourceType: "Encounter", ...base, encounter: i.encounter });
        break;
      case "observation":
        writes.push({
          op: "create_observation",
          resourceType: "Observation",
          ...base,
          encounterId,
          observation: i.observation,
        });
        break;
      case "note":
        writes.push({ op: "create_note", resourceType: "DocumentReference", ...base, encounterId, note: i.note });
        break;
    }
    return writes;
  }

  /**
   * A PDF or an image (Q79), reported as a patient file. Matched by its document id like any
   * record: a file already here (or removed here, or one Firstline sent) is never added again.
   * Otherwise a file that can't be added (too large, another type, not in the file) says why.
   */
  private addFile(i: FileIntent): PlannedWrite[] {
    const key = linkKey("DocumentReference", i.externalId);
    if (this.seen.has(key)) {
      this.skipped(FILE_REPORT_TYPE, "duplicate_in_file");
      return [];
    }
    this.seen.add(key);
    const t = this.type(FILE_REPORT_TYPE);
    const { jobId } = this.opts;
    const createdId = importedRowId(jobId, "DocumentReference", i.externalId);

    const link = this.facts.links.get(key);
    if (link) {
      if (link.createdByJobId === jobId && link.localId === createdId) {
        t.new++; // replayed batch
        if (this.isMergedPatient(i.patientExternalId)) this.mergedRecords++;
        for (const n of i.notes ?? []) this.note(n);
      } else if (!link.localExists) {
        this.skipped(FILE_REPORT_TYPE, link.sentHere ? "sent_from_firstline" : "removed_here");
      } else t.matched++;
      return [];
    }
    if (i.ownId && this.facts.ownRowIds.has(i.ownId)) {
      t.matched++;
      return [];
    }
    if (i.file.problem || !i.file.contentType) {
      this.skipped(FILE_REPORT_TYPE, i.file.problem ?? "file_type");
      return [];
    }
    const patient = this.resolvePatient(i.patientExternalId);
    if (!patient) {
      this.skipped(FILE_REPORT_TYPE, "patient_not_imported");
      return [];
    }
    const patientId = patient.state === "pending" ? "" : patient.localId;
    let encounterId: string | null = null;
    if (i.encounterExternalId) {
      const visit = this.resolveEncounter(i.encounterExternalId);
      if (visit && visit.patientId === patientId) encounterId = visit.localId;
      else this.note(VISIT_NOT_IN_FILE_NOTE);
    }
    // Patient files carry no author, so a file names nobody under People from OpenEMR.
    const writes: PlannedWrite[] = [];
    for (const n of i.notes ?? []) this.note(n);
    t.new++;
    if (patient.state === "existing" && this.mergedPatientIds.has(patient.localId)) this.mergedRecords++;
    const file: Extract<PlannedWrite, { op: "create_file" }>["file"] = {
      contentType: i.file.contentType,
      size: i.file.size,
      date: i.file.date,
    };
    if (i.file.stagedKey) file.stagedKey = i.file.stagedKey;
    else if (i.file.data) file.data = i.file.data;
    writes.push({
      op: "create_file",
      localId: createdId,
      externalId: i.externalId,
      resourceType: "DocumentReference",
      patientId,
      encounterId,
      file,
      authorName: null,
      authorSourceId: null,
    });
    return writes;
  }

  private resolvePatient(externalId: string): PatientResolution | null {
    const planned = this.patients.get(externalId);
    if (planned) return planned;
    const link = this.facts.links.get(linkKey("Patient", externalId));
    if (!link || !link.localExists) return null;
    const created =
      link.createdByJobId === this.opts.jobId &&
      link.localId === importedRowId(this.opts.jobId, "Patient", externalId);
    const resolution: PatientResolution = created
      ? { state: "new", localId: link.localId }
      : { state: "existing", localId: link.localId };
    this.patients.set(externalId, resolution);
    return resolution;
  }

  private addItem(i: ListItemIntent): PlannedWrite[] {
    if (!this.firstSeen(i.resourceType, i.externalId)) return [];
    const t = this.type(i.resourceType);
    const { jobId } = this.opts;
    const createdId = importedRowId(jobId, i.resourceType, i.externalId);

    const link = this.facts.links.get(linkKey(i.resourceType, i.externalId));
    if (link) {
      if (link.createdByJobId === jobId && link.localId === createdId) {
        // Written by this job in a batch that is being replayed: same count, same notes.
        t.new++;
        if (this.isMergedPatient(i.patientExternalId)) this.mergedRecords++;
        for (const n of i.notes ?? []) this.note(n);
        for (const w of i.warnings) this.note(w);
      } else if (!link.localExists)
        // A record Firstline sent (e.g. a medicine order line) has no list row of its own here.
        this.skipped(i.resourceType, link.sentHere ? "sent_from_firstline" : "removed_here");
      else if (link.editedHere) t.changedHereKept++;
      else t.matched++;
      return [];
    }
    if (i.ownId && this.facts.ownRowIds.has(i.ownId)) {
      t.matched++;
      return [];
    }
    if (i.ownOrderLine) {
      // This server's own prescription or order line whose row is gone (or never was one).
      this.skipped(i.resourceType, "own_order_line");
      return [];
    }

    const patient = this.resolvePatient(i.patientExternalId);
    if (!patient) {
      this.skipped(i.resourceType, "patient_not_imported");
      return [];
    }

    let { text, codeDisplay } = i.item;
    let note = i.item.note ?? null;
    if (i.encounterExternalId) {
      const visitDate = this.resolveEncounter(i.encounterExternalId)?.startAt?.slice(0, 10);
      if (visitDate) note = fitNote(joinNotes(`Visit: ${visitDate}`, note));
    }
    if (i.textFromCode && i.item.codeSystem && i.item.code) {
      const display = this.facts.codeDisplays.get(
        `${i.item.codeSystem}|${i.item.code}`,
      );
      if (display) {
        text = display;
        codeDisplay = codeDisplay ?? display;
      }
    }

    if (patient.state === "existing") {
      const keys = this.facts.existingItemKeys.get(patient.localId);
      if (keys?.has(itemKey(i.item.kind, text))) {
        this.skipped(i.resourceType, "already_on_chart");
        return [];
      }
    }

    const { authorName, authorSourceId, writes } = this.author(i);

    for (const n of i.notes ?? []) this.note(n);
    for (const w of i.warnings) this.note(w);
    t.new++;
    if (patient.state === "existing" && this.mergedPatientIds.has(patient.localId))
      this.mergedRecords++;
    writes.push({
      op: "create_item",
      localId: createdId,
      externalId: i.externalId,
      resourceType: i.resourceType,
      patientId: patient.state === "pending" ? "" : patient.localId,
      item: {
        ...i.item,
        id: createdId,
        text,
        codeDisplay: codeDisplay ?? null,
        note,
      },
      authorName,
      authorSourceId,
    });
    return writes;
  }

  /** The report so far. */
  report(extraNotes: string[] = []): JobReport {
    const report: JobReport = { byType: structuredClone(this.byType) };
    if (this.duplicates.length)
      report.possibleDuplicates = [...this.duplicates];
    if (this.mergedPatientIds.size)
      report.merged = {
        patients: this.mergedPatientIds.size,
        records: this.mergedRecords,
      };
    if (Object.keys(this.notTaken).length)
      report.notTaken = { ...this.notTaken };
    const notes = [
      ...extraNotes,
      ...[...this.notes].map(([message, n]) => `${message} (${n})`),
    ];
    if (notes.length) report.notes = notes;
    return report;
  }
}

/**
 * Plans a whole set of resources at once (preview of a small file, and tests): maps each
 * resource, orders staff and patients first, and runs the planner.
 */
export function planImport(
  resources: readonly FhirResource[],
  facts: PlanFacts,
  ctx: ImportContext,
  opts: PlanOptions,
): { writes: PlannedWrite[]; report: JobReport; mapped: MappedResource[] } {
  const mapped = resources.map((r) => mapResource(r, ctx));
  const ordered = [...mapped].sort((a, b) => phaseOf(a) - phaseOf(b));
  const planner = new ImportPlanner(facts, opts);
  const writes = ordered.flatMap((m) => planner.add(m));
  return { writes, report: planner.report(), mapped };
}
