// packages/shared/src/my-cases/api.ts
// The My cases contract (docs/features/my-cases/contract.md): value lists, rows, route inputs
// and answers, and the validators the routes use. Pure: no database, no React.

import type { DraftData } from './draft';
import { isValidDay, isValidTimeZone } from './days';

// ── Value lists ────────────────────────────────────────────────────────────────────────────

/** D2. `pick_own` is the default and what a mission without settings does. */
export const CASE_STYLES = ['pick_own', 'picks_need_ok', 'planner_assigns'] as const;
export type CaseStyle = (typeof CASE_STYLES)[number];

/** D17. `on_ground` is the default. */
export const ITINERARIES = ['before_arrival', 'on_ground'] as const;
export type Itinerary = (typeof ITINERARIES)[number];

/** Who arranges the day on a Pick your own mission without a planner (D2, Q14). */
export const DAY_ARRANGED_BY = ['on_case', 'anyone'] as const;
export type DayArrangedBy = (typeof DAY_ARRANGED_BY)[number];

/** D13. Never "local only" (F7: that word means local anesthetic in the anesthesia record). */
export const ANESTHESIA_SOURCES = ['visiting', 'local_staff'] as const;
export type AnesthesiaSource = (typeof ANESTHESIA_SOURCES)[number];

/** D3. */
export const ASSIGNMENT_ROLES = [
  'surgeon',
  'assistant',
  'anesthesia_provider',
  'supervisor',
  'nurse',
] as const;
export type AssignmentRole = (typeof ASSIGNMENT_ROLES)[number];

/** The roles the anesthesia lead plans (D5). */
export const ANESTHESIA_ROLES: readonly AssignmentRole[] = ['anesthesia_provider', 'supervisor'];

export const ASSIGNMENT_STATES = ['asked', 'on'] as const;
export type AssignmentState = (typeof ASSIGNMENT_STATES)[number];

export const ASSIGNMENT_VIA = ['self', 'planner', 'call'] as const;
export type AssignmentVia = (typeof ASSIGNMENT_VIA)[number];

/** D5: markers per mission, never account types or provider kinds. */
export const MISSION_ROLES = ['planner', 'anesthesia_lead'] as const;
export type MissionRole = (typeof MISSION_ROLES)[number];

/** D16. */
export const CALL_GAPS = ['surgeon', 'assistant', 'anesthesia'] as const;
export type CallGap = (typeof CALL_GAPS)[number];

export const CALL_CLOSE_REASONS = ['filled', 'withdrawn', 'expired'] as const;
export type CallCloseReason = (typeof CALL_CLOSE_REASONS)[number];

/** D14. */
export const START_SCREENS = ['dashboard', 'my_cases'] as const;
export type StartScreen = (typeof START_SCREENS)[number];

/** The stored start screen as a client reads it: anything unknown is the patient dashboard. */
export function startScreenOf(value: unknown): StartScreen {
  return value === 'my_cases' ? 'my_cases' : 'dashboard';
}

export const DRAFT_EDITED_ON = ['web', 'phone'] as const;
export type DraftEditedOn = (typeof DRAFT_EDITED_ON)[number];

/** `pushData.kind` of every case-list notice (contract, Notices). */
export const CASE_NOTICE_KINDS = [
  'put_on',
  'taken_off',
  'moved',
  'cancelled',
  'published',
  'asked',
  'left',
  'call',
  'call_taken',
  'care_team_added',
  'draft_unpublished',
  'no_list_tomorrow',
  'before_arrival',
] as const;
export type CaseNoticeKind = (typeof CASE_NOTICE_KINDS)[number];

/** The notification category (user_settings.notify_case_list). */
export const CASE_LIST_CATEGORY = 'case_list' as const;

/** The mission key of an organization that uses no missions. */
export const ORG_SCOPE = 'org' as const;

