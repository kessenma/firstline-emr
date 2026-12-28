// packages/shared/src/my-cases/round2.test.ts
// Round 2 of My cases (contract: Round 2): settings, durations, room teams, drafts, validators.

import { describe, expect, test } from 'bun:test';
import {
  DEFAULT_CASE_SETTINGS,
  assistantRulesOf,
  displayTimeZone,
  mergeCaseSettings,
  specialtyMinutesOf,
  validateCallAnswerInput,
  validateClearingPlanInput,
  validateRoomTeamCopyInput,
  validateRoomTeamInput,
  validateSettingsInput,
  validateStartTodayInput,
  validateTimeDisplayPatch,
} from './api';
import { applyDraftTeams, draftChangeCount, mergeDrafts, readDraftData, type DraftData } from './draft';
import { DURATION_FALLBACK_MINUTES, durationStats, expectedMinutes, medianMinutes, normaliseOperation } from './durations';
import { applyTeamChanges, samePerson, teamDuplicates, teamFillFor, teamsFromSlots, type TeamPersonRef } from './roomTeams';
import { decide, type CaseActor } from './rules';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const C1 = '33333333-3333-4333-8333-333333333333';
const P1 = '44444444-4444-4444-8444-444444444444';
const stamp = (at: string, by = U1) => ({ by, byName: 'Made Up', at });

