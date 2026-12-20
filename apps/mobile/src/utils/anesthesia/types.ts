// apps/mobile/src/utils/anesthesia/types.ts
// Shapes of the anesthesia record prototype (docs/features/anesthesia, Phase 0). Everything here
// lives in local-only tables on the phone; nothing is sent to a server.
//
// The record only stores what a person tapped or typed. Nothing in this folder advises on a
// dose, compares a dose with a limit, or reacts to a reading beyond the entry-time
// "check this value" that the vitals form already has (plan D9, Non-goals).

/** How the case is staffed (plan D3). */
export type StaffingMode = 'provider' | 'surgeon_led' | 'local_only';

export type MonitorKey = 'pulse_oximeter' | 'bp_cuff' | 'ecg' | 'capnography' | 'temperature';

/** A monitor ticked at the start, or the short reason it isn't in use (plan D7). */
export interface MonitorState {
  inUse: boolean;
  reason: string;
}
export type Monitors = Record<MonitorKey, MonitorState>;

export type StepKind =
  | 'anesthesia_start'
  | 'checklist_1'
  | 'induction'
  | 'sedation_start'
  | 'spinal'
  | 'block'
  | 'airway_in'
  | 'checklist_2'
  | 'incision'
  | 'tourniquet_up'
  | 'tourniquet_down'
  | 'surgery_end'
  | 'airway_out'
  | 'checklist_3'
  | 'handover'
  | 'anesthesia_end';

/** What a row in the events table can be: a step, a note, or "Call for help". */
export type EventKind = StepKind | 'note' | 'help_called';

export type PauseKey = 'checklist_1' | 'checklist_2' | 'checklist_3';

export type ReminderKey = 'round_overdue' | 'antibiotic_before_incision';

export type CaseStatus = 'running' | 'signed';

export type StaffRole = 'surgeon' | 'anesthesia_provider' | 'watcher';

export type FluidKind = 'fluid_in' | 'blood_product' | 'blood_loss' | 'urine';

export type EntryStatus = 'final' | 'entered_in_error';

export interface AnesCase {
  id: string;
  patientId: string;
  operation: string;
  staffingMode: StaffingMode;
  technique: string;
  templateKey: string;
  monitors: Monitors;
  /** Steps the person chose to skip (so NEXT moves on). Not entries on the record. */
  skippedSteps: StepKind[];
  /** Mode 2 with the operating surgeon named as the watcher (plan Q4). */
  noSeparateWatcher: boolean;
  status: CaseStatus;
  createdAt: string;
  createdByName: string;
  deviceId: string;
  signedAt: string | null;
  signedByName: string | null;
}

export interface CaseStaff {
  id: string;
  caseId: string;
  /** A user from the directory, or null for a typed name. */
  userId: string | null;
  name: string;
  role: StaffRole;
  fromAt: string;
  untilAt: string | null;
}

/** What every charted entry carries (plan D8). */
export interface EntryBase {
  id: string;
  caseId: string;
  /** When it happened (ISO). */
  happenedAt: string;
  /** When it was typed (ISO). */
  enteredAt: string;
  authorId: string | null;
  authorName: string;
  deviceId: string;
  status: EntryStatus;
  /** Set when the entry was struck through; the entry stays on the record. */
  struckAt: string | null;
  struckByName: string | null;
}

export interface CaseEvent extends EntryBase {
  kind: EventKind;
  detail: string | null;
}

export interface CaseDose extends EntryBase {
  /** Drug as shown: a list name or free text. */
  drug: string;
  /** Key in the drug list when it came from there. */
  drugKey: string | null;
  /** Strength as typed ("0.5%", "50 mg/ml"). Never parsed. */
  strength: string | null;
  dose: number;
  /** Unit as typed. Never converted. */
  unit: string;
  route: string | null;
  /** Mode 2: who called the dose out. */
  calledOutBy: string | null;
  /** Mode 2: the watcher read it back before confirming. */
  readBack: boolean;
  /** A local anesthetic given with epinephrine (the limit check uses that limit). */
  withEpinephrine: boolean;
  /** When the dose was entered as a volume and a strength: the volume, and the mg in each mL. */
  volumeMl: number | null;
  mgPerMl: number | null;
}

export interface CaseFluid extends EntryBase {
  kind: FluidKind;
  label: string | null;
  volumeMl: number;
}

export type RoundNumberKey =
  | 'pulse'
  | 'systolic'
  | 'diastolic'
  | 'spo2'
  | 'etco2'
  | 'respiration'
  | 'temperature';

export type CaseReading = EntryBase &
  Record<RoundNumberKey, number | null> & {
    respondsToVoice: 'yes' | 'no' | null;
  };

export interface CaseChecklist extends EntryBase {
  pause: PauseKey;
  /** Item key → 'done' or the answer chosen. Items not present were left unticked. */
  answers: Record<string, string>;
}

/** Everything charted on one case. */
export interface CaseRecord {
  events: CaseEvent[];
  doses: CaseDose[];
  fluids: CaseFluid[];
  readings: CaseReading[];
  checklists: CaseChecklist[];
}

export const EMPTY_RECORD: CaseRecord = {
  events: [],
  doses: [],
  fluids: [],
  readings: [],
  checklists: [],
};

/** Who is charting, stamped on every entry. */
export interface Author {
  id: string | null;
  name: string;
  deviceId: string;
}
