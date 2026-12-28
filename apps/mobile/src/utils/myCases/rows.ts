// apps/mobile/src/utils/myCases/rows.ts
// My cases (docs/features/my-cases/contract.md, Sync): the synced rows as the shared types.
// PowerSync hands every column back as text or a number: booleans are 0/1, jsonb is JSON text,
// times may come with a space instead of a `T`. Pure: no React Native imports.

import {
  ASSIGNMENT_ROLES,
  CALL_GAPS,
  PACKING_MODES,
  PEOPLE_MODES,
  ROOM_TEAM_ROLES,
  assistantRulesOf,
  specialtyMinutesOf,
  CASE_STYLES,
  DAY_ARRANGED_BY,
  ANESTHESIA_SOURCES,
  DEFAULT_CASE_SETTINGS,
  ITINERARIES,
  ORG_SCOPE,
  emptyDraft,
  type AssignmentRole,
  type AssignmentRow,
  type CallRow,
  type CaseSettings,
  type CaseStatus,
  type DraftData,
  type LocalStaffRow,
  type MissionRole,
  type PlanTeamSlot,
} from '@firstline/shared/my-cases';

type Raw = Record<string, unknown>;

const text = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const int = (v: unknown): number | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.trunc(v);
  if (typeof v === 'string' && /^-?\d+$/.test(v)) return Number(v);
  return null;
};
const bool = (v: unknown): boolean => v === 1 || v === true || v === '1' || v === 'true';
const oneOf = <T extends string>(list: readonly T[], v: unknown, fallback: T): T =>
  typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : fallback;

