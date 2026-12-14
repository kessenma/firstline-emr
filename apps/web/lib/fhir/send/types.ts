// lib/fhir/send/types.ts
// Shapes shared by the send job (P3-C) and the note and surgery senders (P3-G). Pure types and
// constants; no database or Next imports.
//
// Crash safety (README D10, phase 3 → P3-C): before a create, a *pending* link is written to
// external_identifiers (`external_id` = "pending:<local id>"). Right after the server answers, the
// link gets the real id. If the process dies in between, the next send finds the pending link and
// looks for the record on the server (by patient and title, or for a patient by name and birth
// date, only records changed after the pending link was written) before it would create again.
// One match is adopted; none means the create never landed, so it is retried; several, or no way
// to look, leave the item failed with the pending link in place. A second copy is never created.

import type { FhirConnection } from "@/db/schema/dataExchange";
import type { SendSelection } from "../remote/api";
import type { AutoSendMode } from "../autosend/types";
import type { FhirClient, OpenEmrApi } from "../remote/types";
import type { SendItemReport } from "../jobs/types";
import type { ListItemRowInput } from "../mappers/common";
import type { NoteRowInput } from "../mappers/note";
import type { Bundle } from "../types";

/** `external_identifiers.resource_type` per kind of thing sent. */
export const SEND_RESOURCE_TYPE = {
  patient: "Patient",
  problem: "Condition",
  diagnosis: "Condition",
  allergy: "AllergyIntolerance",
  /** OpenEMR's medication list: read back over FHIR as MedicationRequest (V3). */
  medication: "MedicationRequest",
  med_order: "MedicationRequest",
  /** OpenEMR's surgery list: read back over FHIR as Procedure (V17). Suggested for P3-G. */
  surgery: "Procedure",
  /** Uploaded note documents (V16). Suggested for P3-G. */
  note: "DocumentReference",
  /** The "Firstline summary" document (Q17, summary.ts); local id derived from the patient id. */
  summary: "DocumentReference",
  /** Visits (Phase 4); the link's alt id is OpenEMR's visit number (`eid`), V19/V23. */
  visit: "Encounter",
  /** Vital signs, one Observation per value (Phase 4, E2). */
  vital_sign: "Observation",
  /** Prescription lines (`rx_order_items`), one MedicationRequest order each (Phase 4, V25). */
  prescription: "MedicationRequest",
  /** A visit's lab results as one document (Q76, labs.ts); local id derived from the visit id. */
  lab_results: "DocumentReference",
} as const;

/** `external_id` prefix of a link written before a create whose answer hasn't been stored yet. */
export const PENDING_PREFIX = "pending:";

export function pendingExternalId(localId: string): string {
  return `${PENDING_PREFIX}${localId}`;
}

/** One `external_identifiers` row of the connected server, as send reads it. */
export interface ExternalLink {
  resourceType: string;
  localId: string;
  /** The id on the other server; `pending:<local id>` while a create's answer isn't stored. */
  externalId: string;
  /** OpenEMR's own row id (patients: the numeric `pid` its own API needs). */
  altId: string | null;
  /** The server's `meta.lastUpdated` when Firstline last wrote or read it (V7). */
  version: string | null;
  lastSyncedAt: Date | null;
  /** Created by a Firstline send job. Only these are ever updated (D10). */
  owned: boolean;
  pending: boolean;
  createdAt: Date;
}

/**
 * The links of one connection (`system` = its base URL), for one job. Writes happen right after
 * each server answer, never batched, so a crash loses at most the answer in flight.
 */
export interface LinkStore {
  /** Every link of these local rows, whatever their resource type. */
  load(localIds: string[]): Promise<ExternalLink[]>;
  /** Write a pending link before a create (no-op if a link exists). */
  markPending(resourceType: string, localId: string): Promise<void>;
  /** Store the server's id (replaces a pending link). */
  save(
    resourceType: string,
    localId: string,
    value: { externalId: string; altId?: string | null; version: string | null; syncedAt: Date },
  ): Promise<void>;
  /** Update the version, alt id or sync time of an existing link. */
  touch(
    resourceType: string,
    localId: string,
    value: { version?: string | null; altId?: string | null; syncedAt?: Date },
  ): Promise<void>;
  /** Remove a pending link (the create was refused, so nothing exists there). */
  dropPending(resourceType: string, localId: string): Promise<void>;
}