export const MY_CASES_LIMITS = {
  rangeDaysMax: 62,
  roomsMax: 30,
  roomLength: 64,
  operationLength: 500,
  reasonLength: 500,
  nameLength: 120,
  importRowsMax: 500,
  plannedMinutesMax: 1440,
  listPositionMax: 999,
  /** D16: an open call blocks a new one for the same case and gap for this long. */
  callBlockMinutes: 120,
  /** D10: the web draft reminder. */
  draftReminderMinutes: 5,
  /** D17: the note before a before-arrival mission starts. */
  beforeArrivalDays: 3,
  /** "Also editing" looks back this far. */
  alsoEditingMinutes: 15,
} as const;

// ── Settings ───────────────────────────────────────────────────────────────────────────────

export interface CaseSettings {
  style: CaseStyle;
  itinerary: Itinerary;
  dayArrangedBy: DayArrangedBy;
  anesthesiaSource: AnesthesiaSource;
  /** IANA name; null until set (days are then UTC). */
  timeZone: string | null;
  rooms: string[];
  /** HH:MM in mission time. */
  reminderTime: string;
  reminderPush: boolean;
}

export const DEFAULT_CASE_SETTINGS: Readonly<CaseSettings> = Object.freeze({
  style: 'pick_own',
  itinerary: 'on_ground',
  dayArrangedBy: 'on_case',
  anesthesiaSource: 'visiting',
  timeZone: null,
  rooms: [],
  reminderTime: '17:00',
  reminderPush: true,
});

/** The scope key a mission id is stored under: the id, or `org`. */
export function scopeKeyOf(missionId: string | null | undefined): string {
  return missionId && missionId !== ORG_SCOPE ? missionId : ORG_SCOPE;
}

/** The mission id of a route's `missionId` (null for the organization). */
export function missionIdOf(value: unknown): string | null {
  if (typeof value !== 'string' || value === '' || value === ORG_SCOPE) return null;
  return value;
}

// ── Rows ───────────────────────────────────────────────────────────────────────────────────

export interface MissionRoleRow {
  id: string;
  missionId: string | null;
  userId: string;
  userName: string;
  role: MissionRole;
  createdAt: string;
}

export interface LocalStaffRow {
  id: string;
  missionId: string | null;
  name: string;
  role: string | null;
  active: boolean;
}

export interface AssignmentRow {
  id: string;
  caseId: string;
  patientId: string;
  missionId: string | null;
  userId: string | null;
  name: string;
  localStaffId: string | null;
  role: AssignmentRole;
  state: AssignmentState;
  via: AssignmentVia;
  addedById: string | null;
  addedByName: string | null;
  publishedAt: string | null;
  removedAt: string | null;
  removedByName: string | null;
  createdAt: string;
  updatedAt: string;
  /** The account's photo (`users.image`), when it has one; staff only, never patients (Q31). */
  image?: string | null;
}

export interface CallRow {
  id: string;
  caseId: string;
  patientId: string;
  missionId: string | null;
  gap: CallGap;
  sentById: string | null;
  sentByName: string | null;
  sentAt: string;
  recipientCount: number;
  closedAt: string | null;
  closedByName: string | null;
  closeReason: CallCloseReason | null;
}

export interface CasePatientSummary {
  id: string;
  firstName: string;
  lastName: string;
  initials: string;
  mrn: string | null;
  status: string | null;
  /** For Order this day (next.md §3): date of birth (YYYY-MM-DD) and weight in kg, when known. */
  dob?: string | null;
  weightKg?: number | null;
}

/** The case statuses of the anesthesia record (planned → running → recovery → signed). */
export type CaseStatus = 'planned' | 'running' | 'recovery' | 'signed';

