// apps/mobile/src/hooks/useMyCases.ts
// Everything My cases and the Theatre list read, from the synced tables (contract: Sync), so
// both screens work offline: cases, their people and calls, each mission's settings, markers
// and local staff, the planner's drafts, patient names and the accounts a planner can pick;
// round 2 adds room teams, mission members and the accounts' photos (faces, Q31).
import { useMemo } from 'react';
import { usePowerSyncQuery } from './powersync';
import { todayIn, scopeKeyOf, type AssignmentRow, type CallRow, type CaseSettings, type LocalStaffRow, type PlanTeamSlot } from '@firstline/shared/my-cases';
import {
  assignmentFromRow,
  callFromRow,
  caseFromRow,
  draftFromRow,
  localStaffFromRow,
  memberFromRow,
  missionRoleFromRow,
  teamSlotFromRow,
  settingsFromRow,
  scopeOfRow,
  type PhoneCase,
  type PhoneDraft,
  type PhoneMissionRole,
  type PhoneTeamSlot,
} from '../utils/myCases/rows';
import { useFacePhotos } from './useFacePhotos';
import { buildItems, type CaseItem, type PatientNames } from '../utils/myCases/list';
import { PATIENT_SPECIALTIES_KEY, USER_SPECIALTIES_KEY, patientSpecialtiesColumn, userSpecialtiesColumn } from '../db/specialtySql';

export interface MissionInfo {
  id: string;
  name: string;
  status: string | null;
  startDate: string | null;
  endDate: string | null;
}

export interface PersonInfo {
  id: string;
  name: string;
  accountType: string | null;
  specialties: string[];
  /** Current missions: `team_members` rows (round 2), else the `users.missions` copy. */
  missions: string[];
  /** A photo address the phone can load, or null (initials then). */
  image: string | null;
}

export interface MyCasesData {
  loading: boolean;
  cases: PhoneCase[];
  assignments: AssignmentRow[];
  calls: CallRow[];
  patients: Map<string, PatientNames>;
  missions: MissionInfo[];
  people: PersonInfo[];
  roles: PhoneMissionRole[];
  drafts: PhoneDraft[];
  settingsOf: (missionId: string | null) => CaseSettings;
  localStaffOf: (missionId: string | null) => LocalStaffRow[];
  todayOf: (missionId: string | null) => string;
  /** All cases as list items, `today` per case from its mission's time zone. */
  items: CaseItem[];
  draftOf: (missionId: string | null, day: string) => PhoneDraft | null;
  /** Every draft of one mission key (newest per day). */
  draftsOf: (missionId: string | null) => PhoneDraft[];
  nameOf: (userId: string) => string | null;
  /** The account's photo address the phone can load (staff only), or null. */
  imageOf: (userId: string | null | undefined) => string | null;
  /** Published room team slots of a mission key and day (round 2, Q37). */
  teamSlotsOf: (missionId: string | null, day: string) => PlanTeamSlot[];
  /** Every published team slot of a mission key, by day. */
  teamDaysOf: (missionId: string | null) => Map<string, PlanTeamSlot[]>;
}