/** The FHIR client, plus a general search where the client offers one (patient recovery). */
export type SendFhirClient = FhirClient & {
  /** `GET /fhir/<type>?<params>`; used to find a patient after an interrupted create. */
  search?(resourceType: string, params: Record<string, string>): Promise<Bundle>;
};

export interface SendClients {
  fhir: SendFhirClient;
  api: OpenEmrApi;
}

/** Builds signed-in clients for the connection (P3-A). Throws RemoteError("auth") when signed out. */
export type SendClientFactory = (connection: FhirConnection) => Promise<SendClients>;

// ── P3-G's functions, called by the send step ──

export interface SendNotesArgs {
  api: OpenEmrApi;
  links: LinkStore;
  /** Header lines of each file (fhir-mapping.md → Notes). */
  patient: { id: string; firstName: string | null; lastName: string | null; mrn: number | string | null };
  /** OpenEMR's numeric patient id. */
  pid: string;
  /** OpenEMR's FHIR patient id. */
  patientExternalId: string;
  /** Finished notes of the patient (drafts are never passed). */
  notes: NoteRowInput[];
  /**
   * Notes that belong to a visit (Phase 4, D6): note id → OpenEMR's visit number (`eid`), or null
   * when the visit wasn't sent (the note goes untied, reported so). Notes not listed have no visit.
   */
  noteVisits?: Readonly<Record<string, string | null>>;
  /** The connection's document category (`medical_record` by default, V13). */
  category: string;
  jobId: string;
  now: () => Date;
}

/**
 * Upload the patient's finished notes, skipping files already there. One report item per note.
 * Throws RemoteError for auth and transient failures (the step retries transient ones by calling
 * again, so it must be safe to repeat: list first, upload what's missing).
 */
export type SendNotes = (args: SendNotesArgs) => Promise<SendItemReport[]>;

export interface SendSurgeryArgs {
  api: OpenEmrApi;
  fhir: SendFhirClient;
  links: LinkStore;
  pid: string;
  patientExternalId: string;
  /** A surgery list item (`kind = surgery`). */
  item: ListItemRowInput;
  /**
   * Its link when Firstline created it there before (owned), or null for a first send. Items that
   * came from OpenEMR, unchanged ones and never-sent entered-in-error ones are handled by the
   * step and never passed. `link.pending` means an earlier create may have landed: look for the
   * entry before creating it again (see the crash-safety note at the top of this file).
   */
  link: ExternalLink | null;
  overwrite: boolean;
  jobId: string;
  now: () => Date;
}

/** Create or update one surgery entry; same error contract as SendNotes. */
export type SendSurgery = (args: SendSurgeryArgs) => Promise<SendItemReport>;

// ── Job ──

/**
 * The run started by "send the existing patients now" after automatic sending was turned on
 * (Phase 6, Q112): the scope it was chosen for. Its patients are in `patientIds` as usual.
 */
export interface AutoSendStartSelection {
  autoSendStart: { mode: AutoSendMode; missionIds: string[] };
}

/** Stored in `fhir_jobs.options` when the job is created. */
export interface SendJobOptions {
  selection: SendSelection | AutoSendStartSelection;
  /** Resolved at creation, in the order they are sent. */
  patientIds: string[];
  overwrite: boolean;
}

/** `fhir_jobs.cursor` of a send job. Content-free. */
export interface SendCursor extends Record<string, unknown> {
  /** Index into options.patientIds of the next patient. */
  next: number;
  /** The patient at `next` was started but not finished (budget or pause): its report is merged. */
  resuming?: boolean;
  /** Set after transient failures: no request is made before this time (ISO). */
  pausedUntil?: string | null;
  /** Consecutive pauses, for the backoff. */
  pauses?: number;
}