export interface CaseListItem {
  id: string;
  patientId: string;
  missionId: string | null;
  operation: string;
  hospital: string | null;
  status: CaseStatus;
  plannedOn: string | null;
  room: string | null;
  listPosition: number | null;
  plannedMinutes: number | null;
  standby: boolean;
  confirmedAt: string | null;
  confirmedByName: string | null;
  cancelledAt: string | null;
  cancelledByName: string | null;
  cancelReason: string | null;
  createdAt: string;
  updatedAt: string;
  patient: CasePatientSummary;
  assignments: AssignmentRow[];
  openCalls: CallRow[];
  gaps: CallGap[];
  /** Unconfirmed and its day is today or past (D17). */
  toConfirm: boolean;
}

export interface WaitingPatient {
  id: string;
  firstName: string;
  lastName: string;
  initials: string;
  mrn: string | null;
  specialties: string[];
  /** What Suggest a plan reads (next.md §4): date of birth (YYYY-MM-DD), weight, priority. */
  dob?: string | null;
  weightKg?: number | null;
  priority?: string | null;
}

export type CaseWarningKind = 'two_surgeons_same_patient_day' | 'person_double_booked';

export interface CaseWarning {
  kind: CaseWarningKind;
  day: string;
  caseIds: string[];
  /** The patient (two surgeons) or the person (double booked). */
  subjectId: string;
  text: string;
}

export interface DraftRow {
  id: string;
  missionId: string | null;
  day: string;
  data: DraftData;
  editedById: string | null;
  editedByName: string | null;
  editedAt: string;
  editedOn: DraftEditedOn;
}

export interface PublicationSummary {
  newCases: number;
  moved: number;
  cancelled: number;
  putOn: number;
  takenOff: number;
  told: string[];
}

export interface PublicationRow {
  id: string;
  missionId: string | null;
  day: string;
  publishedById: string | null;
  publishedByName: string | null;
  publishedAt: string;
  summary: PublicationSummary;
  sentToChat: boolean;
}

// ── Errors ─────────────────────────────────────────────────────────────────────────────────

export const MY_CASES_ERROR_CODES = [
  'invalid',
  'not_allowed',
  'not_found',
  'use_draft',
  'case_started',
  'case_cancelled',
  'publish_conflict',
  'call_open',
  'nobody_to_call',
  'gap_filled',
  'taken',
  'local_staff',
  'no_chat',
  'already_on',
] as const;
export type MyCasesErrorCode = (typeof MY_CASES_ERROR_CODES)[number];

export const MY_CASES_ERROR_STATUS: Record<MyCasesErrorCode, number> = {
  invalid: 400,
  not_allowed: 403,
  not_found: 404,
  use_draft: 409,
  case_started: 409,
  case_cancelled: 409,
  publish_conflict: 409,
  call_open: 409,
  nobody_to_call: 409,
  gap_filled: 409,
  taken: 409,
  local_staff: 409,
  no_chat: 409,
  already_on: 409,
};

export interface PublishConflict {
  day: string;
  caseId: string;
  changedAt: string | null;
  changedByName: string | null;
  what: string;
  /** False for a conflict `override` can't settle (an accepted ask that was withdrawn). */
  overridable: boolean;
}

export interface MyCasesErrorBody {
  error: string;
  code: MyCasesErrorCode;
  details?: string[];
  conflicts?: PublishConflict[];
}

// ── Inputs and answers ─────────────────────────────────────────────────────────────────────

export interface CaseSettingsResponse {
  missionId: string | null;
  settings: CaseSettings;
  timeZoneSet: boolean;
  roles: MissionRoleRow[];
  localStaff: LocalStaffRow[];
  hasPlanner: boolean;
  mine: { isPlanner: boolean; isAnesthesiaLead: boolean };
  copied?: { settings: boolean; localStaff: number; portal: boolean };
}

export type CaseSettingsInput = { missionId: string | null } & Partial<CaseSettings>;

export interface MissionRoleInput {
  missionId: string | null;
  userId: string;
  role: MissionRole;
  on: boolean;
}

export interface LocalStaffInput {
  missionId: string | null;
  id?: string;
  name: string;
  role?: string | null;
  active?: boolean;
}

