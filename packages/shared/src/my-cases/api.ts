// packages/shared/src/my-cases/api.ts
// The My cases contract (docs/features/my-cases/contract.md): value lists, rows, route inputs
// and answers, and the validators the routes use. Pure: no database, no React.

import type { DraftData } from './draft';
import type { Monitors } from '../anesthesia/types';
import { isValidDay, isValidTimeZone } from './days';
import { validateMonitors } from '../anesthesia/api';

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
export const MISSION_ROLES = ['planner', 'anesthesia_lead', 'surgical_lead'] as const;
export type MissionRole = (typeof MISSION_ROLES)[number];

/**
 * The markers that plan: the planning rule reads them, and their holders read and change the
 * mission's list whether or not they are its members (contract: Who reads a mission's list).
 * Any other marker is a label. A marker added to MISSION_ROLES stays outside this list until
 * someone puts it here.
 */
export const PLANNING_MISSION_ROLES = ['planner', 'anesthesia_lead'] as const satisfies readonly MissionRole[];
export type PlanningMissionRole = (typeof PLANNING_MISSION_ROLES)[number];
export const isPlanningMissionRole = (role: unknown): role is PlanningMissionRole =>
  (PLANNING_MISSION_ROLES as readonly unknown[]).includes(role);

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
  // Round 2 (Q28): an answer queued offline arrived after the place was filled.
  'call_already_taken',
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

// ── Scheduling assistant (round 2: Q35, Q36, Q40, Q41; Q33 day times) ────────────────────

/** The five rules of next.md §4, by the names `suggest.ts` uses. All on by default (Q35). */
export const ASSISTANT_RULES = [
  'complexEarly',
  'keepStandby',
  'day1OlderFirst',
  'youngestFirst',
  'balanceSurgeons',
] as const;
export type AssistantRuleId = (typeof ASSISTANT_RULES)[number];

/** How much a rule counts: a whole number from `min` to `max` (Q35 "and how much"). */
export const ASSISTANT_RULE_WEIGHT = { min: 1, max: 5, default: 3 } as const;

export interface AssistantRuleSetting {
  on: boolean;
  weight: number;
}
export type AssistantRules = Record<AssistantRuleId, AssistantRuleSetting>;

export const DEFAULT_ASSISTANT_RULES: Readonly<AssistantRules> = Object.freeze({
  complexEarly: { on: true, weight: ASSISTANT_RULE_WEIGHT.default },
  keepStandby: { on: true, weight: ASSISTANT_RULE_WEIGHT.default },
  day1OlderFirst: { on: true, weight: ASSISTANT_RULE_WEIGHT.default },
  youngestFirst: { on: true, weight: ASSISTANT_RULE_WEIGHT.default },
  balanceSurgeons: { on: true, weight: ASSISTANT_RULE_WEIGHT.default },
});

/** Q36: people come from the room teams, or a surgeon is picked per case by specialty and load. */
export const PEOPLE_MODES = ['room_teams', 'by_load'] as const;
export type PeopleMode = (typeof PEOPLE_MODES)[number];

/** Q40: spread each room-day to about the fill target, or fill the first days first. */
export const PACKING_MODES = ['spread', 'fill'] as const;
export type PackingMode = (typeof PACKING_MODES)[number];

/** Minutes per specialty name (as the patient's specialties are named), for durations. */
export type SpecialtyMinutes = Record<string, number>;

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
  // Round 2.
  /** Q33: when a theatre day starts and ends, HH:MM in mission time (start before end). */
  dayStart: string;
  dayEnd: string;
  /** Q35: which rules the scheduling assistant follows and how much each counts. */
  assistantRules: AssistantRules;
  /** Q36. */
  peopleMode: PeopleMode;
  /** Q40. */
  packing: PackingMode;
  /** Q40: how full `spread` fills a room-day, in percent (50 to 100). */
  fillTargetPercent: number;
  /** Q41: suggestions use the operation and minutes recorded when a patient was cleared. */
  useClearingPlan: boolean;
  /** Q38: the specialty default minutes (durations fall back to it, then to 60). */
  specialtyMinutes: SpecialtyMinutes;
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
  dayStart: '08:00',
  dayEnd: '16:00',
  assistantRules: DEFAULT_ASSISTANT_RULES,
  peopleMode: 'room_teams',
  packing: 'spread',
  fillTargetPercent: 80,
  useClearingPlan: true,
  specialtyMinutes: {},
});

