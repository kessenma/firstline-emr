// packages/shared/src/anesthesia/api.ts
// The server contract of the anesthesia record: the rows the server stores and sends, what a
// client may upload, and small validators (plain TypeScript, no zod, as in visits/api.ts).
// The full contract, with every table and route, is docs/features/anesthesia/contract.md.
//
// All routes live under /api/anesthesia. Writes need the `anesthesia_record` beta feature to be
// on (403 `feature_off` otherwise) and a Doctor account; reads need an approved account that may
// open the patient's chart or is named on the case.
//
//   GET   /api/anesthesia/cases?patientId=            → CasesResponse
//   POST  /api/anesthesia/cases          SurgicalCaseInput   → CaseWriteResponse
//   GET   /api/anesthesia/cases/{id}                   → CaseRecordResponse (the whole record)
//   PATCH /api/anesthesia/cases/{id}     SurgicalCasePatch   → CaseWriteResponse
//   GET   /api/anesthesia/{entries}?caseId=  (assessments: ?patientId=)  → EntriesResponse
//   POST  /api/anesthesia/{entries}      one entry, with its client-made id → EntryWriteResponse
//   PATCH /api/anesthesia/{entries}/{id} EntryPatch (strike only)   → EntryWriteResponse
//   GET   /api/anesthesia/templates | drug-list | limit-table     → the organization's lists
//   POST  /api/anesthesia/templates | drug-list | limit-table     (admins)
//
// {entries} is one of ENTRY_ROUTE_SEGMENTS. There is no DELETE anywhere: nothing is removed.
// Every POST is safe to send twice: the same id again changes nothing and answers the stored
// row with `created: false`.
//
// THE SERVER NEVER WORKS OUT OR RETURNS A DOSE. The limit table route stores which table the
// organization picked (or its own rows) and nothing else; the check runs on the client.
import { LIMIT_CHOICE_NEEDS_A_TABLE, OWN_TABLE_NEEDS_A_ROW } from './limitChoiceSave';
import { readOwnRows, type LimitTableId, type OwnRowDraft } from './localAnestheticLimits';
import { isUnclearNumber, plainNumberHelp, readTypedNumber } from '../visits/typedNumber';
import type { CaseHandoffRow } from './handoffs';
import type { CaseInfusionStepRow } from './infusions';
import type { AnesthesiaRequestRow } from './requests';
import type { CaseKind, ShortCaseKind } from './shortCase';
import type {
  CaseChecklist,
  CaseDose,
  CaseEvent,
  CaseFluid,
  CaseReading,
  EntryStatus,
  FluidKind,
  MonitorKey,
  Monitors,
  PauseKey,
  ReminderKey,
  RoundNumberKey,
  StaffingMode,
  StepKind,
} from './types';

// --- Names ---

/** The server tables of the record. Phones hold the same names once they sync them. */
export const ANESTHESIA_TABLES = {
  CASES: 'surgical_cases',
  STAFF: 'case_staff',
  EVENTS: 'case_events',
  DOSES: 'case_doses',
  FLUIDS: 'case_fluids',
  READINGS: 'case_readings',
  CHECKLIST: 'case_checklist',
  CONTROLLED_DRUGS: 'case_controlled_drugs',
  ASSESSMENTS: 'anesthesia_assessments',
  TEMPLATES: 'case_templates',
  DRUG_LIST: 'drug_list',
  LIMIT_TABLES: 'la_limit_tables',
} as const;

export type AnesthesiaTableName = (typeof ANESTHESIA_TABLES)[keyof typeof ANESTHESIA_TABLES];

/** Every table of the feature, parents before children (the order a restore or an upload needs). */
export const ANESTHESIA_TABLE_ORDER: readonly AnesthesiaTableName[] = [
  'drug_list',
  'case_templates',
  'la_limit_tables',
  'surgical_cases',
  'case_staff',
  'anesthesia_assessments',
  'case_events',
  'case_doses',
  'case_fluids',
  'case_readings',
  'case_checklist',
  'case_controlled_drugs',
];

/** The entry tables, by the last part of their route: /api/anesthesia/{segment}. */
export const ENTRY_ROUTE_SEGMENTS = {
  staff: 'case_staff',
  events: 'case_events',
  doses: 'case_doses',
  fluids: 'case_fluids',
  readings: 'case_readings',
  checklist: 'case_checklist',
  'controlled-drugs': 'case_controlled_drugs',
  assessments: 'anesthesia_assessments',
} as const;

export type EntrySegment = keyof typeof ENTRY_ROUTE_SEGMENTS;
export type EntryTableName = (typeof ENTRY_ROUTE_SEGMENTS)[EntrySegment];

export function isEntrySegment(value: string): value is EntrySegment {
  return Object.prototype.hasOwnProperty.call(ENTRY_ROUTE_SEGMENTS, value);
}

/** The route segment of an entry table: `case_controlled_drugs` → `controlled-drugs`. */
export function entrySegmentFor(table: EntryTableName): EntrySegment {
  const found = (Object.keys(ENTRY_ROUTE_SEGMENTS) as EntrySegment[]).find(
    (s) => ENTRY_ROUTE_SEGMENTS[s] === table,
  );
  return found as EntrySegment;
}

// --- Value lists the database also holds (checked in db/schema/shared-types.contract.ts) ---

export const STAFFING_MODE_VALUES = ['provider', 'surgeon_led', 'local_only'] as const satisfies readonly StaffingMode[];

/** `planned` and `recovery` are for the Before and After screens; the phone prototype uses the other two. */
export const SURGICAL_CASE_STATUSES = ['planned', 'running', 'recovery', 'signed'] as const;
export type SurgicalCaseStatus = (typeof SURGICAL_CASE_STATUSES)[number];

export const ENTRY_STATUSES = ['final', 'entered_in_error'] as const satisfies readonly EntryStatus[];

/** Who can be on a case. The prototype uses the first three. */
export const CASE_STAFF_ROLES = ['surgeon', 'anesthesia_provider', 'watcher', 'supervisor', 'nurse'] as const;
export type CaseStaffRole = (typeof CASE_STAFF_ROLES)[number];

/** What kind of anesthesia provider someone is (plan D11, F5). */
export const PROVIDER_TYPES = [
  'anesthesiologist',
  'nurse_anesthetist',
  'anesthetic_officer',
  'other_doctor',
  'surgeon',
] as const;
export type ProviderType = (typeof PROVIDER_TYPES)[number];