export interface CopySettingsPreview {
  changes: Array<{ field: keyof CaseSettings; from: unknown; to: unknown }>;
  localStaff: { count: number; names: string[] };
  portal: { from: Record<string, unknown>; to: Record<string, unknown> | null } | null;
  lastTime: { planners: string[]; anesthesiaLeads: string[] };
}

export interface CopySettingsInput {
  fromMissionId: string;
  toMissionId: string;
  includeLocalStaff: boolean;
}

export interface CaseListResponse {
  missionId: string | null;
  today: string;
  timeZone: string;
  cases: CaseListItem[];
  waiting: WaitingPatient[];
  reminder: 'no_list_tomorrow' | null;
  warnings: CaseWarning[];
}

export interface PlanCaseInput {
  id?: string;
  patientId: string;
  missionId: string | null;
  plannedOn: string;
  operation: string;
  room?: string | null;
  listPosition?: number | null;
  plannedMinutes?: number | null;
  standby?: boolean;
  hospital?: string | null;
  encounterId?: string | null;
  myRole?: AssignmentRole;
}

export interface CasePlanPatch {
  plannedOn?: string;
  room?: string | null;
  listPosition?: number | null;
  plannedMinutes?: number | null;
  standby?: boolean;
  operation?: string;
  hospital?: string | null;
}

export interface StartCaseInput {
  staffingMode?: 'provider' | 'surgeon_led' | 'local_only';
  monitors?: Record<string, { inUse: boolean; reason?: string | null }>;
  deviceId?: string;
  startedAt?: string;
}

export interface CaseWriteResponse {
  case: CaseListItem;
  staffAdded?: number;
}

export interface AssignInput {
  id?: string;
  userId?: string | null;
  name?: string;
  localStaffId?: string | null;
  role: AssignmentRole;
}

export interface AssignmentWriteResponse {
  assignment: AssignmentRow;
}

export interface DraftsResponse {
  drafts: DraftRow[];
}

export interface SaveDraftInput {
  missionId: string | null;
  day: string;
  data: DraftData;
  editedOn: DraftEditedOn;
  /** The stored draft's editedAt as the saver last saw it (merge, contract: The draft). */
  seenEditedAt?: string | null;
  /** Take a new base: the saver has settled the conflicts. */
  rebase?: boolean;
}

export interface DraftWriteResponse {
  draft: DraftRow;
  alsoEditing: string[];
}

export interface PublishInput {
  missionId: string | null;
  days: string[];
  drafts?: Record<string, DraftData>;
  override?: string[];
  sendToChat?: boolean;
}

export interface PublishResponse {
  publications: PublicationRow[];
  told: number;
  changes: number;
  chat: { posted: number } | null;
}

export interface CallWriteResponse {
  call: CallRow;
  recipients: number;
}

export interface CallAnswerResponse {
  outcome: 'on' | 'offered';
  assignment: AssignmentRow;
}

export interface ImportRow {
  mrn?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  dob?: string | null;
  plannedOn: string;
  operation: string;
  room?: string | null;
  listPosition?: number | null;
  plannedMinutes?: number | null;
  standby?: boolean;
  surgeonEmail?: string | null;
  anesthesiaName?: string | null;
}

export interface ImportInput {
  missionId: string | null;
  rows: ImportRow[];
  dryRun: boolean;
}

export interface ImportMatch {
  index: number;
  patientId: string;
  matchedBy: 'mrn' | 'name_dob';
  initials: string;
  plannedOn: string;
  operation: string;
  surgeonId: string | null;
  /** A row that names a surgeon the server has no account for: kept, without the surgeon. */
  notes: string[];
}

export interface ImportUnmatched {
  index: number;
  reason: 'no_match' | 'several_matches' | 'invalid';
  text: string;
}

export interface ImportResponse {
  dryRun: boolean;
  matched: ImportMatch[];
  unmatched: ImportUnmatched[];
  written: number;
  via: 'live' | 'draft';
}