const jsonList = (v: unknown): string[] => {
  if (typeof v !== 'string' || !v) return [];
  try {
    const p = JSON.parse(v);
    return Array.isArray(p) ? p.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

export function useMyCases(enabled = true): MyCasesData {
  const opts = { enabled };
  const casesQ = usePowerSyncQuery<Record<string, unknown>>('SELECT * FROM case_list', [], opts);
  const assignQ = usePowerSyncQuery<Record<string, unknown>>('SELECT * FROM case_assignments', [], opts);
  const callsQ = usePowerSyncQuery<Record<string, unknown>>('SELECT * FROM case_calls WHERE closed_at IS NULL', [], opts);
  const settingsQ = usePowerSyncQuery<Record<string, unknown>>('SELECT * FROM mission_case_settings', [], opts);
  const rolesQ = usePowerSyncQuery<Record<string, unknown>>('SELECT * FROM mission_roles', [], opts);
  const staffQ = usePowerSyncQuery<Record<string, unknown>>('SELECT * FROM mission_local_staff', [], opts);
  const draftsQ = usePowerSyncQuery<Record<string, unknown>>('SELECT * FROM case_list_drafts', [], opts);
  const teamsQ = usePowerSyncQuery<Record<string, unknown>>('SELECT * FROM case_room_teams', [], opts);
  const membersQ = usePowerSyncQuery<Record<string, unknown>>('SELECT mission_id, user_id, left_at FROM team_members WHERE left_at IS NULL', [], opts);
  const missionsQ = usePowerSyncQuery<Record<string, unknown>>(
    'SELECT id, name, status, start_date, end_date FROM missions ORDER BY start_date DESC',
    [],
    opts,
  );
  const listQ = usePowerSyncQuery<Record<string, unknown>>(
    `SELECT id, first_name, last_name, status, ${patientSpecialtiesColumn()}, mission_id FROM patient_list WHERE id IN (SELECT patient_id FROM case_list) OR status = ?`,
    ['Pre-Op / Cleared'],
    opts,
  );
  const chartsQ = usePowerSyncQuery<Record<string, unknown>>(
    'SELECT id, first_name, last_name, status FROM patients WHERE id IN (SELECT patient_id FROM case_list)',
    [],
    opts,
  );
  // The people a planner can put on a case. Rights are decided by the server: the account word
  // isn't read here (db/accountTypeSql.ts holds the one place that compares it).
  const usersQ = usePowerSyncQuery<Record<string, unknown>>(
    `SELECT id, first_name, last_name, ${userSpecialtiesColumn()}, missions, authorized FROM users`,
    [],
    opts,
  );

  const missionIds = useMemo(() => (missionsQ.data ?? []).map((r) => String(r.id)), [missionsQ.data]);
  const photoOf = useFacePhotos(missionIds, enabled);

  return useMemo(() => {
    const cases = (casesQ.data ?? []).map(caseFromRow).filter((c): c is PhoneCase => !!c);
    const assignments = (assignQ.data ?? []).map(assignmentFromRow).filter((a): a is AssignmentRow => !!a);
    const calls = (callsQ.data ?? []).map(callFromRow).filter((c): c is CallRow => !!c);
    const settingsByScope = new Map<string, CaseSettings>();
    for (const r of settingsQ.data ?? []) settingsByScope.set(String(r.scope_key ?? scopeOfRow(r.mission_id)), settingsFromRow(r));
    const roles = (rolesQ.data ?? []).map(missionRoleFromRow).filter((r): r is PhoneMissionRole => !!r);
    const staffByScope = new Map<string, LocalStaffRow[]>();
    for (const r of staffQ.data ?? []) {
      const s = localStaffFromRow(r);
      if (!s) continue;
      const key = String(r.scope_key ?? scopeOfRow(r.mission_id));
      staffByScope.set(key, [...(staffByScope.get(key) ?? []), s]);
    }
    const drafts = (draftsQ.data ?? []).map(draftFromRow).filter((d): d is PhoneDraft => !!d);
    const patients = new Map<string, PatientNames>();
    for (const r of listQ.data ?? []) {
      patients.set(String(r.id), {
        firstName: String(r.first_name ?? ''),
        lastName: String(r.last_name ?? ''),
        status: typeof r.status === 'string' ? r.status : null,
        specialties: jsonList(r[PATIENT_SPECIALTIES_KEY]),
        missionId: typeof r.mission_id === 'string' && r.mission_id ? r.mission_id : null,
      });
    }
    for (const r of chartsQ.data ?? []) {
      const old = patients.get(String(r.id));
      patients.set(String(r.id), {
        firstName: String(r.first_name ?? ''),
        lastName: String(r.last_name ?? ''),
        status: typeof r.status === 'string' ? r.status : old?.status ?? null,
        specialties: old?.specialties ?? [],
        missionId: old?.missionId ?? null,
      });
    }
    const missions: MissionInfo[] = (missionsQ.data ?? []).map((r) => ({
      id: String(r.id),
      name: String(r.name ?? 'Mission'),
      status: typeof r.status === 'string' ? r.status : null,
      startDate: typeof r.start_date === 'string' ? r.start_date.slice(0, 10) : null,
      endDate: typeof r.end_date === 'string' ? r.end_date.slice(0, 10) : null,
    }));
    const memberOf = new Map<string, string[]>();
    for (const r of membersQ.data ?? []) {
      const m = memberFromRow(r);
      if (m) memberOf.set(m.userId, [...(memberOf.get(m.userId) ?? []), m.missionId]);
    }
    const hasMembers = memberOf.size > 0;
    const people: PersonInfo[] = (usersQ.data ?? [])
      .filter((r) => r.authorized === 1 || r.authorized === true || r.authorized === '1')
      .map((r) => ({
        id: String(r.id),
        name: [r.first_name, r.last_name].filter((x) => typeof x === 'string' && x).join(' ') || 'Unnamed',
        accountType: null,
        specialties: jsonList(r[USER_SPECIALTIES_KEY]),
        missions: hasMembers ? memberOf.get(String(r.id)) ?? [] : jsonList(r.missions),
        // Photos come as URLs from the server (useFacePhotos), never from the synced key.
        image: photoOf(String(r.id)),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const slots = (teamsQ.data ?? []).map(teamSlotFromRow).filter((t): t is PhoneTeamSlot => !!t);
    const plain = ({ scopeKey: _s, day: _d, ...slot }: PhoneTeamSlot): PlanTeamSlot => slot;
    const settingsOf = (missionId: string | null) => settingsByScope.get(scopeKeyOf(missionId)) ?? settingsFromRow(null);
    const todayOf = (missionId: string | null) => todayIn(settingsOf(missionId).timeZone);
    const byMissionToday = new Map<string, string>();
    const items: CaseItem[] = [];
    const groups = new Map<string, PhoneCase[]>();
    for (const c of cases) groups.set(scopeKeyOf(c.missionId), [...(groups.get(scopeKeyOf(c.missionId)) ?? []), c]);
    for (const [scope, list] of groups) {
      const today = todayOf(scope === 'org' ? null : scope);
      byMissionToday.set(scope, today);
      items.push(...buildItems({ cases: list, assignments, calls, patients, today }));
    }
    const nameById = new Map(people.map((p) => [p.id, p.name]));
    const newestPerDay = (scope: string) => {
      const byDay = new Map<string, PhoneDraft>();
      for (const d of drafts) {
        if (d.scopeKey !== scope) continue;
        const cur = byDay.get(d.day);
        if (!cur || (d.editedAt ?? '') > (cur.editedAt ?? '')) byDay.set(d.day, d);
      }
      return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day));
    };
    return {
      loading: casesQ.data === undefined && enabled,
      cases,
      assignments,
      calls,
      patients,
      missions,
      people,
      roles,
      drafts,
      settingsOf,
      localStaffOf: (missionId) => (staffByScope.get(scopeKeyOf(missionId)) ?? []).filter((s) => s.active),
      todayOf,
      items,
      draftOf: (missionId, day) => {
        const scope = scopeKeyOf(missionId);
        const list = drafts.filter((d) => d.scopeKey === scope && d.day === day);
        list.sort((a, b) => (b.editedAt ?? '').localeCompare(a.editedAt ?? ''));
        return list[0] ?? null;
      },
      draftsOf: (missionId) => newestPerDay(scopeKeyOf(missionId)),
      nameOf: (userId) => nameById.get(userId) ?? null,
      imageOf: photoOf,
      teamSlotsOf: (missionId, day) => slots.filter((t) => t.scopeKey === scopeKeyOf(missionId) && t.day === day).map(plain),
      teamDaysOf: (missionId) => {
        const out = new Map<string, PlanTeamSlot[]>();
        for (const t of slots) if (t.scopeKey === scopeKeyOf(missionId)) out.set(t.day, [...(out.get(t.day) ?? []), plain(t)]);
        return out;
      },
    };
  }, [
    enabled,
    casesQ.data,
    assignQ.data,
    callsQ.data,
    settingsQ.data,
    rolesQ.data,
    staffQ.data,
    draftsQ.data,
    teamsQ.data,
    membersQ.data,
    missionsQ.data,
    listQ.data,
    chartsQ.data,
    usersQ.data,
    photoOf,
  ]);
}