export const FLUID_KIND_VALUES = ['fluid_in', 'blood_product', 'blood_loss', 'urine'] as const satisfies readonly FluidKind[];
export const PAUSE_KEYS = ['checklist_1', 'checklist_2', 'checklist_3'] as const satisfies readonly PauseKey[];
export const MONITOR_KEYS = ['pulse_oximeter', 'bp_cuff', 'ecg', 'capnography', 'temperature'] as const satisfies readonly MonitorKey[];
export const ROUND_NUMBER_KEYS = ['pulse', 'systolic', 'diastolic', 'spo2', 'etco2', 'respiration', 'temperature'] as const satisfies readonly RoundNumberKey[];
export const LIMIT_TABLE_IDS = ['load_calc', 'statpearls', 'own'] as const satisfies readonly LimitTableId[];

/**
 * Events the SERVER writes when the charting user or device of a case changes (plan D2).
 * Clients never upload these kinds; they arrive through sync.
 */
export const CHARTING_HANDOVER = 'charting_handover';
export const CHARTING_TAKEN_OVER = 'charting_taken_over';
export const CHARTING_EVENT_KINDS: readonly string[] = [CHARTING_HANDOVER, CHARTING_TAKEN_OVER];

/**
 * Steps a second phone on the case may add without becoming the charting device (plan D2: the
 * surgeon taps incision, tourniquet, closure).
 */
export const SURGICAL_STEP_KINDS: readonly StepKind[] = ['incision', 'tourniquet_up', 'tourniquet_down', 'surgery_end'];

/**
 * LOINC code and UCUM unit of each number of a round (plan D10): the same codes and units as
 * `patient_observations`, so a later FHIR mapping stays possible. Temperature is in °C.
 */
export const ROUND_READING_CODES: Readonly<Record<RoundNumberKey, { code: string; display: string; unit: string }>> = {
  pulse: { code: '8867-4', display: 'Heart rate', unit: '/min' },
  systolic: { code: '8480-6', display: 'Systolic blood pressure', unit: 'mm[Hg]' },
  diastolic: { code: '8462-4', display: 'Diastolic blood pressure', unit: 'mm[Hg]' },
  spo2: { code: '59408-5', display: 'Oxygen saturation in Arterial blood by Pulse oximetry', unit: '%' },
  etco2: { code: '19891-1', display: 'Carbon dioxide [Partial pressure] in Exhaled gas --at end expiration', unit: 'mm[Hg]' },
  respiration: { code: '9279-1', display: 'Respiratory rate', unit: '/min' },
  temperature: { code: '8310-5', display: 'Body temperature', unit: 'Cel' },
};

export const ANESTHESIA_LIMITS = {
  shortMax: 255,
  textMax: 4000,
  deviceMax: 128,
  kindMax: 40,
  listMax: 100,
  /** One GET of a case's entries never answers more rows than this per table. */
  rowsMax: 5000,
} as const;

// --- Rows as the server sends them (camelCase, ISO timestamps) ---

/** What the server adds to every entry row. */
export interface ServerEntryFields {
  patientId: string;
  /** When the server first stored the row. Compare with `enteredAt` to see a wrong phone clock. */
  receivedAt: string;
  updatedAt: string;
  /** The account that struck the entry, when it has one. */
  struckById: string | null;
  /** The entry this one corrects (same table, same case). The corrected one is entered_in_error. */
  replaces: string | null;
  /** Entered after the case was signed. */
  addendum: boolean;
  /** The signed-in account that sent the row, when it is not the author. */
  uploadedById: string | null;
}

export interface SurgicalCaseRow {
  id: string;
  patientId: string;
  /** The visit this operation belongs to, when one was chosen. Never made by the server. */
  encounterId: string | null;
  missionId: string | null;
  hospital: string | null;
  operation: string;
  /**
   * Null on a case planned on the case list (docs/features/my-cases/contract.md) until it
   * starts. POST /cases still requires it.
   */
  staffingMode: StaffingMode | null;
  technique: string;
  templateKey: string;
  /** Null like staffingMode on a planned case. */
  monitors: Monitors | null;
  skippedSteps: StepKind[];
  noSeparateWatcher: boolean;
  status: SurgicalCaseStatus;
  /** Who is charting now, and on which device (plan D2). All null before anyone charts. */
  chartingUserId: string | null;
  chartingUserName: string | null;
  chartingDeviceId: string | null;
  chartingSince: string | null;
  createdAt: string;
  createdById: string | null;
  createdByName: string;
  deviceId: string;
  signedAt: string | null;
  signedById: string | null;
  signedByName: string | null;
  receivedAt: string;
  updatedAt: string;
  /**
   * Round 2: an operation or a short case, and what a short case was for. The routes always
   * send both. Read them with `caseKindOf` and `shortCaseKindOf` (shortCase.ts): a row without
   * them is an operation.
   */
  kind?: CaseKind;
  shortKind?: ShortCaseKind | null;
}

export interface CaseStaffRow {
  id: string;
  caseId: string;
  patientId: string;
  /** An account, or null for a typed name. */
  userId: string | null;
  name: string;
  role: CaseStaffRole;
  providerType: ProviderType | null;
  fromAt: string;
  untilAt: string | null;
  createdAt: string;
  authorId: string | null;
  authorName: string;
  deviceId: string;
  status: EntryStatus;
  struckAt: string | null;
  struckById: string | null;
  struckByName: string | null;
  uploadedById: string | null;
  receivedAt: string;
  updatedAt: string;
}

/** `kind` is text: a step, `note`, `help_called`, or one of CHARTING_EVENT_KINDS. */
export type CaseEventRow = Omit<CaseEvent, 'kind'> & { kind: string } & ServerEntryFields;
export type CaseDoseRow = CaseDose & ServerEntryFields;
export type CaseFluidRow = CaseFluid & ServerEntryFields;
export type CaseReadingRow = CaseReading & ServerEntryFields;
export type CaseChecklistRow = CaseChecklist & ServerEntryFields;

/** The controlled-drug log of a case (plan D18). The amount given is added up from the doses. */
export interface CaseControlledDrugRow extends ServerEntryFields {
  id: string;
  caseId: string;
  happenedAt: string;
  enteredAt: string;
  authorId: string | null;
  authorName: string;
  deviceId: string;
  status: EntryStatus;
  struckAt: string | null;
  struckByName: string | null;
  drug: string;
  drugKey: string | null;
  drawnUp: number | null;
  wasted: number | null;
  /** Unit as typed. Never converted. */
  unit: string;
  witnessUserId: string | null;
  witnessName: string | null;
}