export interface DayListRow {
  room: string;
  position: number | null;
  time: string | null;
  initials: string;
  mrn: string;
  operation: string;
  surgeons: string[];
  /** Assistants by name, apart from the surgeons (text: "Assistant: …", left out when none). */
  assistants: string[];
  anesthesia: string[];
  standby: boolean;
}

export interface DayListResponse {
  day: string;
  title: string;
  rows: DayListRow[];
  text: string;
}

// ── Validators ─────────────────────────────────────────────────────────────────────────────

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export const isReminderTime = (v: unknown): v is string => typeof v === 'string' && TIME.test(v);

type Result<T> = { ok: true; value: T } | { ok: false; details: string[] };

const has = (o: Record<string, unknown>, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
  typeof v === 'string' && (list as readonly string[]).includes(v);

function missionField(o: Record<string, unknown>, details: string[]): string | null {
  const v = o.missionId;
  if (v === undefined || v === null || v === '' || v === ORG_SCOPE) return null;
  if (!isUuid(v)) details.push('missionId must be a mission id, or null for the organization');
  return typeof v === 'string' ? v : null;
}

function optText(
  o: Record<string, unknown>,
  key: string,
  max: number,
  details: string[],
): string | null | undefined {
  if (!has(o, key) || o[key] === undefined) return undefined;
  const v = o[key];
  if (v === null) return null;
  if (typeof v !== 'string') {
    details.push(`${key} must be text`);
    return undefined;
  }
  const t = v.trim();
  if (t.length > max) details.push(`${key} is longer than ${max} characters`);
  return t === '' ? null : t;
}

function optInt(
  o: Record<string, unknown>,
  key: string,
  min: number,
  max: number,
  details: string[],
): number | null | undefined {
  if (!has(o, key) || o[key] === undefined) return undefined;
  const v = o[key];
  if (v === null) return null;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) {
    details.push(`${key} must be a whole number from ${min} to ${max}`);
    return undefined;
  }
  return v;
}

export function validateSettingsInput(body: unknown): Result<CaseSettingsInput> {
  if (!isObj(body)) return { ok: false, details: ['The body must be an object'] };
  const details: string[] = [];
  const out: CaseSettingsInput = { missionId: missionField(body, details) };
  if (has(body, 'style')) {
    if (oneOf(CASE_STYLES, body.style)) out.style = body.style;
    else details.push(`style must be one of ${CASE_STYLES.join(', ')}`);
  }
  if (has(body, 'itinerary')) {
    if (oneOf(ITINERARIES, body.itinerary)) out.itinerary = body.itinerary;
    else details.push(`itinerary must be one of ${ITINERARIES.join(', ')}`);
  }
  if (has(body, 'dayArrangedBy')) {
    if (oneOf(DAY_ARRANGED_BY, body.dayArrangedBy)) out.dayArrangedBy = body.dayArrangedBy;
    else details.push(`dayArrangedBy must be one of ${DAY_ARRANGED_BY.join(', ')}`);
  }
  if (has(body, 'anesthesiaSource')) {
    if (oneOf(ANESTHESIA_SOURCES, body.anesthesiaSource)) out.anesthesiaSource = body.anesthesiaSource;
    else details.push(`anesthesiaSource must be one of ${ANESTHESIA_SOURCES.join(', ')}`);
  }
  if (has(body, 'timeZone')) {
    if (body.timeZone === null) out.timeZone = null;
    else if (typeof body.timeZone === 'string' && isValidTimeZone(body.timeZone)) out.timeZone = body.timeZone;
    else details.push('timeZone must be a time zone name such as Africa/Nairobi');
  }
  if (has(body, 'rooms')) {
    const r = body.rooms;
    if (
      Array.isArray(r) &&
      r.length <= MY_CASES_LIMITS.roomsMax &&
      r.every((x) => typeof x === 'string' && x.trim() !== '' && x.trim().length <= MY_CASES_LIMITS.roomLength)
    ) {
      const seen = new Set<string>();
      out.rooms = (r as string[]).map((x) => x.trim()).filter((x) => (seen.has(x) ? false : (seen.add(x), true)));
    } else {
      details.push(
        `rooms must be a list of at most ${MY_CASES_LIMITS.roomsMax} names, each up to ${MY_CASES_LIMITS.roomLength} characters`,
      );
    }
  }
  if (has(body, 'reminderTime')) {
    if (isReminderTime(body.reminderTime)) out.reminderTime = body.reminderTime;
    else details.push('reminderTime must be HH:MM');
  }
  if (has(body, 'reminderPush')) {
    if (typeof body.reminderPush === 'boolean') out.reminderPush = body.reminderPush;
    else details.push('reminderPush must be true or false');
  }
  return details.length ? { ok: false, details } : { ok: true, value: out };
}