/** The assistant rules as stored, read safely: unknown keys dropped, missing rules defaulted. */
export function assistantRulesOf(value: unknown): AssistantRules {
  const src = isObj(value) ? value : {};
  const out = {} as AssistantRules;
  for (const id of ASSISTANT_RULES) {
    const raw = isObj(src[id]) ? (src[id] as Record<string, unknown>) : {};
    const w = raw.weight;
    out[id] = {
      on: typeof raw.on === 'boolean' ? raw.on : DEFAULT_ASSISTANT_RULES[id].on,
      weight:
        typeof w === 'number' && Number.isInteger(w) && w >= ASSISTANT_RULE_WEIGHT.min && w <= ASSISTANT_RULE_WEIGHT.max
          ? w
          : DEFAULT_ASSISTANT_RULES[id].weight,
    };
  }
  return out;
}

/** The specialty minutes as stored, read safely (whole minutes from 1 to the day's maximum). */
export function specialtyMinutesOf(value: unknown): SpecialtyMinutes {
  const out: SpecialtyMinutes = {};
  if (!isObj(value)) return out;
  for (const [k, v] of Object.entries(value)) {
    const name = k.trim();
    if (!name || name.length > 120) continue;
    if (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= MY_CASES_LIMITS.plannedMinutesMax) out[name] = v;
  }
  return out;
}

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
  /**
   * Round 2 (Q31): the account's photo as a URL a browser or phone can load (a signed URL for an
   * uploaded picture), or null. Staff only: patients never get one here. Absent on rows read
   * from sync (the phone takes `users.image`).
   */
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
  /**
   * Round 2 (Q43): date of birth (YYYY-MM-DD) and weight in kg, for Order this day and Suggest
   * a plan. Sent only to the mission's planners and to admins; absent for everyone else.
   */
  dob?: string | null;
  weightKg?: number | null;
}

/** The case statuses of the anesthesia record (planned → running → recovery → signed). */
export type CaseStatus = 'planned' | 'running' | 'recovery' | 'signed';

/** Where a case's expected minutes came from (Q38; `expectedMinutes` in `durations.ts`). */
export const EXPECTED_MINUTES_SOURCES = ['planned', 'operation_surgeon', 'operation', 'specialty', 'default'] as const;
export type ExpectedMinutesSource = (typeof EXPECTED_MINUTES_SOURCES)[number];

export interface ExpectedMinutes {
  minutes: number;
  source: ExpectedMinutesSource;
  /** Finished cases the median was taken over (0 for specialty, default and planned). */
  basedOn: number;
}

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
  /**
   * Round 2 (Q38): when the case started (Start) and ended (moved to recovery or signed), and
   * the planned minutes when set, else what finished cases suggest. The server always sends
   * all three; optional so rows a phone builds from sync still type-check.
   */
  startedAt?: string | null;
  endedAt?: string | null;
  expected?: ExpectedMinutes;
  /**
   * Anesthesia round 2: an operation or a short case (anesthesia work outside an operation),
   * and what a short case was for. The server always sends both; optional so rows a phone
   * builds from sync still type-check. A row without them is an operation.
   */
  kind?: 'operation' | 'short';
  shortKind?: string | null;
}