/** The assessment before (plan, Before). `caseId` is null until a case is opened for it. */
export interface AnesthesiaAssessmentRow extends Omit<ServerEntryFields, 'addendum'> {
  id: string;
  caseId: string | null;
  /** When the patient was assessed. */
  happenedAt: string;
  enteredAt: string;
  authorId: string | null;
  authorName: string;
  deviceId: string;
  status: EntryStatus;
  struckAt: string | null;
  struckByName: string | null;
  /** 1 to 6, or null when not given. */
  asaClass: number | null;
  asaEmergency: boolean;
  /** Airway findings as the screen keeps them (item → answer). */
  airway: Record<string, unknown>;
  lastSolidsAt: string | null;
  lastClearFluidsAt: string | null;
  /** History as plus/minus items (item → answer). */
  history: Record<string, unknown>;
  plan: string | null;
  consentNoted: boolean;
  ready: boolean;
  note: string | null;
}

export interface CaseTemplateRow {
  id: string;
  key: string;
  name: string;
  technique: string | null;
  steps: StepKind[];
  drugButtons: string[];
  reminders: ReminderKey[];
  active: boolean;
  position: number;
  updatedById: string | null;
  updatedByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DrugListRow {
  id: string;
  key: string;
  name: string;
  /** Strengths stocked, as typed ("0.5%", "50 mg/ml"). Never parsed. */
  strengths: string[];
  unit: string;
  route: string;
  /** For colour on screen. */
  drugClass: string | null;
  /** Counts for the controlled-drug log (plan D18). */
  controlled: boolean;
  /** Counts for the "antibiotic before incision" reminder. */
  antibiotic: boolean;
  active: boolean;
  position: number;
  updatedById: string | null;
  updatedByName: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * One choice of limit table (plan D22). Every choice is a new row; the newest `pickedAt` is the
 * one in use. `tableId` null means the check is off. The server stores the choice and never the
 * published numbers: those stay in localAnestheticLimits.ts.
 */
export interface LimitTableChoiceRow {
  id: string;
  tableId: LimitTableId | null;
  /** The organization's own rows, as typed. Used only when `tableId` is `own`. */
  ownRows: OwnRowDraft[];
  pickedById: string | null;
  pickedByName: string | null;
  pickedAt: string;
}

/** Entry rows by table name. */
export interface EntryRowByTable {
  case_staff: CaseStaffRow;
  case_events: CaseEventRow;
  case_doses: CaseDoseRow;
  case_fluids: CaseFluidRow;
  case_readings: CaseReadingRow;
  case_checklist: CaseChecklistRow;
  case_controlled_drugs: CaseControlledDrugRow;
  anesthesia_assessments: AnesthesiaAssessmentRow;
}

// --- Responses ---

export interface CasesResponse {
  cases: SurgicalCaseRow[];
}

export interface CaseWriteResponse {
  case: SurgicalCaseRow;
  /** False when the id was already stored and nothing changed. */
  created?: boolean;
}

/** Everything on one case, for the web's timeline, page and summary. */
export interface CaseRecordResponse {
  case: SurgicalCaseRow;
  staff: CaseStaffRow[];
  events: CaseEventRow[];
  doses: CaseDoseRow[];
  fluids: CaseFluidRow[];
  readings: CaseReadingRow[];
  checklists: CaseChecklistRow[];
  controlledDrugs: CaseControlledDrugRow[];
  assessments: AnesthesiaAssessmentRow[];
  /**
   * Round 2 (docs/features/anesthesia/round-2/contract.md): the case's drip entries and
   * handoffs, struck ones included. The route always sends both; optional so a record built
   * from first-round rows still type-checks.
   */
  infusionSteps?: CaseInfusionStepRow[];
  handoffs?: CaseHandoffRow[];
}

export interface EntriesResponse<T = EntryRowByTable[EntryTableName]> {
  entries: T[];
}

export interface EntryWriteResponse<T = EntryRowByTable[EntryTableName]> {
  entry: T;
  created?: boolean;
}

export interface TemplatesResponse {
  /** The organization's rows. Empty means: use the built-in starters (TEMPLATES in catalog.ts). */
  templates: CaseTemplateRow[];
}

export interface DrugListResponse {
  /** The organization's rows. Empty means: use the built-in list (DRUG_LIST in catalog.ts). */
  drugs: DrugListRow[];
}

export interface LimitTableResponse {
  /** The choice in use, or null when nobody has chosen (the check is then off). */
  current: LimitTableChoiceRow | null;
}

/** Why a write was refused. Sent as `code` beside `error`. */
export type AnesthesiaErrorCode =
  | 'feature_off' // 403: the beta feature is off
  | 'not_allowed' // 403: this account may read but not write
  | 'not_found' // 404: no such case, entry or patient, or no access to it
  | 'invalid' // 400
  | 'id_conflict' // 409: the id belongs to another case or patient
  | 'case_signed' // 409: a signed case takes addenda only
  | 'append_only' // 409: an entry can't be changed, only struck
  | 'already_replaced' // 409: another entry already corrects that one
  | 'status_order' // 409: a case never goes back to an earlier status
  // Round 2 (docs/features/anesthesia/round-2/contract.md, Errors)
  | 'request_open' // 409: the patient already has an open request
  | 'request_closed' // 409: the request is closed
  | 'already_taken' // 409: someone else holds the request
  | 'lists_switch_off' // 403: a lead saved a list while the admin's switch is off
  | 'changed_meanwhile'; // 409: a list row was changed since it was read

export interface AnesthesiaErrorBody {
  error: string;
  code: AnesthesiaErrorCode;
  details?: string[];
  /** With `request_open` and `already_taken`: the request as it stands. */
  request?: AnesthesiaRequestRow;
  /** With `changed_meanwhile`: who changed the row since it was read, and when. */
  changedByName?: string | null;
  changedAt?: string;
}

// --- Inputs ---

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; errors: string[] };

export interface SurgicalCaseInput {
  id: string;
  patientId: string;
  encounterId: string | null;
  missionId: string | null;
  hospital: string | null;
  operation: string;
  staffingMode: StaffingMode;
  technique: string;
  templateKey: string;
  monitors: Monitors;
  skippedSteps: StepKind[];
  noSeparateWatcher: boolean;
  /** `planned` or `running`. Defaults to running, as the phone starts a case. */
  status: 'planned' | 'running';
  /** When the case was made on the device (ISO). */
  createdAt: string;
  createdByName: string | null;
  deviceId: string;
}

/** What may change on a case. Everything else is fixed once the case exists. */
export interface SurgicalCasePatch {
  skippedSteps?: StepKind[];
  /** Forward only: planned → running → recovery → signed. */
  status?: SurgicalCaseStatus;
  /** With status `signed`: when it was signed on the device, and the signer's name as shown. */
  signedAt?: string;
  signedByName?: string | null;
  /** A handover or take-over of charting: who charts from `chartingSince` on, and where. */
  chartingUserId?: string | null;
  chartingUserName?: string;
  chartingDeviceId?: string;
  chartingSince?: string;
  /** The device sending this change. Needed for a charting change. */
  deviceId?: string;
  encounterId?: string | null;
}

/** What every uploaded entry carries (plan D8). */
export interface EntryInputBase {
  id: string;
  caseId: string;
  happenedAt: string;
  enteredAt: string;
  /** The account that charted it on the device. Left out: the signed-in account. */
  authorId: string | null;
  authorName: string | null;
  deviceId: string;
  /** `entered_in_error` only when the entry was struck before it ever reached the server. */
  status: EntryStatus;
  struckAt: string | null;
  struckByName: string | null;
  replaces: string | null;
  addendum: boolean;
}

export interface CaseEventInput extends EntryInputBase {
  kind: string;
  detail: string | null;
}

export interface CaseDoseInput extends EntryInputBase {
  drug: string;
  drugKey: string | null;
  strength: string | null;
  dose: number;
  unit: string;
  route: string | null;
  calledOutBy: string | null;
  readBack: boolean;
  withEpinephrine: boolean;
  volumeMl: number | null;
  mgPerMl: number | null;
}

export interface CaseFluidInput extends EntryInputBase {
  kind: FluidKind;
  label: string | null;
  volumeMl: number;
}

export type CaseReadingInput = EntryInputBase &
  Record<RoundNumberKey, number | null> & { respondsToVoice: 'yes' | 'no' | null };

export interface CaseChecklistInput extends EntryInputBase {
  pause: PauseKey;
  answers: Record<string, string>;
}

export interface CaseControlledDrugInput extends EntryInputBase {
  drug: string;
  drugKey: string | null;
  drawnUp: number | null;
  wasted: number | null;
  unit: string;
  witnessUserId: string | null;
  witnessName: string | null;
}

export interface CaseStaffInput {
  id: string;
  caseId: string;
  userId: string | null;
  name: string;
  role: CaseStaffRole;
  providerType: ProviderType | null;
  fromAt: string;
  untilAt: string | null;
  createdAt: string;
  authorId: string | null;
  authorName: string | null;
  deviceId: string;
}

export interface AssessmentInput extends Omit<EntryInputBase, 'caseId' | 'addendum'> {
  patientId: string;
  caseId: string | null;
  asaClass: number | null;
  asaEmergency: boolean;
  airway: Record<string, unknown>;
  lastSolidsAt: string | null;
  lastClearFluidsAt: string | null;
  history: Record<string, unknown>;
  plan: string | null;
  consentNoted: boolean;
  ready: boolean;
  note: string | null;
}

export interface EntryInputByTable {
  case_staff: CaseStaffInput;
  case_events: CaseEventInput;
  case_doses: CaseDoseInput;
  case_fluids: CaseFluidInput;
  case_readings: CaseReadingInput;
  case_checklist: CaseChecklistInput;
  case_controlled_drugs: CaseControlledDrugInput;
  anesthesia_assessments: AssessmentInput;
}

/**
 * The only change an entry takes after it is stored: a strike (plan D8). A staff row also takes
 * its end time once (`untilAt`), which is how a handover closes it.
 */
export interface EntryPatch {
  status?: 'entered_in_error';
  struckAt?: string;
  struckByName?: string | null;
  untilAt?: string;
}

export interface CaseTemplateInput {
  id: string | null;
  key: string;
  name: string;
  technique: string | null;
  steps: StepKind[];
  drugButtons: string[];
  reminders: ReminderKey[];
  active: boolean;
  position: number;
  /**
   * The row's `updatedAt` as the editor read it. Sent: the save is refused (409
   * `changed_meanwhile`) when the stored row was changed since. Left out: saved as before.
   */
  basedOnUpdatedAt?: string;
}

export interface DrugListInput {
  id: string | null;
  key: string;
  name: string;
  strengths: string[];
  unit: string;
  route: string;
  drugClass: string | null;
  controlled: boolean;
  antibiotic: boolean;
  active: boolean;
  position: number;
  /** As on a template: the row's `updatedAt` as the editor read it. */
  basedOnUpdatedAt?: string;
}

export interface LimitTableChoiceInput {
  id: string | null;
  tableId: LimitTableId | null;
  ownRows: OwnRowDraft[];
}

// --- Reading a request body ---

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEY = /^[a-z0-9][a-z0-9_]*$/;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}

