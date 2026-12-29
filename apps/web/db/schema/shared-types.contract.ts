// apps/web/db/schema/shared-types.contract.ts
//
// Compile-time bridge between the Drizzle rows and the cross-platform contracts
// in `@firstline/shared` (medications, notes, visits and the anesthesia record). Mobile reads the same records over
// PowerSync and cannot see this schema, so a column that is renamed, dropped,
// or narrowed here would otherwise drift silently until it broke on a device.
//
// This file has no runtime output — it only fails `tsc` if the shapes diverge.
// If a change here trips the assertions below, update the shared types (and the
// PowerSync schema + sync rules) rather than loosening the assertion.

import type { MedOrder as SharedMedOrder, RxOrder as SharedRxOrder } from "@firstline/shared/medications";
import type { NoteBase, NoteEditBase } from "@firstline/shared/patient";
import type { RxOrder as DrizzleRxOrder } from "./patients";
import type { MedOrder as DrizzleMedOrder } from "./medOrders";
import type { Note as DrizzleNote, NoteEdit as DrizzleNoteEdit } from "./notes";
import type {
  PatientEncounter as DrizzleEncounter,
  PatientObservation as DrizzleObservation,
} from "./encounters";
import type {
  EncounterClass,
  EncounterSource,
  EncounterStatus,
  ObservationCategory,
  ObservationSource,
  ObservationStatus,
} from "@firstline/shared/visits";

import type {
  CaseDoseRecord as DrizzleCaseDose,
  CaseEventRecord as DrizzleCaseEvent,
  SurgicalCase as DrizzleSurgicalCase,
} from "./anesthesia";
import type {
  EntryStatus as SharedEntryStatus,
  StaffingMode as SharedStaffingMode,
  SurgicalCaseStatus as SharedCaseStatus,
} from "@firstline/shared/anesthesia";

/** Fails to compile unless `T` is assignable to `U`. */
type Extends<T extends U, U> = true;

// Every Drizzle row must satisfy the shared contract. Adding a column is fine;
// removing or retyping one that the shared type declares is not.
export type RxOrderRowSatisfiesContract = Extends<DrizzleRxOrder, SharedRxOrder>;
export type MedOrderRowSatisfiesContract = Extends<DrizzleMedOrder, SharedMedOrder>;

// The fields that carry the patient-facing prescription link must stay present
// and stay strings. Losing these is what silently sent patients a dead link.
type HasLinkFields = Extends<
  DrizzleRxOrder,
  {
    id: string;
    patientRxUrl: string | null;
    pharmacyQrUrl: string | null;
    pharmacyQrCode: string | null;
  }
>;
export type RxOrderRowHasLinkFields = HasLinkFields;

// Delivery + lock state drive the "already sent" / "opened" / "suspicious
// activity" affordances on *both* charts, and mobile reads them over PowerSync.
// Dropping one here would leave the mobile chart rendering a permanently
// un-sent prescription with no error anywhere.
//
// Nothing from `rx_order_access` belongs in this list: the code hash and the
// attempt log are server-only and must never appear in a shared type, since
// anything shared is a candidate for the sync rules.
type HasDeliveryFields = Extends<
  DrizzleRxOrder,
  {
    patientLinkSentAt: Date | null;
    patientLinkOpenedAt: Date | null;
    patientLinkFailedCount: number;
    patientLinkLockState: "ok" | "throttled" | "locked";
  }
>;
export type RxOrderRowHasDeliveryFields = HasDeliveryFields;

// Cancellation drives whether a script can still be sent, dispensed or
// presented. Mobile reads all of it over PowerSync, so dropping one here would
// leave a device showing a withdrawn prescription as live.
type HasCancellationFields = Extends<
  DrizzleRxOrder,
  {
    cancelledAt: Date | null;
    cancelledByRole: "doctor" | "pharmacist" | "patient" | null;
    cancellationReason: string | null;
    cancellationReasonCode: string | null;
  }
>;
export type RxOrderRowHasCancellationFields = HasCancellationFields;

// Notes are read from this schema on web and from PowerSync on mobile, where
// the shape is `NoteBase`. Same reasoning as the medication rows above.
export type NoteRowSatisfiesContract = Extends<DrizzleNote, NoteBase>;
export type NoteEditRowSatisfiesContract = Extends<DrizzleNoteEdit, NoteEditBase>;