/** A synced time (`2026-12-13 11:46:22.995Z` or ISO) as ISO, or null. */
export function isoTime(v: unknown): string | null {
  const s = text(v);
  if (!s) return null;
  const t = s.includes('T') ? s : s.replace(' ', 'T');
  const ms = Date.parse(t);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

/** The mission key a synced row belongs to: its mission id, or `org`. */
export const scopeOfRow = (missionId: unknown): string => text(missionId) ?? ORG_SCOPE;

export interface PhoneCase {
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
  createdById: string | null;
  createdAt: string;
  /** Round 2 (Q38): set by the server when the case starts and ends. */
  startedAt?: string | null;
  endedAt?: string | null;
}

const CASE_STATUSES: readonly CaseStatus[] = ['planned', 'running', 'recovery', 'signed'];

export function caseFromRow(r: Raw): PhoneCase | null {
  const id = text(r.id);
  const patientId = text(r.patient_id);
  if (!id || !patientId) return null;
  return {
    id,
    patientId,
    missionId: text(r.mission_id),
    operation: text(r.operation) ?? '',
    hospital: text(r.hospital),
    status: oneOf(CASE_STATUSES, r.status, 'planned'),
    plannedOn: text(r.planned_on)?.slice(0, 10) ?? null,
    room: text(r.room),
    listPosition: int(r.list_position),
    plannedMinutes: int(r.planned_minutes),
    standby: bool(r.standby),
    confirmedAt: isoTime(r.confirmed_at),
    confirmedByName: text(r.confirmed_by_name),
    cancelledAt: isoTime(r.cancelled_at),
    cancelledByName: text(r.cancelled_by_name),
    cancelReason: text(r.cancel_reason),
    createdById: text(r.created_by_id),
    createdAt: isoTime(r.created_at) ?? new Date(0).toISOString(),
    startedAt: isoTime(r.started_at),
    endedAt: isoTime(r.ended_at),
  };
}

export function assignmentFromRow(r: Raw): AssignmentRow | null {
  const id = text(r.id);
  const caseId = text(r.case_id);
  if (!id || !caseId) return null;
  return {
    id,
    caseId,
    patientId: text(r.patient_id) ?? '',
    missionId: text(r.mission_id),
    userId: text(r.user_id),
    name: text(r.name) ?? '',
    localStaffId: text(r.local_staff_id),
    role: oneOf(ASSIGNMENT_ROLES, r.role, 'nurse'),
    state: r.state === 'asked' ? 'asked' : 'on',
    via: oneOf(['self', 'planner', 'call'] as const, r.via, 'planner'),
    addedById: text(r.added_by_id),
    addedByName: text(r.added_by_name),
    publishedAt: isoTime(r.published_at),
    removedAt: isoTime(r.removed_at),
    removedByName: text(r.removed_by_name),
    createdAt: isoTime(r.created_at) ?? new Date(0).toISOString(),
    updatedAt: isoTime(r.updated_at) ?? new Date(0).toISOString(),
  };
}

export function callFromRow(r: Raw): CallRow | null {
  const id = text(r.id);
  const caseId = text(r.case_id);
  if (!id || !caseId) return null;
  const reason = text(r.close_reason);
  return {
    id,
    caseId,
    patientId: text(r.patient_id) ?? '',
    missionId: text(r.mission_id),
    gap: oneOf(CALL_GAPS, r.gap, 'surgeon'),
    sentById: text(r.sent_by_id),
    sentByName: text(r.sent_by_name),
    sentAt: isoTime(r.sent_at) ?? new Date(0).toISOString(),
    recipientCount: int(r.recipient_count) ?? 0,
    closedAt: isoTime(r.closed_at),
    closedByName: text(r.closed_by_name),
    closeReason: reason === 'filled' || reason === 'withdrawn' || reason === 'expired' ? reason : null,
  };
}

function jsonValue(v: unknown): unknown {
  if (typeof v !== 'string' || v === '') return v ?? null;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
}

const clock = (v: unknown, fallback: string): string => {
  const s = text(v);
  return s && /^\d{2}:\d{2}$/.test(s) ? s : fallback;
};

function jsonList(v: unknown): string[] {
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string');
  if (typeof v !== 'string' || v === '') return [];
  try {
    const parsed = JSON.parse(v);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** A mission's case settings; no row = the defaults (contract: mission_case_settings). */
export function settingsFromRow(r: Raw | null | undefined): CaseSettings {
  if (!r) return { ...DEFAULT_CASE_SETTINGS, rooms: [] };
  const fill = int(r.fill_target_percent);
  return {
    ...DEFAULT_CASE_SETTINGS,
    style: oneOf(CASE_STYLES, r.style, DEFAULT_CASE_SETTINGS.style),
    itinerary: oneOf(ITINERARIES, r.itinerary, DEFAULT_CASE_SETTINGS.itinerary),
    dayArrangedBy: oneOf(DAY_ARRANGED_BY, r.day_arranged_by, DEFAULT_CASE_SETTINGS.dayArrangedBy),
    anesthesiaSource: oneOf(ANESTHESIA_SOURCES, r.anesthesia_source, DEFAULT_CASE_SETTINGS.anesthesiaSource),
    timeZone: text(r.time_zone),
    rooms: jsonList(r.rooms),
    reminderTime: text(r.reminder_time) ?? DEFAULT_CASE_SETTINGS.reminderTime,
    reminderPush: r.reminder_push == null ? DEFAULT_CASE_SETTINGS.reminderPush : bool(r.reminder_push),
    // Round 2 (contract: Round 2, Settings).
    dayStart: clock(r.day_start, DEFAULT_CASE_SETTINGS.dayStart),
    dayEnd: clock(r.day_end, DEFAULT_CASE_SETTINGS.dayEnd),
    assistantRules: assistantRulesOf(jsonValue(r.assistant_rules)),
    peopleMode: oneOf(PEOPLE_MODES, r.people_mode, DEFAULT_CASE_SETTINGS.peopleMode),
    packing: oneOf(PACKING_MODES, r.packing, DEFAULT_CASE_SETTINGS.packing),
    fillTargetPercent: fill !== null && fill >= 50 && fill <= 100 ? fill : DEFAULT_CASE_SETTINGS.fillTargetPercent,
    useClearingPlan: r.use_clearing_plan == null ? DEFAULT_CASE_SETTINGS.useClearingPlan : bool(r.use_clearing_plan),
    specialtyMinutes: specialtyMinutesOf(jsonValue(r.specialty_minutes)),
  };
}

/** A published room team slot (round 2, Q37) with its mission key and day. */
export interface PhoneTeamSlot extends PlanTeamSlot {
  scopeKey: string;
  day: string;
}

export function teamSlotFromRow(r: Raw): PhoneTeamSlot | null {
  const day = text(r.day)?.slice(0, 10);
  const room = text(r.room);
  const role = oneOf(ROOM_TEAM_ROLES, r.role, 'surgeon');
  if (!day || !room || !text(r.role)) return null;
  return {
    scopeKey: text(r.scope_key) ?? scopeOfRow(r.mission_id),
    day,
    room,
    role,
    userId: text(r.user_id),
    localStaffId: text(r.local_staff_id),
    name: text(r.name) ?? '',
  };
}

/** A current mission membership (round 2, Q24); left members are dropped. */
export function memberFromRow(r: Raw): { missionId: string; userId: string } | null {
  const missionId = text(r.mission_id);
  const userId = text(r.user_id);
  if (!missionId || !userId || text(r.left_at)) return null;
  return { missionId, userId };
}

export function localStaffFromRow(r: Raw): LocalStaffRow | null {
  const id = text(r.id);
  const name = text(r.name);
  if (!id || !name) return null;
  return { id, missionId: text(r.mission_id), name, role: text(r.role), active: r.active == null ? true : bool(r.active) };
}

export interface PhoneMissionRole {
  scopeKey: string;
  userId: string;
  role: MissionRole;
}

export function missionRoleFromRow(r: Raw): PhoneMissionRole | null {
  const userId = text(r.user_id);
  const role = r.role === 'planner' || r.role === 'anesthesia_lead' ? r.role : null;
  if (!userId || !role) return null;
  return { scopeKey: text(r.scope_key) ?? scopeOfRow(r.mission_id), userId, role };
}

export interface PhoneDraft {
  id: string;
  missionId: string | null;
  scopeKey: string;
  day: string;
  data: DraftData;
  editedById: string | null;
  editedByName: string | null;
  editedAt: string | null;
  editedOn: 'web' | 'phone';
}

/** The draft's JSON, read leniently: a broken or missing value is an empty draft. */
export function draftDataOf(v: unknown, fallbackBaseAt: string): DraftData {
  let parsed: unknown = v;
  if (typeof v === 'string') {
    try {
      parsed = JSON.parse(v);
    } catch {
      parsed = null;
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return emptyDraft(fallbackBaseAt);
  const o = parsed as Record<string, unknown>;
  const isRecord = (x: unknown): x is Record<string, never> => !!x && typeof x === 'object' && !Array.isArray(x);
  const out: DraftData = {
    version: 1,
    baseAt: typeof o.baseAt === 'string' ? o.baseAt : fallbackBaseAt,
    cases: isRecord(o.cases) ? (o.cases as DraftData['cases']) : {},
    assignments: isRecord(o.assignments) ? (o.assignments as DraftData['assignments']) : {},
  };
  // Round 2 (Q37): room team changes; drafts saved before round 2 have none.
  if (isRecord(o.roomTeams) && Object.keys(o.roomTeams).length) out.roomTeams = o.roomTeams as NonNullable<DraftData['roomTeams']>;
  return out;
}

export function draftFromRow(r: Raw): PhoneDraft | null {
  const id = text(r.id);
  const day = text(r.day)?.slice(0, 10);
  if (!id || !day) return null;
  const editedAt = isoTime(r.edited_at);
  return {
    id,
    missionId: text(r.mission_id),
    scopeKey: text(r.scope_key) ?? scopeOfRow(r.mission_id),
    day,
    data: draftDataOf(r.data, editedAt ?? new Date(0).toISOString()),
    editedById: text(r.edited_by_id),
    editedByName: text(r.edited_by_name),
    editedAt,
    editedOn: r.edited_on === 'phone' ? 'phone' : 'web',
  };
}

/** Role words people read (never the stored value). */
export const ROLE_WORDS: Record<AssignmentRole, string> = {
  surgeon: 'Surgeon',
  assistant: 'Assistant',
  anesthesia_provider: 'Anesthesia',
  supervisor: 'Anesthesia supervisor',
  nurse: 'Nurse',
};

export const STATUS_WORDS: Record<CaseStatus, string> = {
  planned: 'Planned',
  running: 'Running',
  recovery: 'Recovery',
  signed: 'Signed',
};