export function validatePlanCaseInput(body: unknown): Result<PlanCaseInput> {
  if (!isObj(body)) return { ok: false, details: ['The body must be an object'] };
  const details: string[] = [];
  const missionId = missionField(body, details);
  if (has(body, 'id') && body.id !== undefined && !isUuid(body.id)) details.push('id must be a uuid');
  if (!isUuid(body.patientId)) details.push('patientId must be a patient id');
  if (!isValidDay(body.plannedOn)) details.push('plannedOn must be a day (YYYY-MM-DD)');
  const operation = typeof body.operation === 'string' ? body.operation.trim() : '';
  if (!operation) details.push('operation is needed');
  if (operation.length > MY_CASES_LIMITS.operationLength) details.push('operation is too long');
  const room = optText(body, 'room', MY_CASES_LIMITS.roomLength, details);
  const hospital = optText(body, 'hospital', 255, details);
  const listPosition = optInt(body, 'listPosition', 1, MY_CASES_LIMITS.listPositionMax, details);
  const plannedMinutes = optInt(body, 'plannedMinutes', 1, MY_CASES_LIMITS.plannedMinutesMax, details);
  if (has(body, 'standby') && typeof body.standby !== 'boolean') details.push('standby must be true or false');
  if (has(body, 'encounterId') && body.encounterId != null && !isUuid(body.encounterId)) {
    details.push('encounterId must be a visit id');
  }
  if (has(body, 'myRole') && body.myRole !== undefined && !oneOf(ASSIGNMENT_ROLES, body.myRole)) {
    details.push(`myRole must be one of ${ASSIGNMENT_ROLES.join(', ')}`);
  }
  if (details.length) return { ok: false, details };
  return {
    ok: true,
    value: {
      ...(isUuid(body.id) ? { id: body.id } : {}),
      patientId: body.patientId as string,
      missionId,
      plannedOn: body.plannedOn as string,
      operation,
      room: room ?? null,
      listPosition: listPosition ?? null,
      plannedMinutes: plannedMinutes ?? null,
      standby: body.standby === true,
      hospital: hospital ?? null,
      encounterId: isUuid(body.encounterId) ? body.encounterId : null,
      ...(oneOf(ASSIGNMENT_ROLES, body.myRole) ? { myRole: body.myRole } : {}),
    },
  };
}

const PATCH_KEYS = ['plannedOn', 'room', 'listPosition', 'plannedMinutes', 'standby', 'operation', 'hospital'];

