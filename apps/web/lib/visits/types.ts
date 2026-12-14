// lib/visits/types.ts
// Contract for the visits service (P4-A builds it in lib/visits/service.ts). Routes, the Phase 2
// import, the phone's uploads and the video-call hooks all go through it; nothing else writes
// `patient_encounters` or `patient_observations`. Row and input shapes live in
// @firstline/shared/visits so web and phone share them.
//
// Every function takes the app's `db` or an open transaction, as lib/clinical/listItems.ts does.
// Writes are quiet (no notifications), so import can call them directly (D8).

import type { db as appDb } from "@/db";
import type {
  CreateObservationsRequest,
  EncounterInput,
  EncounterRow,
  EncounterSummary,
  ObservationCategory,
  ObservationRow,
  UpdateEncounterRequest,
  UpdateObservationRequest,
  VideoCallStatus,
} from "@firstline/shared/visits";

type AppDb = typeof appDb;
export type VisitsTx = Parameters<Parameters<AppDb["transaction"]>[0]>[0];
export type VisitsDbOrTx = AppDb | VisitsTx;

/** Who made a change. `name` is looked up from `users` when left out. */
export interface VisitsUser {
  id: string | null;
  name?: string | null;
}

/** Where a write came from; decides `source` on new rows. */
export type VisitsWriteSource = "clinician" | "import" | "video_call";

export interface ListEncountersOptions {
  /** Include entered_in_error visits. */
  all?: boolean;
}

export interface ListObservationsOptions {
  category?: ObservationCategory;
  encounterId?: string;
  all?: boolean;
}

export interface CreateObservationsResult {
  observations: ObservationRow[];
  /** Every visit the rows went into, including one made for them (Q73). */
  encounters: EncounterRow[];
}

export interface VisitsService {
  listEncounters(handle: VisitsDbOrTx, patientId: string, opts?: ListEncountersOptions): Promise<EncounterSummary[]>;

  /** Retry-safe: an existing `input.id` for this patient returns that row unchanged. */
  createEncounter(
    handle: VisitsDbOrTx,
    patientId: string,
    input: EncounterInput,
    user: VisitsUser,
    source?: VisitsWriteSource,
  ): Promise<EncounterRow>;

  /** `status: entered_in_error` removes it (kept on the server, left out of sync). */
  updateEncounter(
    handle: VisitsDbOrTx,
    patientId: string,
    encounterId: string,
    patch: UpdateEncounterRequest,
    user: VisitsUser,
  ): Promise<EncounterRow | null>;

  listObservations(handle: VisitsDbOrTx, patientId: string, opts?: ListObservationsOptions): Promise<ObservationRow[]>;

  /**
   * Retry-safe like createEncounter. Items without `encounterId` go into the patient's open
   * visit (planned or in progress) whose start falls on `req.localDate`, else a new AMB visit.
   */
  createObservations(
    handle: VisitsDbOrTx,
    patientId: string,
    req: CreateObservationsRequest,
    user: VisitsUser,
    source?: VisitsWriteSource,
  ): Promise<CreateObservationsResult>;

  /** DELETE is `{ status: "entered_in_error" }`; there is no hard delete. */
  updateObservation(
    handle: VisitsDbOrTx,
    patientId: string,
    observationId: string,
    patch: UpdateObservationRequest,
    user: VisitsUser,
  ): Promise<ObservationRow | null>;

  /** Brings back one reading removed on its own, within the undo window (Q108). */
  restoreObservation(
    handle: VisitsDbOrTx,
    patientId: string,
    observationId: string,
    actor: { id: string; isAdmin: boolean },
    now?: Date,
  ): Promise<ObservationRow | null>;

  /** Called by video-call start, in the same transaction: a planned VR visit for the call. */
  createVisitForCall(
    tx: VisitsTx,
    call: { id: string; patientId: string; startedById: string | null; createdAt: Date },
  ): Promise<EncounterRow>;

  /**
   * Called by the video-call webhook on a status change: status via `encounterStatusForCall`,
   * `start_at` from the call's start, `end_at` when it ends. No-op when the call has no visit.
   */
  syncVisitWithCall(
    handle: VisitsDbOrTx,
    call: { id: string; status: VideoCallStatus; startedAt: Date | null; endedAt: Date | null },
  ): Promise<EncounterRow | null>;
}