describe('settings', () => {
  test('round 2 defaults', () => {
    expect(DEFAULT_CASE_SETTINGS.dayStart).toBe('08:00');
    expect(DEFAULT_CASE_SETTINGS.dayEnd).toBe('16:00');
    expect(DEFAULT_CASE_SETTINGS.peopleMode).toBe('room_teams');
    expect(DEFAULT_CASE_SETTINGS.packing).toBe('spread');
    expect(DEFAULT_CASE_SETTINGS.fillTargetPercent).toBe(80);
    expect(DEFAULT_CASE_SETTINGS.useClearingPlan).toBe(true);
    expect(Object.values(DEFAULT_CASE_SETTINGS.assistantRules).every((r) => r.on && r.weight === 3)).toBe(true);
  });

  test('validator takes the new fields and refuses bad ones', () => {
    const ok = validateSettingsInput({
      missionId: null,
      dayStart: '07:30',
      dayEnd: '15:00',
      assistantRules: { youngestFirst: { on: false } },
      peopleMode: 'by_load',
      packing: 'fill',
      fillTargetPercent: 90,
      useClearingPlan: false,
      specialtyMinutes: { Orthopedics: 120 },
    });
    expect(ok.ok).toBe(true);
    const bad = validateSettingsInput({
      missionId: null,
      dayStart: '16:00',
      dayEnd: '08:00',
      assistantRules: { nope: { on: true } },
      fillTargetPercent: 20,
      specialtyMinutes: { Ortho: 0 },
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.details.length).toBe(4);
  });

  test('merge keeps rules left out', () => {
    const merged = mergeCaseSettings({ ...DEFAULT_CASE_SETTINGS }, {
      missionId: null,
      assistantRules: { keepStandby: { weight: 5 } },
    });
    expect(merged.assistantRules.keepStandby).toEqual({ on: true, weight: 5 });
    expect(merged.assistantRules.youngestFirst).toEqual({ on: true, weight: 3 });
  });

  test('stored values are read safely', () => {
    expect(assistantRulesOf({ complexEarly: { on: false, weight: 9 } }).complexEarly).toEqual({ on: false, weight: 3 });
    expect(specialtyMinutesOf({ ' Spine ': 200, Bad: -1, Long: 99999 })).toEqual({ Spine: 200 });
  });
});

describe('durations', () => {
  test('normalises operations', () => {
    expect(normaliseOperation('  Knee   ARTHROSCOPY ')).toBe('knee arthroscopy');
  });
  test('median', () => {
    expect(medianMinutes([30, 90, 60])).toBe(60);
    expect(medianMinutes([30, 60, 90, 100])).toBe(75);
  });
  test('surgeon median from 3 cases, else operation, else specialty, else 60', () => {
    const at = (h: number, m: number) => `2026-12-0${h}T${String(m).padStart(2, '0')}:00:00.000Z`;
    const rows = [
      { operation: 'Hip', surgeonIds: [U1], startedAt: at(1, 8), endedAt: at(1, 9) },
      { operation: 'hip ', surgeonIds: [U1], startedAt: at(2, 8), endedAt: at(2, 10) },
      { operation: 'HIP', surgeonIds: [U1], startedAt: at(3, 8), endedAt: at(3, 11) },
      { operation: 'Hip', surgeonIds: [U2], startedAt: at(4, 8), endedAt: at(4, 12) },
    ];
    const t = durationStats(rows);
    expect(t.operationSurgeon).toEqual([{ operationKey: 'hip', surgeonId: U1, minutes: 120, count: 3 }]);
    expect(t.operation).toEqual([{ operationKey: 'hip', surgeonId: null, minutes: 150, count: 4 }]);
    const table = { ...t, specialtyMinutes: { Spine: 200 } };
    expect(expectedMinutes({ operation: 'Hip', surgeonId: U1 }, table).source).toBe('operation_surgeon');
    expect(expectedMinutes({ operation: 'Hip', surgeonId: U2 }, table)).toEqual({ minutes: 150, source: 'operation', basedOn: 4 });
    expect(expectedMinutes({ operation: 'Disc', specialties: ['spine'] }, table)).toEqual({ minutes: 200, source: 'specialty', basedOn: 0 });
    expect(expectedMinutes({ operation: 'Disc' }, table).minutes).toBe(DURATION_FALLBACK_MINUTES);
    expect(expectedMinutes({ operation: 'Hip', plannedMinutes: 45 }, table).source).toBe('planned');
  });
});

describe('room teams', () => {
  const team = [
    { room: 'Room 1', role: 'surgeon' as const, userId: U1, localStaffId: null, name: 'Dr A' },
    { room: 'Room 1', role: 'anesthesia' as const, userId: null, localStaffId: null, name: 'Typed Name' },
  ];
  test('fills only empty roles and never adds a person twice', () => {
    expect(teamFillFor([], team).map((a) => a.role)).toEqual(['surgeon', 'anesthesia_provider']);
    expect(teamFillFor([{ userId: U2, role: 'surgeon' }], team).map((a) => a.role)).toEqual(['anesthesia_provider']);
    expect(teamFillFor([{ userId: U1, role: 'assistant' }], team).map((a) => a.role)).toEqual(['anesthesia_provider']);
    expect(teamFillFor([{ userId: null, role: 'supervisor' }], team).map((a) => a.role)).toEqual(['surgeon']);
  });
  test('groups slots by room', () => {
    const [t] = teamsFromSlots(null, '2026-12-29', team);
    expect(t.surgeon?.name).toBe('Dr A');
    expect(t.assistant).toBeNull();
  });
});

describe('one person, one role of a room team (S2d)', () => {
  const omar: TeamPersonRef = { userId: 'u-omar', localStaffId: null, name: 'Omar' };
  const sara: TeamPersonRef = { userId: 'u-sara', localStaffId: null, name: 'Sara' };
  const nurse: TeamPersonRef = { userId: null, localStaffId: 'ls-1', name: 'Rana' };

  test('the same person: account, local staff, or the same written name when neither', () => {
    expect(samePerson(omar, { userId: 'u-omar', name: 'Dr Omar' })).toBe(true);
    expect(samePerson(omar, sara)).toBe(false);
    expect(samePerson(nurse, { localStaffId: 'ls-1', name: 'R.' })).toBe(true);
    expect(samePerson({ name: 'Made-up Helper ' }, { name: 'made-up helper' })).toBe(true);
    // A written name is not an account of the same name.
    expect(samePerson({ name: 'Omar' }, omar)).toBe(false);
  });

  test('duplicates: each later role naming someone an earlier role holds', () => {
    expect(teamDuplicates({ surgeon: omar, anesthesia: nurse, assistant: omar })).toEqual([{ role: 'assistant', heldAs: 'surgeon', name: 'Omar' }]);
    expect(teamDuplicates({ surgeon: omar, assistant: sara })).toEqual([]);
  });

  test('Same team as yesterday onto a team that already has him: the second role is skipped', () => {
    const out = applyTeamChanges({ assistant: omar }, { surgeon: omar, anesthesia: nurse });
    expect(out.kept).toEqual({ anesthesia: nurse });
    expect(out.skipped).toEqual([{ role: 'surgeon', heldAs: 'assistant', name: 'Omar' }]);
    expect(out.team).toEqual({ assistant: omar, anesthesia: nurse });
  });

  test('a source day that named him twice copies him once', () => {
    const out = applyTeamChanges({}, { surgeon: omar, assistant: omar });
    expect(out.kept).toEqual({ surgeon: omar });
    expect(out.skipped).toEqual([{ role: 'assistant', heldAs: 'surgeon', name: 'Omar' }]);
  });

  test('replacing someone, or moving them between roles in one change, is not a duplicate', () => {
    expect(applyTeamChanges({ surgeon: omar, assistant: sara }, { surgeon: sara, assistant: omar }).skipped).toEqual([]);
    expect(applyTeamChanges({ surgeon: omar }, { surgeon: null, assistant: omar }).kept).toEqual({ surgeon: null, assistant: omar });
  });

  test('a replacement that is itself skipped undoes the change that would leave someone twice', () => {
    // Omar would replace Sara as surgeon, leaving assistant (Omar now) to the nurse; but the nurse
    // already holds anesthesia, so she is skipped, and Omar can't be surgeon while still assistant.
    const out = applyTeamChanges({ surgeon: sara, anesthesia: nurse, assistant: omar }, { surgeon: omar, assistant: nurse });
    expect(teamDuplicates(out.team)).toEqual([]);
    expect(out.skipped.map((s) => s.role).sort()).toEqual(['assistant', 'surgeon']);
    expect(out.team).toEqual({ surgeon: sara, anesthesia: nurse, assistant: omar });
  });
});

describe('drafts', () => {
  const base: DraftData = { version: 1, baseAt: '2026-12-28T08:00:00.000Z', cases: {}, assignments: {} };
  test('reasons are read, trimmed and capped; publish shape unchanged', () => {
    const r = readDraftData({
      ...base,
      cases: {
        [C1]: {
          new: { patientId: P1, operation: 'Hip', reasons: [' Youngest first ', '', 'b', 'c', 'd', 'e', 'f'], stamp: stamp('2026-12-28T09:00:00Z') },
          fields: {},
          stamps: {},
        },
      },
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.draft.cases[C1].new?.reasons).toEqual(['Youngest first', 'b', 'c', 'd', 'e']);
  });
  test('room teams: read, merge by stamp, count, apply', () => {
    const a = readDraftData({
      ...base,
      roomTeams: { 'Room 1': { slots: { surgeon: { userId: U1, name: 'Dr A' } }, stamps: { surgeon: stamp('2026-12-28T09:00:00Z') } } },
    });
    const b = readDraftData({
      ...base,
      roomTeams: { 'Room 1': { slots: { surgeon: null, assistant: { name: 'Typed' } }, stamps: { surgeon: stamp('2026-12-28T10:00:00Z'), assistant: stamp('2026-12-28T10:00:00Z') } } },
    });
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    const m = mergeDrafts(a.draft, b.draft, '2026-12-28T09:30:00Z');
    expect(m.roomTeams?.['Room 1'].slots.surgeon).toBeNull();
    expect(draftChangeCount(m)).toBe(2);
    const applied = applyDraftTeams([{ room: 'Room 1', role: 'surgeon', userId: U2, localStaffId: null, name: 'Live' }], m);
    expect(applied.map((s) => s.role)).toEqual(['assistant']);
    const bad = readDraftData({ ...base, roomTeams: { 'Room 1': { slots: { boss: { name: 'x' } }, stamps: {} } } });
    expect(bad.ok).toBe(false);
  });
});

describe('validators', () => {
  test('room team input', () => {
    expect(validateRoomTeamInput({ missionId: null, day: '2026-12-29', room: 'Room 1', surgeon: { userId: U1 } }).ok).toBe(true);
    expect(validateRoomTeamInput({ missionId: null, day: '2026-12-29', room: 'Room 1' }).ok).toBe(false);
    expect(validateRoomTeamInput({ missionId: null, day: '2026-12-29', room: 'Room 1', surgeon: {} }).ok).toBe(false);
    expect(validateRoomTeamCopyInput({ missionId: null, day: '2026-12-29', rooms: ['Room 1', 'Room 1'] })).toEqual({
      ok: true,
      value: { missionId: null, day: '2026-12-29', rooms: ['Room 1'] },
    });
  });
  test('clearing plan, start today, call answer, time display', () => {
    expect(validateClearingPlanInput({ plannedOperation: ' Hip ', plannedMinutes: 90 })).toEqual({
      ok: true,
      value: { plannedOperation: 'Hip', plannedMinutes: 90 },
    });
    expect(validateClearingPlanInput({ status: 'x' }).ok).toBe(false);
    expect(validateStartTodayInput({ operation: 'Hip', myRole: 'surgeon', caseId: C1 }).ok).toBe(true);
    expect(validateStartTodayInput({ caseId: 'nope' }).ok).toBe(false);
    expect(validateCallAnswerInput({})).toEqual({ ok: true, value: {} });
    expect(validateCallAnswerInput({ answeredAt: 'later' }).ok).toBe(false);
    expect(validateTimeDisplayPatch({ timeFormat: '24h', timeZoneMode: 'home', homeTimeZone: 'Asia/Amman' }).ok).toBe(true);
    expect(validateTimeDisplayPatch({ homeTimeZone: 'Mars/Base' }).ok).toBe(false);
    expect(displayTimeZone({ timeZoneMode: 'mission', homeTimeZone: null }, 'Asia/Amman', 'UTC')).toBe('Asia/Amman');
    expect(displayTimeZone({ timeZoneMode: 'home', homeTimeZone: null }, 'Asia/Amman', 'UTC')).toBe('UTC');
  });
});

describe('rules', () => {
  const actor = (o: Partial<CaseActor>): CaseActor => ({
    userId: U1,
    isAdmin: false,
    isClinician: false,
    isPlanner: false,
    isAnesthesiaLead: false,
    onCase: false,
    onCaseRoles: [],
    ...o,
  });
  const live = { settings: { style: 'pick_own' as const, dayArrangedBy: 'on_case' as const, anesthesiaSource: 'visiting' as const }, hasPlanner: false };
  const draft = { ...live, hasPlanner: true };
  test('set_room_team', () => {
    expect(decide('set_room_team', actor({ isClinician: true }), live)).toEqual({ allowed: true, via: 'live' });
    expect(decide('set_room_team', actor({}), live).allowed).toBe(false);
    expect(decide('set_room_team', actor({ isPlanner: true }), draft)).toMatchObject({ allowed: false, code: 'use_draft' });
    expect(decide('set_room_team', actor({ isClinician: true }), draft)).toMatchObject({ allowed: false, code: 'not_allowed' });
    expect(decide('set_room_team', actor({ isAnesthesiaLead: true }), { ...draft, role: 'anesthesia_provider' })).toMatchObject({ code: 'use_draft' });
  });
  test('start_new', () => {
    expect(decide('start_new', actor({ isClinician: true }), draft).allowed).toBe(true);
    expect(decide('start_new', actor({ isAdmin: true }), draft).allowed).toBe(true);
    expect(decide('start_new', actor({}), live).allowed).toBe(false);
  });
});