type Body = Record<string, unknown>;

/**
 * A request body with camelCase keys. A phone row arrives with the column names of its local
 * table (`happened_at`), a web form with camelCase: both read the same.
 */
export function camelKeys(body: unknown): Body | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const out: Body = {};
  for (const [k, v] of Object.entries(body as Body)) {
    out[k.replace(/_([a-z0-9])/g, (_m, c: string) => c.toUpperCase())] = v;
  }
  return out;
}

const has = (b: Body, k: string) => Object.prototype.hasOwnProperty.call(b, k) && b[k] !== undefined;

function text(v: unknown, max: number): string | null {
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t === '' ? null : t.slice(0, max);
}

/** An ISO timestamp, normalised, or null. SQLite's space-separated form is read too. */
function isoTime(v: unknown): string | null {
  if (typeof v !== 'string' || v.trim() === '') return null;
  const s = v.trim().replace(/^(\d{4}-\d{2}-\d{2}) (\d{2}:)/, '$1T$2');
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

/** A phone sends booleans as 0/1. */
function bool(v: unknown): boolean | null {
  if (v === true || v === 1 || v === '1' || v === 'true') return true;
  if (v === false || v === 0 || v === '0' || v === 'false') return false;
  return null;
}

function num(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string' || v.trim() === '') return null;
  const n = Number(v.trim());
  return Number.isFinite(n) ? n : null;
}

/** A JSON column: the value itself, or the JSON text a phone stores. Undefined when unreadable. */
function json(v: unknown): unknown {
  if (typeof v !== 'string') return v;
  if (v.trim() === '') return null;
  try {
    return JSON.parse(v) as unknown;
  } catch {
    return undefined;
  }
}

function plainObject(v: unknown): Record<string, unknown> | null {
  const j = json(v);
  return j && typeof j === 'object' && !Array.isArray(j) ? (j as Record<string, unknown>) : null;
}

function stringList(v: unknown, max: number, itemMax: number): string[] | null {
  const j = json(v);
  if (j === null || j === undefined) return [];
  if (!Array.isArray(j) || j.length > max) return null;
  const out: string[] = [];
  for (const item of j) {
    const t = text(item, itemMax);
    if (t === null) return null;
    out.push(t);
  }
  return out;
}

function optionalUuid(b: Body, key: string, errors: string[]): string | null {
  if (!has(b, key) || b[key] === null || b[key] === '') return null;
  if (isUuid(b[key])) return (b[key] as string).toLowerCase();
  errors.push(`${key} must be a uuid.`);
  return null;
}

function requiredUuid(b: Body, key: string, errors: string[]): string {
  if (isUuid(b[key])) return (b[key] as string).toLowerCase();
  errors.push(`${key} must be a uuid.`);
  return '';
}

function requiredTime(b: Body, key: string, errors: string[]): string {
  const t = isoTime(b[key]);
  if (t === null) errors.push(`${key} must be a date and time.`);
  return t ?? '';
}

function optionalTime(b: Body, key: string, errors: string[]): string | null {
  if (!has(b, key) || b[key] === null || b[key] === '') return null;
  const t = isoTime(b[key]);
  if (t === null) errors.push(`${key} must be a date and time.`);
  return t;
}

function requiredText(b: Body, key: string, max: number, errors: string[]): string {
  const t = text(b[key], max);
  if (t === null) errors.push(`${key} is needed.`);
  return t ?? '';
}

function optionalNumber(b: Body, key: string, errors: string[], min = 0): number | null {
  if (!has(b, key) || b[key] === null || b[key] === '') return null;
  const n = num(b[key]);
  if (n === null || n < min) {
    errors.push(`${key} must be a number${min === 0 ? ' of 0 or more' : ''}.`);
    return null;
  }
  return n;
}

function optionalBool(b: Body, key: string, errors: string[]): boolean {
  if (!has(b, key) || b[key] === null) return false;
  const v = bool(b[key]);
  if (v === null) errors.push(`${key} must be true or false.`);
  return v ?? false;
}

function oneOf<T extends string>(b: Body, key: string, values: readonly T[], errors: string[]): T {
  const v = b[key];
  if (typeof v === 'string' && (values as readonly string[]).includes(v)) return v as T;
  errors.push(`${key} must be one of: ${values.join(', ')}.`);
  return values[0];
}

/**
 * The monitors of a case as POST /cases checks them: every monitor answered (in use or not), a
 * reason kept only for one not in use. The start of a case from the My cases list checks them the
 * same way (validateStartInput in my-cases/api.ts), so both store the same shape.
 */
export function validateMonitors(v: unknown): ValidationResult<Monitors> {
  const errors: string[] = [];
  const value = monitorsFrom(v, errors);
  return done(value, errors);
}

function monitorsFrom(v: unknown, errors: string[]): Monitors {
  const raw = plainObject(v) ?? {};
  const out = {} as Monitors;
  for (const key of MONITOR_KEYS) {
    const state = raw[key] as { inUse?: unknown; reason?: unknown } | undefined;
    const inUse = state && typeof state === 'object' ? bool(state.inUse) : null;
    if (inUse === null) {
      errors.push(`monitors.${key}: say whether it is in use.`);
      out[key] = { inUse: false, reason: '' };
      continue;
    }
    out[key] = { inUse, reason: inUse ? '' : (text(state?.reason, ANESTHESIA_LIMITS.shortMax) ?? '') };
  }
  return out;
}

function stepList(v: unknown, key: string, errors: string[]): StepKind[] {
  const list = stringList(v, ANESTHESIA_LIMITS.listMax, ANESTHESIA_LIMITS.kindMax);
  if (list === null || list.some((s) => !KEY.test(s))) {
    errors.push(`${key} must be a list of steps.`);
    return [];
  }
  return list as StepKind[];
}

const done = <T>(value: T, errors: string[]): ValidationResult<T> =>
  errors.length > 0 ? { ok: false, errors } : { ok: true, value };

const NOT_AN_OBJECT: ValidationResult<never> = { ok: false, errors: ['Send the fields as a JSON object.'] };

export function validateCaseInput(body: unknown): ValidationResult<SurgicalCaseInput> {
  const b = camelKeys(body);
  if (!b) return NOT_AN_OBJECT;
  const errors: string[] = [];
  const status = has(b, 'status') ? oneOf(b, 'status', ['planned', 'running'] as const, errors) : 'running';
  const value: SurgicalCaseInput = {
    id: requiredUuid(b, 'id', errors),
    patientId: requiredUuid(b, 'patientId', errors),
    encounterId: optionalUuid(b, 'encounterId', errors),
    missionId: optionalUuid(b, 'missionId', errors),
    hospital: text(b.hospital, ANESTHESIA_LIMITS.shortMax),
    operation: requiredText(b, 'operation', ANESTHESIA_LIMITS.shortMax, errors),
    staffingMode: oneOf(b, 'staffingMode', STAFFING_MODE_VALUES, errors),
    technique: text(b.technique, ANESTHESIA_LIMITS.shortMax) ?? '',
    templateKey: text(b.templateKey, ANESTHESIA_LIMITS.kindMax) ?? '',
    monitors: monitorsFrom(b.monitors, errors),
    skippedSteps: stepList(b.skippedSteps, 'skippedSteps', errors),
    noSeparateWatcher: optionalBool(b, 'noSeparateWatcher', errors),
    status,
    createdAt: requiredTime(b, 'createdAt', errors),
    createdByName: text(b.createdByName, ANESTHESIA_LIMITS.shortMax),
    deviceId: requiredText(b, 'deviceId', ANESTHESIA_LIMITS.deviceMax, errors),
  };
  return done(value, errors);
}

/** The fields of a case a PATCH may carry. Any other field is refused, so nothing changes quietly. */
const CASE_PATCH_FIELDS = [
  'skippedSteps',
  'status',
  'signedAt',
  'signedByName',
  'chartingUserId',
  'chartingUserName',
  'chartingDeviceId',
  'chartingSince',
  'deviceId',
  'encounterId',
] as const;

/** Fields a phone's PATCH carries along that the server sets itself and ignores. */
const IGNORED_PATCH_FIELDS = ['id', 'updatedAt', 'signedById', 'receivedAt'];

export function validateCasePatch(body: unknown): ValidationResult<SurgicalCasePatch> {
  const b = camelKeys(body);
  if (!b) return NOT_AN_OBJECT;
  const errors: string[] = [];
  const unknown = Object.keys(b).filter(
    (k) => !(CASE_PATCH_FIELDS as readonly string[]).includes(k) && !IGNORED_PATCH_FIELDS.includes(k),
  );
  if (unknown.length > 0) errors.push(`These fields of a case can't be changed: ${unknown.sort().join(', ')}.`);
  const value: SurgicalCasePatch = {};
  if (has(b, 'skippedSteps')) value.skippedSteps = stepList(b.skippedSteps, 'skippedSteps', errors);
  if (has(b, 'status')) value.status = oneOf(b, 'status', SURGICAL_CASE_STATUSES, errors);
  if (has(b, 'signedAt') && b.signedAt !== null) value.signedAt = requiredTime(b, 'signedAt', errors);
  if (has(b, 'signedByName')) value.signedByName = text(b.signedByName, ANESTHESIA_LIMITS.shortMax);
  if (value.status === 'signed' && !value.signedAt) errors.push('signedAt is needed to sign a case.');
  if (has(b, 'chartingUserId')) value.chartingUserId = optionalUuid(b, 'chartingUserId', errors);
  if (has(b, 'chartingUserName')) {
    value.chartingUserName = requiredText(b, 'chartingUserName', ANESTHESIA_LIMITS.shortMax, errors);
  }
  if (has(b, 'chartingDeviceId')) {
    value.chartingDeviceId = requiredText(b, 'chartingDeviceId', ANESTHESIA_LIMITS.deviceMax, errors);
  }
  if (has(b, 'chartingSince')) value.chartingSince = requiredTime(b, 'chartingSince', errors);
  if (has(b, 'deviceId')) value.deviceId = requiredText(b, 'deviceId', ANESTHESIA_LIMITS.deviceMax, errors);
  if (has(b, 'encounterId')) value.encounterId = optionalUuid(b, 'encounterId', errors);
  const charting = value.chartingUserId !== undefined || value.chartingUserName !== undefined || value.chartingDeviceId !== undefined;
  if (charting && !value.chartingSince) errors.push('chartingSince is needed when the charting user or device changes.');
  return done(value, errors);
}

/** Does this patch change who is charting? */
export function patchChangesCharting(patch: SurgicalCasePatch): boolean {
  return patch.chartingSince !== undefined;
}

function entryBase(b: Body, errors: string[], needsCase = true): EntryInputBase {
  const status = has(b, 'status') && b.status !== null ? oneOf(b, 'status', ENTRY_STATUSES, errors) : 'final';
  const struckAt = optionalTime(b, 'struckAt', errors);
  if (status === 'entered_in_error' && !struckAt) errors.push('struckAt is needed for a struck entry.');
  return {
    id: requiredUuid(b, 'id', errors),
    caseId: needsCase ? requiredUuid(b, 'caseId', errors) : '',
    happenedAt: requiredTime(b, 'happenedAt', errors),
    enteredAt: requiredTime(b, 'enteredAt', errors),
    authorId: optionalUuid(b, 'authorId', errors),
    authorName: text(b.authorName, ANESTHESIA_LIMITS.shortMax),
    deviceId: requiredText(b, 'deviceId', ANESTHESIA_LIMITS.deviceMax, errors),
    status,
    struckAt: status === 'entered_in_error' ? struckAt : null,
    struckByName: status === 'entered_in_error' ? text(b.struckByName, ANESTHESIA_LIMITS.shortMax) : null,
    replaces: optionalUuid(b, 'replaces', errors),
    addendum: optionalBool(b, 'addendum', errors),
  };
}

/**
 * The fields every charted entry carries, read from a body whose keys are already camelCase.
 * For the entry tables that are checked outside this file (round 2: serverEntries.ts).
 */
export function readEntryBase(body: Record<string, unknown>, errors: string[]): EntryInputBase {
  return entryBase(body, errors);
}

function validateEvent(b: Body, errors: string[]): CaseEventInput {
  const base = entryBase(b, errors);
  const kind = text(b.kind, ANESTHESIA_LIMITS.kindMax) ?? '';
  if (!KEY.test(kind)) errors.push('kind is needed (lower-case letters, digits and _).');
  if (CHARTING_EVENT_KINDS.includes(kind)) errors.push('The server writes charting events itself; change the case instead.');
  return { ...base, kind, detail: text(b.detail, ANESTHESIA_LIMITS.textMax) };
}

function validateDose(b: Body, errors: string[]): CaseDoseInput {
  const base = entryBase(b, errors);
  const dose = num(b.dose);
  if (dose === null || dose <= 0) errors.push('dose must be a number above 0.');
  return {
    ...base,
    drug: requiredText(b, 'drug', ANESTHESIA_LIMITS.shortMax, errors),
    drugKey: text(b.drugKey, ANESTHESIA_LIMITS.kindMax),
    strength: text(b.strength, ANESTHESIA_LIMITS.shortMax),
    dose: dose ?? 0,
    unit: requiredText(b, 'unit', 32, errors),
    route: text(b.route, 64),
    calledOutBy: text(b.calledOutBy, ANESTHESIA_LIMITS.shortMax),
    readBack: optionalBool(b, 'readBack', errors),
    withEpinephrine: optionalBool(b, 'withEpinephrine', errors),
    volumeMl: optionalNumber(b, 'volumeMl', errors),
    mgPerMl: optionalNumber(b, 'mgPerMl', errors),
  };
}

function validateFluid(b: Body, errors: string[]): CaseFluidInput {
  const base = entryBase(b, errors);
  const volumeMl = num(b.volumeMl);
  if (volumeMl === null || volumeMl <= 0) errors.push('volumeMl must be a number above 0.');
  return {
    ...base,
    kind: oneOf(b, 'kind', FLUID_KIND_VALUES, errors),
    label: text(b.label, ANESTHESIA_LIMITS.shortMax),
    volumeMl: volumeMl ?? 0,
  };
}

function validateReading(b: Body, errors: string[]): CaseReadingInput {
  const base = entryBase(b, errors);
  const numbers = {} as Record<RoundNumberKey, number | null>;
  for (const key of ROUND_NUMBER_KEYS) numbers[key] = optionalNumber(b, key, errors);
  const voice = b.respondsToVoice === 'yes' ? 'yes' : b.respondsToVoice === 'no' ? 'no' : null;
  if (has(b, 'respondsToVoice') && b.respondsToVoice !== null && b.respondsToVoice !== '' && voice === null) {
    errors.push('respondsToVoice must be yes or no.');
  }
  if (voice === null && ROUND_NUMBER_KEYS.every((k) => numbers[k] === null)) {
    errors.push('A round needs at least one reading.');
  }
  return { ...base, ...numbers, respondsToVoice: voice };
}

function validateChecklist(b: Body, errors: string[]): CaseChecklistInput {
  const base = entryBase(b, errors);
  const raw = plainObject(b.answers);
  const answers: Record<string, string> = {};
  if (has(b, 'answers') && b.answers !== null && raw === null) errors.push('answers must be an object.');
  for (const [k, v] of Object.entries(raw ?? {})) {
    const t = text(v, ANESTHESIA_LIMITS.shortMax);
    if (t !== null && Object.keys(answers).length < ANESTHESIA_LIMITS.listMax) {
      answers[k.slice(0, ANESTHESIA_LIMITS.kindMax)] = t;
    }
  }
  return { ...base, pause: oneOf(b, 'pause', PAUSE_KEYS, errors), answers };
}

function validateControlledDrug(b: Body, errors: string[]): CaseControlledDrugInput {
  const base = entryBase(b, errors);
  const value: CaseControlledDrugInput = {
    ...base,
    drug: requiredText(b, 'drug', ANESTHESIA_LIMITS.shortMax, errors),
    drugKey: text(b.drugKey, ANESTHESIA_LIMITS.kindMax),
    drawnUp: optionalNumber(b, 'drawnUp', errors),
    wasted: optionalNumber(b, 'wasted', errors),
    unit: requiredText(b, 'unit', 32, errors),
    witnessUserId: optionalUuid(b, 'witnessUserId', errors),
    witnessName: text(b.witnessName, ANESTHESIA_LIMITS.shortMax),
  };
  if (value.drawnUp === null && value.wasted === null) errors.push('Give the amount drawn up or the amount wasted.');
  return value;
}

function validateStaff(b: Body, errors: string[]): CaseStaffInput {
  const fromAt = requiredTime(b, 'fromAt', errors);
  return {
    id: requiredUuid(b, 'id', errors),
    caseId: requiredUuid(b, 'caseId', errors),
    userId: optionalUuid(b, 'userId', errors),
    name: requiredText(b, 'name', ANESTHESIA_LIMITS.shortMax, errors),
    role: oneOf(b, 'role', CASE_STAFF_ROLES, errors),
    providerType:
      has(b, 'providerType') && b.providerType !== null && b.providerType !== ''
        ? oneOf(b, 'providerType', PROVIDER_TYPES, errors)
        : null,
    fromAt,
    untilAt: optionalTime(b, 'untilAt', errors),
    createdAt: optionalTime(b, 'createdAt', errors) ?? fromAt,
    authorId: optionalUuid(b, 'authorId', errors),
    authorName: text(b.authorName, ANESTHESIA_LIMITS.shortMax),
    deviceId: text(b.deviceId, ANESTHESIA_LIMITS.deviceMax) ?? 'unknown-device',
  };
}

function validateAssessment(b: Body, errors: string[]): AssessmentInput {
  // An assessment may come before its case: caseId is optional here.
  const { caseId: _caseId, addendum: _addendum, ...base } = entryBase(b, errors, false);
  const asaClass = optionalNumber(b, 'asaClass', errors);
  if (asaClass !== null && (!Number.isInteger(asaClass) || asaClass < 1 || asaClass > 6)) {
    errors.push('asaClass must be a whole number from 1 to 6.');
  }
  return {
    ...base,
    patientId: requiredUuid(b, 'patientId', errors),
    caseId: optionalUuid(b, 'caseId', errors),
    asaClass,
    asaEmergency: optionalBool(b, 'asaEmergency', errors),
    airway: plainObject(b.airway) ?? {},
    lastSolidsAt: optionalTime(b, 'lastSolidsAt', errors),
    lastClearFluidsAt: optionalTime(b, 'lastClearFluidsAt', errors),
    history: plainObject(b.history) ?? {},
    plan: text(b.plan, ANESTHESIA_LIMITS.textMax),
    consentNoted: optionalBool(b, 'consentNoted', errors),
    ready: optionalBool(b, 'ready', errors),
    note: text(b.note, ANESTHESIA_LIMITS.textMax),
  };
}

/** Reads one uploaded entry of a table. */
export function validateEntryInput<T extends EntryTableName>(
  table: T,
  body: unknown,
): ValidationResult<EntryInputByTable[T]> {
  const b = camelKeys(body);
  if (!b) return NOT_AN_OBJECT;
  const errors: string[] = [];
  let value: EntryInputByTable[EntryTableName];
  switch (table as EntryTableName) {
    case 'case_staff':
      value = validateStaff(b, errors);
      break;
    case 'case_events':
      value = validateEvent(b, errors);
      break;
    case 'case_doses':
      value = validateDose(b, errors);
      break;
    case 'case_fluids':
      value = validateFluid(b, errors);
      break;
    case 'case_readings':
      value = validateReading(b, errors);
      break;
    case 'case_checklist':
      value = validateChecklist(b, errors);
      break;
    case 'case_controlled_drugs':
      value = validateControlledDrug(b, errors);
      break;
    default:
      value = validateAssessment(b, errors);
  }
  return done(value as EntryInputByTable[T], errors);
}

const ENTRY_PATCH_FIELDS = ['status', 'struckAt', 'struckByName', 'untilAt'];
const IGNORED_ENTRY_PATCH_FIELDS = ['id', 'updatedAt', 'struckById', 'receivedAt'];

/**
 * Reads a change to a stored entry. Only a strike passes (and, for a staff row, its end time):
 * an entry is never edited. Anything else is refused with the field names.
 */
export function validateEntryPatch(table: EntryTableName, body: unknown): ValidationResult<EntryPatch> {
  const b = camelKeys(body);
  if (!b) return NOT_AN_OBJECT;
  const errors: string[] = [];
  const allowed = table === 'case_staff' ? ENTRY_PATCH_FIELDS : ENTRY_PATCH_FIELDS.filter((f) => f !== 'untilAt');
  const unknown = Object.keys(b).filter((k) => !allowed.includes(k) && !IGNORED_ENTRY_PATCH_FIELDS.includes(k));
  if (unknown.length > 0) {
    errors.push(`An entry can't be changed, only struck. Refused: ${unknown.sort().join(', ')}.`);
  }
  const value: EntryPatch = {};
  if (has(b, 'status') && b.status !== null) {
    if (b.status !== 'entered_in_error') errors.push('A struck entry stays struck: status can only become entered_in_error.');
    else value.status = 'entered_in_error';
  }
  if (has(b, 'struckAt') && b.struckAt !== null) value.struckAt = requiredTime(b, 'struckAt', errors);
  if (has(b, 'struckByName')) value.struckByName = text(b.struckByName, ANESTHESIA_LIMITS.shortMax);
  if (value.status === 'entered_in_error' && !value.struckAt) errors.push('struckAt is needed to strike an entry.');
  if (table === 'case_staff' && has(b, 'untilAt') && b.untilAt !== null) value.untilAt = requiredTime(b, 'untilAt', errors);
  if (value.status === undefined && value.untilAt === undefined && errors.length === 0) {
    errors.push('Nothing to change: send a strike (status entered_in_error and struckAt).');
  }
  return done(value, errors);
}

function listKey(b: Body, errors: string[]): string {
  const key = text(b.key, 64) ?? '';
  if (!KEY.test(key)) errors.push('key is needed (lower-case letters, digits and _).');
  return key;
}

function position(b: Body, errors: string[]): number {
  const n = optionalNumber(b, 'position', errors);
  return n === null ? 0 : Math.floor(n);
}

/** What a stored list row carries that the server sets itself: read past, never stored from a body. */
const LIST_ROW_SERVER_FIELDS = ['updatedAt', 'updatedById', 'updatedByName', 'createdAt'];

/** The fields of a template. It holds no dose, and a body cannot add one: any other key is refused. */
export const TEMPLATE_INPUT_FIELDS = [
  'id',
  'key',
  'name',
  'technique',
  'steps',
  'drugButtons',
  'reminders',
  'active',
  'position',
  'basedOnUpdatedAt',
] as const;

/** The fields of a drug on the pick list. Never a dose or a limit: any other key is refused. */
export const DRUG_INPUT_FIELDS = [
  'id',
  'key',
  'name',
  'strengths',
  'unit',
  'route',
  'drugClass',
  'controlled',
  'antibiotic',
  'active',
  'position',
  'basedOnUpdatedAt',
] as const;

function refuseOtherKeys(b: Body, known: readonly string[], what: string, errors: string[]): void {
  for (const key of Object.keys(b).sort()) {
    if (!known.includes(key) && !LIST_ROW_SERVER_FIELDS.includes(key)) errors.push(`${key} is not a field of ${what}.`);
  }
}

function basedOn(b: Body, errors: string[]): { basedOnUpdatedAt?: string } {
  const t = optionalTime(b, 'basedOnUpdatedAt', errors);
  return t === null ? {} : { basedOnUpdatedAt: t };
}

export function validateTemplateInput(body: unknown): ValidationResult<CaseTemplateInput> {
  const b = camelKeys(body);
  if (!b) return NOT_AN_OBJECT;
  const errors: string[] = [];
  refuseOtherKeys(b, TEMPLATE_INPUT_FIELDS, 'a template', errors);
  const drugButtons = stringList(b.drugButtons, ANESTHESIA_LIMITS.listMax, 64);
  if (drugButtons === null) errors.push('drugButtons must be a list of drug keys.');
  const reminders = stringList(b.reminders, ANESTHESIA_LIMITS.listMax, ANESTHESIA_LIMITS.kindMax);
  if (reminders === null) errors.push('reminders must be a list of reminder keys.');
  return done(
    {
      id: optionalUuid(b, 'id', errors),
      key: listKey(b, errors),
      name: requiredText(b, 'name', ANESTHESIA_LIMITS.shortMax, errors),
      technique: text(b.technique, ANESTHESIA_LIMITS.shortMax),
      steps: stepList(b.steps, 'steps', errors),
      drugButtons: drugButtons ?? [],
      reminders: (reminders ?? []) as ReminderKey[],
      active: has(b, 'active') ? optionalBool(b, 'active', errors) : true,
      position: position(b, errors),
      ...basedOn(b, errors),
    },
    errors,
  );
}

export function validateDrugInput(body: unknown): ValidationResult<DrugListInput> {
  const b = camelKeys(body);
  if (!b) return NOT_AN_OBJECT;
  const errors: string[] = [];
  refuseOtherKeys(b, DRUG_INPUT_FIELDS, 'a drug on the list', errors);
  const strengths = stringList(b.strengths, ANESTHESIA_LIMITS.listMax, 64);
  if (strengths === null) errors.push('strengths must be a list of short texts.');
  return done(
    {
      id: optionalUuid(b, 'id', errors),
      key: listKey(b, errors),
      name: requiredText(b, 'name', ANESTHESIA_LIMITS.shortMax, errors),
      strengths: strengths ?? [],
      unit: requiredText(b, 'unit', 32, errors),
      route: requiredText(b, 'route', 64, errors),
      drugClass: text(b.drugClass, 64),
      controlled: optionalBool(b, 'controlled', errors),
      antibiotic: optionalBool(b, 'antibiotic', errors),
      active: has(b, 'active') ? optionalBool(b, 'active', errors) : true,
      position: position(b, errors),
      ...basedOn(b, errors),
    },
    errors,
  );
}

const OWN_ROW_FIELDS = ['name', 'mgPerKg', 'maxMg', 'epiMgPerKg', 'epiMaxMg'] as const;

/**
 * Reads a choice of limit table. The organization's own rows are kept exactly as typed (text),
 * the shape `activeTable()` reads; the server does no arithmetic on them. "Our own table"
 * without one complete row is refused with the sentence the screens use: a table with no rows
 * would be stored as a choice and check nothing.
 */
export function validateLimitTableChoice(body: unknown): ValidationResult<LimitTableChoiceInput> {
  const b = camelKeys(body);
  if (!b) return NOT_AN_OBJECT;
  const errors: string[] = [];
  let tableId: LimitTableId | null = null;
  // The choice must be said: a body without `tableId` (an empty one, or rows alone) is not "no table".
  if (!has(b, 'tableId')) errors.push(LIMIT_CHOICE_NEEDS_A_TABLE);
  if (has(b, 'tableId') && b.tableId !== null && b.tableId !== '') tableId = oneOf(b, 'tableId', LIMIT_TABLE_IDS, errors);
  const raw = json(b.ownRows);
  const ownRows: OwnRowDraft[] = [];
  if (raw !== null && raw !== undefined && !Array.isArray(raw)) errors.push('ownRows must be a list.');
  for (const row of Array.isArray(raw) ? raw.slice(0, ANESTHESIA_LIMITS.listMax) : []) {
    const r = (row && typeof row === 'object' ? row : {}) as Record<string, unknown>;
    const out = {} as OwnRowDraft;
    for (const f of OWN_ROW_FIELDS) out[f] = typeof r[f] === 'string' ? (r[f] as string).slice(0, 64) : '';
    ownRows.push(out);
  }
  if (tableId === 'own' && readOwnRows(ownRows).rows.length === 0) errors.push(OWN_TABLE_NEEDS_A_ROW);
  // A number that could be read two ways (2,500: 2.5 or 2500?) is never stored.
  const unclear = ownRows.find((r) => [r.mgPerKg, r.maxMg, r.epiMgPerKg, r.epiMaxMg].some((t) => isUnclearNumber(readTypedNumber(t))));
  if (tableId === 'own' && unclear) errors.push(plainNumberHelp(unclear.name));
  return done({ id: optionalUuid(b, 'id', errors), tableId, ownRows }, errors);
}