export function validatePlanPatch(body: unknown): Result<CasePlanPatch> {
  if (!isObj(body)) return { ok: false, details: ['The body must be an object'] };
  const details: string[] = [];
  for (const k of Object.keys(body)) {
    if (!PATCH_KEYS.includes(k)) details.push(`${k} can't be changed here`);
  }
  const out: CasePlanPatch = {};
  if (has(body, 'plannedOn')) {
    if (isValidDay(body.plannedOn)) out.plannedOn = body.plannedOn as string;
    else details.push('plannedOn must be a day (YYYY-MM-DD)');
  }
  const room = optText(body, 'room', MY_CASES_LIMITS.roomLength, details);
  if (room !== undefined) out.room = room;
  const hospital = optText(body, 'hospital', 255, details);
  if (hospital !== undefined) out.hospital = hospital;
  const lp = optInt(body, 'listPosition', 1, MY_CASES_LIMITS.listPositionMax, details);
  if (lp !== undefined) out.listPosition = lp;
  const pm = optInt(body, 'plannedMinutes', 1, MY_CASES_LIMITS.plannedMinutesMax, details);
  if (pm !== undefined) out.plannedMinutes = pm;
  if (has(body, 'standby')) {
    if (typeof body.standby === 'boolean') out.standby = body.standby;
    else details.push('standby must be true or false');
  }
  if (has(body, 'operation')) {
    const op = typeof body.operation === 'string' ? body.operation.trim() : '';
    if (!op || op.length > MY_CASES_LIMITS.operationLength) details.push('operation must be text');
    else out.operation = op;
  }
  if (!details.length && Object.keys(out).length === 0) details.push('Nothing to change');
  return details.length ? { ok: false, details } : { ok: true, value: out };
}

export function validateAssignInput(body: unknown): Result<AssignInput> {
  if (!isObj(body)) return { ok: false, details: ['The body must be an object'] };
  const details: string[] = [];
  if (!oneOf(ASSIGNMENT_ROLES, body.role)) details.push(`role must be one of ${ASSIGNMENT_ROLES.join(', ')}`);
  if (has(body, 'id') && body.id !== undefined && !isUuid(body.id)) details.push('id must be a uuid');
  if (has(body, 'userId') && body.userId != null && !isUuid(body.userId)) details.push('userId must be an account id');
  if (has(body, 'localStaffId') && body.localStaffId != null && !isUuid(body.localStaffId)) {
    details.push('localStaffId must be an id');
  }
  const name = optText(body, 'name', MY_CASES_LIMITS.nameLength, details);
  if (details.length) return { ok: false, details };
  return {
    ok: true,
    value: {
      ...(isUuid(body.id) ? { id: body.id } : {}),
      userId: isUuid(body.userId) ? body.userId : null,
      ...(name ? { name } : {}),
      localStaffId: isUuid(body.localStaffId) ? body.localStaffId : null,
      role: body.role as AssignmentRole,
    },
  };
}

export function validateStartInput(body: unknown): Result<StartCaseInput> {
  const o = isObj(body) ? body : {};
  const details: string[] = [];
  const out: StartCaseInput = {};
  if (has(o, 'staffingMode') && o.staffingMode !== undefined) {
    if (oneOf(['provider', 'surgeon_led', 'local_only'] as const, o.staffingMode)) out.staffingMode = o.staffingMode;
    else details.push('staffingMode must be provider, surgeon_led or local_only');
  }
  if (has(o, 'monitors') && o.monitors !== undefined) {
    if (isObj(o.monitors)) out.monitors = o.monitors as StartCaseInput['monitors'];
    else details.push('monitors must be an object');
  }
  if (has(o, 'deviceId') && o.deviceId !== undefined) {
    if (typeof o.deviceId === 'string' && o.deviceId.length <= 128) out.deviceId = o.deviceId;
    else details.push('deviceId must be text up to 128 characters');
  }
  if (has(o, 'startedAt') && o.startedAt !== undefined) {
    if (typeof o.startedAt === 'string' && !Number.isNaN(Date.parse(o.startedAt))) out.startedAt = o.startedAt;
    else details.push('startedAt must be a time');
  }
  return details.length ? { ok: false, details } : { ok: true, value: out };
}