export interface WaitingPatient {
  id: string;
  firstName: string;
  lastName: string;
  initials: string;
  mrn: string | null;
  specialties: string[];
  /** Round 2 (Q41): what was planned when the patient was cleared. Always sent by the server. */
  plannedOperation?: string | null;
  plannedMinutes?: number | null;
  /** The patient's priority as stored (Emergency, Urgent, Moderate, Routine), or null. */
  priority?: string | null;
  /** Round 2 (Q43): planners and admins only, as on `CasePatientSummary`. */
  dob?: string | null;
  weightKg?: number | null;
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
  'two_roles',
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
  two_roles: 409,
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

export type CaseSettingsInput = { missionId: string | null } & Partial<Omit<CaseSettings, 'assistantRules'>> & {
  /** Rules left out keep their stored setting; a rule's missing `on` or `weight` too. */
  assistantRules?: Partial<Record<AssistantRuleId, Partial<AssistantRuleSetting>>>;
};

/** Settings after a `PUT /settings` body is put over the stored ones (the route's merge). */
export function mergeCaseSettings(stored: CaseSettings, input: CaseSettingsInput): CaseSettings {
  const { missionId: _m, assistantRules, ...rest } = input;
  const out: CaseSettings = { ...stored, ...(rest as Partial<CaseSettings>) };
  if (assistantRules) {
    const rules = assistantRulesOf(stored.assistantRules);
    for (const id of ASSISTANT_RULES) {
      const r = assistantRules[id];
      if (r) rules[id] = { on: r.on ?? rules[id].on, weight: r.weight ?? rules[id].weight };
    }
    out.assistantRules = rules;
  }
  return out;
}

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
  lastTime: { planners: string[]; anesthesiaLeads: string[]; surgicalLeads: string[] };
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
  /** Checked as the record's POST /cases checks them (validateMonitors). */
  monitors?: Monitors;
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

export type CallAnswerResponse =
  | { outcome: 'on' | 'offered'; assignment: AssignmentRow }
  /**
   * Round 2 (Q28): only for an answer that carries `answeredAt` (queued offline) and arrived
   * after the place was filled. 200, not an error; the person also gets a `call_already_taken`
   * notice. Without `answeredAt` the same case stays 409 `taken`.
   */
  | { outcome: 'taken'; assignment: null; takenByName: string | null };

/** Round 2 (Q28): `POST /calls/{callId}/answer` body. `{}` as before is still fine. */
export interface CallAnswerInput {
  /** When the person tapped "I can take it" (ISO), if the phone queued it offline. */
  answeredAt?: string;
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

// ── Round 2: room teams (Q37) ──────────────────────────────────────────────────────────────

/** A room's people for a day. Each maps to an assignment role (`ROOM_TEAM_ASSIGNMENT_ROLE`). */
export const ROOM_TEAM_ROLES = ['surgeon', 'anesthesia', 'assistant'] as const;
export type RoomTeamRole = (typeof ROOM_TEAM_ROLES)[number];

export const ROOM_TEAM_ASSIGNMENT_ROLE: Readonly<Record<RoomTeamRole, AssignmentRole>> = Object.freeze({
  surgeon: 'surgeon',
  anesthesia: 'anesthesia_provider',
  assistant: 'assistant',
});

/** One person in a room team: an account, a local staff name, or a typed name. */
export interface RoomTeamMember {
  userId: string | null;
  localStaffId: string | null;
  name: string;
  /** The account's photo URL, as on `AssignmentRow.image`. */
  image?: string | null;
}

export interface DayRoomTeam {
  missionId: string | null;
  day: string;
  room: string;
  surgeon: RoomTeamMember | null;
  anesthesia: RoomTeamMember | null;
  assistant: RoomTeamMember | null;
  /** When the team (any role) last went live, and by whom. */
  publishedAt: string | null;
  publishedByName: string | null;
}

/** `PUT /room-teams` slot: an account, a local staff entry or a typed name; null clears it. */
export interface RoomTeamMemberInput {
  userId?: string | null;
  localStaffId?: string | null;
  name?: string;
}

/** `PUT /room-teams`. Roles left out stay as they are; `null` clears a role. */
export interface RoomTeamInput {
  missionId: string | null;
  day: string;
  room: string;
  surgeon?: RoomTeamMemberInput | null;
  anesthesia?: RoomTeamMemberInput | null;
  assistant?: RoomTeamMemberInput | null;
}

export interface RoomTeamsResponse {
  missionId: string | null;
  from: string;
  to: string;
  /** Published teams only; the draft's team changes are in the day's draft (`roomTeams`). */
  teams: DayRoomTeam[];
}

export interface RoomTeamWriteResponse {
  team: DayRoomTeam;
  /** Assignments added to that room-day's planned cases for roles they had empty. */
  filled: number;
}

/** `POST /room-teams/copy-previous` ("Same team as yesterday"). */
export interface RoomTeamCopyInput {
  missionId: string | null;
  day: string;
  /** Only these rooms (default: every room the earlier day had a team for). */
  rooms?: string[];
}

/** A role "Same team as yesterday" didn't copy (S2d). */
export interface RoomTeamSkip {
  room: string;
  role: RoomTeamRole;
  /** The role of that room's team the person already holds. */
  heldAs: RoomTeamRole;
  name: string;
}

export interface RoomTeamCopyResponse {
  /** `live`: written and published now. `draft`: written into the day's draft. */
  via: 'live' | 'draft';
  /** The nearest earlier day with a published team (null: nothing to copy, nothing written). */
  copiedFrom: string | null;
  teams: DayRoomTeam[];
  filled: number;
  /** The day's draft after the copy (draft mode only). */
  draft: DraftRow | null;
  /**
   * S2d: roles not copied because the person already holds another role of that room's team that
   * day (one person, one role). Clients say so: "Omar is already the surgeon of OR 1: not copied as
   * assistant."
   */
  skipped: RoomTeamSkip[];
}

// ── Round 2: durations (Q38) ───────────────────────────────────────────────────────────────

export interface DurationStat {
  /** `normaliseOperation(operation)`. */
  operationKey: string;
  /** Null: every surgeon (the operation-only median). */
  surgeonId: string | null;
  /** Median minutes from start to end of the last finished cases (at most `DURATION_SAMPLE`). */
  minutes: number;
  count: number;
}

export interface DurationsResponse {
  missionId: string | null;
  /** Rows for an operation and surgeon appear once there are `minCases` finished cases. */
  minCases: number;
  fallbackMinutes: number;
  specialtyMinutes: SpecialtyMinutes;
  operationSurgeon: DurationStat[];
  operation: DurationStat[];
}

// ── Round 2: clearing plan (Q41), start or make today's case (Q26) ─────────────────────────

/** `PATCH /patients/{patientId}/clearing-plan`: set where a patient is marked cleared. */
export interface ClearingPlanInput {
  plannedOperation?: string | null;
  plannedMinutes?: number | null;
}

export interface ClearingPlanResponse {
  patientId: string;
  plannedOperation: string | null;
  plannedMinutes: number | null;
}

/** `POST /patients/{patientId}/start`: start today's case, or make one and start it (Q26). */
export interface StartTodayInput extends StartCaseInput {
  /** The mission of the case to make; default: the patient's mission. */
  missionId?: string | null;
  /** Operation of a case made here; default: the clearing plan, else the first specialty. */
  operation?: string;
  /** Id for a case made here (a phone may send its own). */
  caseId?: string;
  /** The caller's role on a case made here (default `surgeon`). */
  myRole?: AssignmentRole;
}

export interface StartTodayResponse extends CaseWriteResponse {
  /** True when no planned case today existed and one was made. */
  made: boolean;
  /**
   * S2d: when a case was made, the patient's next planned case after today (same mission), left
   * as it is; clients say "Also planned Tue 29 Dec". Null otherwise.
   */
  laterCase: { plannedOn: string } | null;
}

// ── Round 2: mission membership (Q24) ──────────────────────────────────────────────────────

/** How a person became a member (`team_members.how`). */
export const MEMBER_HOW = ['backfill', 'admin', 'approval', 'request', 'self', 'seed', 'test_accounts', 'call'] as const;
export type MemberHow = (typeof MEMBER_HOW)[number];

export interface MissionMemberRow {
  id: string;
  missionId: string;
  userId: string;
  joinedAt: string;
  leftAt: string | null;
  addedByName: string | null;
  how: MemberHow;
}

// ── Round 2: how times show (Q33), stored in user settings ─────────────────────────────────

export const TIME_FORMATS = ['auto', '12h', '24h'] as const;
export type TimeFormat = (typeof TIME_FORMATS)[number];

export const TIME_ZONE_MODES = ['mission', 'device', 'home'] as const;
export type TimeZoneMode = (typeof TIME_ZONE_MODES)[number];

export interface TimeDisplaySettings {
  timeFormat: TimeFormat;
  timeZoneMode: TimeZoneMode;
  /** IANA name, used when `timeZoneMode` is `home` (falls back to the device zone when null). */
  homeTimeZone: string | null;
}

export const DEFAULT_TIME_DISPLAY: Readonly<TimeDisplaySettings> = Object.freeze({
  timeFormat: 'auto',
  timeZoneMode: 'mission',
  homeTimeZone: null,
});

export const timeFormatOf = (v: unknown): TimeFormat =>
  v === '12h' || v === '24h' ? v : 'auto';
export const timeZoneModeOf = (v: unknown): TimeZoneMode =>
  v === 'device' || v === 'home' ? v : 'mission';

/**
 * The zone times show in: the mission's for `mission` (the device's when the mission has none
 * yet), the device's for `device`, the home zone for `home` (the device's when none is set).
 */
export function displayTimeZone(
  prefs: Pick<TimeDisplaySettings, 'timeZoneMode' | 'homeTimeZone'>,
  missionZone: string | null,
  deviceZone: string,
): string {
  if (prefs.timeZoneMode === 'device') return deviceZone;
  if (prefs.timeZoneMode === 'home') return prefs.homeTimeZone && isValidTimeZone(prefs.homeTimeZone) ? prefs.homeTimeZone : deviceZone;
  return missionZone && isValidTimeZone(missionZone) ? missionZone : deviceZone;
}

/** Reads the three user-settings fields from a PATCH body; unknown values give `details`. */
export function validateTimeDisplayPatch(body: Record<string, unknown>): Result<Partial<TimeDisplaySettings>> {
  const details: string[] = [];
  const out: Partial<TimeDisplaySettings> = {};
  if (has(body, 'timeFormat')) {
    if (oneOf(TIME_FORMATS, body.timeFormat)) out.timeFormat = body.timeFormat;
    else details.push(`timeFormat must be one of ${TIME_FORMATS.join(', ')}`);
  }
  if (has(body, 'timeZoneMode')) {
    if (oneOf(TIME_ZONE_MODES, body.timeZoneMode)) out.timeZoneMode = body.timeZoneMode;
    else details.push(`timeZoneMode must be one of ${TIME_ZONE_MODES.join(', ')}`);
  }
  if (has(body, 'homeTimeZone')) {
    const z = body.homeTimeZone;
    if (z === null || z === '') out.homeTimeZone = null;
    else if (typeof z === 'string' && isValidTimeZone(z)) out.homeTimeZone = z;
    else details.push('homeTimeZone must be a time zone name such as Africa/Nairobi');
  }
  return details.length ? { ok: false, details } : { ok: true, value: out };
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
  // Round 2.
  if (has(body, 'dayStart')) {
    if (isReminderTime(body.dayStart)) out.dayStart = body.dayStart;
    else details.push('dayStart must be HH:MM');
  }
  if (has(body, 'dayEnd')) {
    if (isReminderTime(body.dayEnd)) out.dayEnd = body.dayEnd;
    else details.push('dayEnd must be HH:MM');
  }
  if (out.dayStart && out.dayEnd && out.dayStart >= out.dayEnd) details.push('dayStart must be before dayEnd');
  if (has(body, 'assistantRules')) {
    const r = body.assistantRules;
    const okRule = (v: unknown) =>
      isObj(v) &&
      (!has(v, 'on') || typeof v.on === 'boolean') &&
      (!has(v, 'weight') ||
        (typeof v.weight === 'number' &&
          Number.isInteger(v.weight) &&
          v.weight >= ASSISTANT_RULE_WEIGHT.min &&
          v.weight <= ASSISTANT_RULE_WEIGHT.max));
    if (isObj(r) && Object.keys(r).every((k) => oneOf(ASSISTANT_RULES, k) && okRule(r[k]))) {
      // A partial list keeps the rules it leaves out as they are (the route merges).
      out.assistantRules = r as CaseSettingsInput['assistantRules'];
    } else {
      details.push(
        `assistantRules must map ${ASSISTANT_RULES.join(', ')} to { on, weight } (weight ${ASSISTANT_RULE_WEIGHT.min} to ${ASSISTANT_RULE_WEIGHT.max})`,
      );
    }
  }
  if (has(body, 'peopleMode')) {
    if (oneOf(PEOPLE_MODES, body.peopleMode)) out.peopleMode = body.peopleMode;
    else details.push(`peopleMode must be one of ${PEOPLE_MODES.join(', ')}`);
  }
  if (has(body, 'packing')) {
    if (oneOf(PACKING_MODES, body.packing)) out.packing = body.packing;
    else details.push(`packing must be one of ${PACKING_MODES.join(', ')}`);
  }
  if (has(body, 'fillTargetPercent')) {
    const v = body.fillTargetPercent;
    if (typeof v === 'number' && Number.isInteger(v) && v >= 50 && v <= 100) out.fillTargetPercent = v;
    else details.push('fillTargetPercent must be a whole number from 50 to 100');
  }
  if (has(body, 'useClearingPlan')) {
    if (typeof body.useClearingPlan === 'boolean') out.useClearingPlan = body.useClearingPlan;
    else details.push('useClearingPlan must be true or false');
  }
  if (has(body, 'specialtyMinutes')) {
    const m = body.specialtyMinutes;
    const clean = specialtyMinutesOf(m);
    if (isObj(m) && Object.keys(m).length <= 100 && Object.keys(clean).length === Object.keys(m).length) {
      out.specialtyMinutes = clean;
    } else {
      details.push(`specialtyMinutes must map specialty names to minutes from 1 to ${MY_CASES_LIMITS.plannedMinutesMax}`);
    }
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
    // Checked exactly as the record's own POST /cases checks them (one validator for both).
    const monitors = validateMonitors(o.monitors);
    if (monitors.ok) out.monitors = monitors.value;
    else details.push(...monitors.errors);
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

// ── Round 2 validators ─────────────────────────────────────────────────────────────────────

function memberInput(v: unknown, key: string, details: string[]): RoomTeamMemberInput | null | undefined {
  if (v === undefined) return undefined;
  if (v === null) return null;
  if (!isObj(v)) {
    details.push(`${key} must be a person or null`);
    return undefined;
  }
  if (v.userId != null && !isUuid(v.userId)) details.push(`${key}.userId must be an account id`);
  if (v.localStaffId != null && !isUuid(v.localStaffId)) details.push(`${key}.localStaffId must be an id`);
  const name = optText(v, 'name', MY_CASES_LIMITS.nameLength, details);
  if (!isUuid(v.userId) && !isUuid(v.localStaffId) && !name) details.push(`${key} needs userId, localStaffId or name`);
  return {
    userId: isUuid(v.userId) ? v.userId : null,
    localStaffId: isUuid(v.localStaffId) ? v.localStaffId : null,
    ...(name ? { name } : {}),
  };
}

export function validateRoomTeamInput(body: unknown): Result<RoomTeamInput> {
  if (!isObj(body)) return { ok: false, details: ['The body must be an object'] };
  const details: string[] = [];
  const missionId = missionField(body, details);
  if (!isValidDay(body.day)) details.push('day must be a day (YYYY-MM-DD)');
  const room = typeof body.room === 'string' ? body.room.trim() : '';
  if (!room || room.length > MY_CASES_LIMITS.roomLength) details.push(`room must be a name up to ${MY_CASES_LIMITS.roomLength} characters`);
  const out: RoomTeamInput = { missionId, day: body.day as string, room };
  let any = false;
  for (const role of ROOM_TEAM_ROLES) {
    if (!has(body, role)) continue;
    const m = memberInput(body[role], role, details);
    if (m !== undefined) {
      out[role] = m;
      any = true;
    }
  }
  if (!any && !details.length) details.push('Name at least one of surgeon, anesthesia, assistant');
  return details.length ? { ok: false, details } : { ok: true, value: out };
}

export function validateRoomTeamCopyInput(body: unknown): Result<RoomTeamCopyInput> {
  if (!isObj(body)) return { ok: false, details: ['The body must be an object'] };
  const details: string[] = [];
  const missionId = missionField(body, details);
  if (!isValidDay(body.day)) details.push('day must be a day (YYYY-MM-DD)');
  let rooms: string[] | undefined;
  if (body.rooms !== undefined) {
    const r = body.rooms;
    if (Array.isArray(r) && r.length <= MY_CASES_LIMITS.roomsMax && r.every((x) => typeof x === 'string' && x.trim() !== '')) {
      rooms = [...new Set((r as string[]).map((x) => x.trim()))];
    } else details.push('rooms must be a list of room names');
  }
  if (details.length) return { ok: false, details };
  return { ok: true, value: { missionId, day: body.day as string, ...(rooms ? { rooms } : {}) } };
}

export function validateClearingPlanInput(body: unknown): Result<ClearingPlanInput> {
  if (!isObj(body)) return { ok: false, details: ['The body must be an object'] };
  const details: string[] = [];
  for (const k of Object.keys(body)) {
    if (k !== 'plannedOperation' && k !== 'plannedMinutes') details.push(`${k} can't be changed here`);
  }
  const out: ClearingPlanInput = {};
  const op = optText(body, 'plannedOperation', MY_CASES_LIMITS.operationLength, details);
  if (op !== undefined) out.plannedOperation = op;
  const pm = optInt(body, 'plannedMinutes', 1, MY_CASES_LIMITS.plannedMinutesMax, details);
  if (pm !== undefined) out.plannedMinutes = pm;
  if (!details.length && Object.keys(out).length === 0) details.push('Nothing to change');
  return details.length ? { ok: false, details } : { ok: true, value: out };
}

export function validateStartTodayInput(body: unknown): Result<StartTodayInput> {
  const o = isObj(body) ? body : {};
  const base = validateStartInput(o);
  const details: string[] = base.ok ? [] : [...base.details];
  const out: StartTodayInput = base.ok ? { ...base.value } : {};
  if (has(o, 'missionId') && o.missionId !== undefined) {
    const m = missionField(o, details);
    out.missionId = m;
  }
  if (has(o, 'operation') && o.operation !== undefined) {
    const op = typeof o.operation === 'string' ? o.operation.trim() : '';
    if (!op || op.length > MY_CASES_LIMITS.operationLength) details.push('operation must be text');
    else out.operation = op;
  }
  if (has(o, 'caseId') && o.caseId !== undefined) {
    if (isUuid(o.caseId)) out.caseId = o.caseId;
    else details.push('caseId must be a uuid');
  }
  if (has(o, 'myRole') && o.myRole !== undefined) {
    if (oneOf(ASSIGNMENT_ROLES, o.myRole)) out.myRole = o.myRole;
    else details.push(`myRole must be one of ${ASSIGNMENT_ROLES.join(', ')}`);
  }
  return details.length ? { ok: false, details } : { ok: true, value: out };
}

export function validateCallAnswerInput(body: unknown): Result<CallAnswerInput> {
  const o = isObj(body) ? body : {};
  if (!has(o, 'answeredAt') || o.answeredAt === undefined || o.answeredAt === null) return { ok: true, value: {} };
  if (typeof o.answeredAt !== 'string' || Number.isNaN(Date.parse(o.answeredAt))) {
    return { ok: false, details: ['answeredAt must be a time'] };
  }
  return { ok: true, value: { answeredAt: o.answeredAt } };
}