// Visits (OpenEMR plan, Phase 4): the enum values in ./encounters must equal the lists in
// @firstline/shared/visits, which the phone and the API validators read. Checked both ways, so
// a value added on one side only fails here.
type Same<A extends B, B extends C, C = A> = [Extends<A, B>, Extends<B, C>];
export type EncounterClassMatches = Same<DrizzleEncounter["class"], EncounterClass>;
export type EncounterStatusMatches = Same<DrizzleEncounter["status"], EncounterStatus>;
export type EncounterSourceMatches = Same<DrizzleEncounter["source"], EncounterSource>;
export type ObservationCategoryMatches = Same<DrizzleObservation["category"], ObservationCategory>;
export type ObservationStatusMatches = Same<DrizzleObservation["status"], ObservationStatus>;
export type ObservationSourceMatches = Same<DrizzleObservation["source"], ObservationSource>;

// The anesthesia record (docs/features/anesthesia/contract.md). The value lists the database
// enforces and the ones `@firstline/shared/anesthesia` declares must be the same lists, both
// ways: a status the server can store and a phone doesn't know would break a screen, and one a
// phone can send that the server can't store would fail the upload. The column-by-column match
// of each row is in lib/anesthesia/rows.ts, which fails `tsc` if a column goes missing.
export type SurgicalCaseStatusMatches = Same<DrizzleSurgicalCase["status"], SharedCaseStatus>;
// Null on a case planned on the case list (My cases contract) until it starts.
export type StaffingModeMatches = Same<DrizzleSurgicalCase["staffingMode"], SharedStaffingMode | null>;
export type CaseEntryStatusMatches = Same<DrizzleCaseEvent["status"], SharedEntryStatus>;
// What a client needs on every entry to show who charted it and whether it still counts.
type HasEntryFields = Extends<
  DrizzleCaseDose,
  {
    id: string;
    caseId: string;
    patientId: string;
    happenedAt: Date;
    enteredAt: Date;
    receivedAt: Date;
    authorId: string | null;
    authorName: string;
    deviceId: string;
    status: SharedEntryStatus;
    replaces: string | null;
    addendum: boolean;
  }
>;
export type CaseDoseRowHasEntryFields = HasEntryFields;

// The anesthesia record, round 2 (docs/features/anesthesia/round-2/contract.md). The draft lists
// are text in the database and lists in shared code: the column's type must be the shared list,
// both ways. The row a phone reads must have every stored field the shared row type names.
import type {
  AnesthesiaRequestDb,
  CaseHandoffDb,
  CaseInfusionStepDb,
  MissionAnesthesiaSettingsDb,
} from "./anesthesiaRound2";
import type {
  CaseHandoff as SharedCaseHandoff,
  CaseInfusionStep as SharedInfusionStep,
  CaseKind as SharedCaseKind,
  EntryBase as SharedEntryBase,
  InfusionStepKind as SharedInfusionStepKind,
  InfusionTotalSource as SharedInfusionTotalSource,
  MissionAnesthesiaSettings as SharedMissionSettings,
  RequestCloseReason as SharedRequestCloseReason,
  RequestReason as SharedRequestReason,
  RequestUrgency as SharedRequestUrgency,
  ShortCaseKind as SharedShortCaseKind,
} from "@firstline/shared/anesthesia";

export type CaseKindMatches = Same<DrizzleSurgicalCase["kind"], SharedCaseKind>;
export type ShortCaseKindMatches = Same<DrizzleSurgicalCase["shortKind"], SharedShortCaseKind | null>;
export type InfusionStepKindMatches = Same<CaseInfusionStepDb["step"], SharedInfusionStepKind>;
export type InfusionTotalSourceMatches = Same<CaseInfusionStepDb["totalSource"], SharedInfusionTotalSource | null>;
export type RequestReasonMatches = Same<AnesthesiaRequestDb["reason"], SharedRequestReason>;
export type RequestUrgencyMatches = Same<AnesthesiaRequestDb["urgency"], SharedRequestUrgency>;
export type RequestCloseReasonMatches = Same<AnesthesiaRequestDb["closeReason"], SharedRequestCloseReason | null>;

/** The table's own fields of a shared entry type: every one must be a stored column of that type. */
type OwnFields<T> = Omit<T, keyof SharedEntryBase>;
export type InfusionStepRowHasItsFields = Extends<CaseInfusionStepDb, OwnFields<SharedInfusionStep>>;
export type HandoffRowHasItsFields = Extends<CaseHandoffDb, OwnFields<SharedCaseHandoff>>;
export type MissionSettingsRowHasItsFields = Extends<MissionAnesthesiaSettingsDb, SharedMissionSettings>;