export function validateSaveDraftInput(body: unknown): Result<SaveDraftInput> {
  if (!isObj(body)) return { ok: false, details: ['The body must be an object'] };
  const details: string[] = [];
  const missionId = missionField(body, details);
  if (!isValidDay(body.day)) details.push('day must be a day (YYYY-MM-DD)');
  if (!isObj(body.data)) details.push('data must be a draft');
  if (!oneOf(DRAFT_EDITED_ON, body.editedOn)) details.push('editedOn must be web or phone');
  if (body.seenEditedAt != null && (typeof body.seenEditedAt !== 'string' || Number.isNaN(Date.parse(body.seenEditedAt)))) {
    details.push('seenEditedAt must be a time');
  }
  if (details.length) return { ok: false, details };
  return {
    ok: true,
    value: {
      missionId,
      day: body.day as string,
      data: body.data as unknown as DraftData,
      editedOn: body.editedOn as DraftEditedOn,
      seenEditedAt: (body.seenEditedAt as string | null | undefined) ?? null,
      rebase: body.rebase === true,
    },
  };
}

export function validatePublishInput(body: unknown): Result<PublishInput> {
  if (!isObj(body)) return { ok: false, details: ['The body must be an object'] };
  const details: string[] = [];
  const missionId = missionField(body, details);
  const days = Array.isArray(body.days) ? body.days : [];
  if (days.length === 0 || days.length > MY_CASES_LIMITS.rangeDaysMax || !days.every(isValidDay)) {
    details.push(`days must list 1 to ${MY_CASES_LIMITS.rangeDaysMax} days (YYYY-MM-DD)`);
  }
  if (body.drafts !== undefined && !isObj(body.drafts)) details.push('drafts must be an object of days');
  if (body.override !== undefined && !(Array.isArray(body.override) && body.override.every(isUuid))) {
    details.push('override must list case ids');
  }
  if (details.length) return { ok: false, details };
  return {
    ok: true,
    value: {
      missionId,
      days: [...new Set(days as string[])].sort(),
      ...(isObj(body.drafts) ? { drafts: body.drafts as unknown as Record<string, DraftData> } : {}),
      override: (body.override as string[] | undefined) ?? [],
      sendToChat: body.sendToChat === true,
    },
  };
}

export function validateImportInput(body: unknown): Result<ImportInput> {
  if (!isObj(body)) return { ok: false, details: ['The body must be an object'] };
  const details: string[] = [];
  const missionId = missionField(body, details);
  if (!Array.isArray(body.rows) || body.rows.length === 0 || body.rows.length > MY_CASES_LIMITS.importRowsMax) {
    details.push(`rows must list 1 to ${MY_CASES_LIMITS.importRowsMax} rows`);
  } else if (!body.rows.every(isObj)) {
    details.push('every row must be an object');
  }
  if (typeof body.dryRun !== 'boolean') details.push('dryRun must be true or false');
  if (details.length) return { ok: false, details };
  return { ok: true, value: { missionId, rows: body.rows as ImportRow[], dryRun: body.dryRun as boolean } };
}

/** One import row's own problems (the row is listed as `invalid` when there are any). */
export function importRowProblems(row: ImportRow): string[] {
  const out: string[] = [];
  if (!isValidDay(row.plannedOn)) out.push('plannedOn must be a day (YYYY-MM-DD)');
  if (typeof row.operation !== 'string' || !row.operation.trim()) out.push('operation is needed');
  else if (row.operation.trim().length > MY_CASES_LIMITS.operationLength) out.push('operation is too long');
  const hasMrn = typeof row.mrn === 'string' && row.mrn.trim() !== '';
  const hasName = typeof row.firstName === 'string' && typeof row.lastName === 'string' && !!row.dob;
  if (!hasMrn && !hasName) out.push('a record number, or first name, last name and date of birth, is needed');
  if (row.listPosition != null && (!Number.isInteger(row.listPosition) || row.listPosition < 1)) {
    out.push('listPosition must be a whole number from 1');
  }
  if (row.plannedMinutes != null && (!Number.isInteger(row.plannedMinutes) || row.plannedMinutes < 1)) {
    out.push('plannedMinutes must be a whole number from 1');
  }
  return out;
}
