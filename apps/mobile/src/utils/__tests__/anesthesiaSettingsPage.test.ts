// What the phone's Anesthesia settings page makes of the rows it holds and of the server's
// answers (utils/anesthesia/settingsPage.ts). Made-up people and a made-up mission; every
// number here is a test value.
import {
  ANESTHESIA_LEAD_MARKER,
  HELD_CHANGED_WHERE,
  adminHeldLines,
  leadLabelsOnPage,
  levelLine,
  missionAnesthesiaDefaults,
  type MissionAnesthesiaSettingsResponse,
} from '@firstline/shared/anesthesia';
import { LEAD_ROLES, MISSION_ROLE_LABELS } from '@firstline/shared/my-cases';
import { USER_SPECIALTIES_KEY } from '../../db/specialtySql';
import {
  drawsSettingsDoor,
  formatWhen,
  heldOnPhone,
  localStaffOnPhone,
  missionOnPage,
  settingsInForce,
  teamOnPhone,
} from '../anesthesia/settingsPage';

const M = 'a7c43f81-496d-5c26-ae53-97faf1ac3d5d';
const OTHER = 'b1d9a3c2-1f0e-4c1a-9b7e-2a4d6f8c0e11';
const defaults = missionAnesthesiaDefaults();
const OTHER_LEAD = LEAD_ROLES.find((role) => role !== ANESTHESIA_LEAD_MARKER)!;

/** The settings row as the phone's database hands it back: column names, 0/1, a spaced time. */
const heldRow = (over: Record<string, unknown> = {}) => ({
  id: 'row-1',
  mission_id: M,
  scope_key: M,
  drip_figure: 0,
  list_last_round: 1,
  recovery_round_minutes: 15,
  destinations: '[]',
  sheet_keepers: 'lead',
  updated_by_name: 'Made-up Lead',
  updated_at: '2027-01-01 10:00:00.000Z',
  ...over,
});

const answer = (over: { updatedAt?: string; dripFigure?: boolean; row?: boolean; who?: string } = {}): MissionAnesthesiaSettingsResponse => {
  const settings = { ...defaults, dripFigure: over.dripFigure ?? false };
  return {
    settings,
    row:
      over.row === false
        ? null
        : {
            ...settings,
            id: 'row-1',
            missionId: M,
            scopeKey: M,
            updatedById: 'u-lead',
            updatedByName: over.who ?? 'Made-up Lead',
            updatedAt: over.updatedAt ?? '2027-01-01T10:00:00.000Z',
            createdAt: '2027-01-01T08:00:00.000Z',
          },
    canEdit: true,
  };
};

describe('the settings in force', () => {
  it('no row and no answer: the built-in defaults, and nobody changed them', () => {
    expect(settingsInForce(null, null)).toEqual({ settings: defaults, ownRow: false, changedByName: null, changedAt: null });
  });

  it('the row this phone holds shows without any answer', () => {
    const inForce = settingsInForce(heldRow({ drip_figure: 1, recovery_round_minutes: 20 }), null);
    expect(inForce.settings.dripFigure).toBe(true);
    expect(inForce.settings.recoveryRoundMinutes).toBe(20);
    expect(inForce).toMatchObject({ ownRow: true, changedByName: 'Made-up Lead', changedAt: '2027-01-01T10:00:00.000Z' });
  });

  it("the server's newer answer is taken over the row the phone holds", () => {
    const inForce = settingsInForce(heldRow(), answer({ dripFigure: true, updatedAt: '2027-01-01T10:05:00.000Z', who: 'Made-up Admin' }));
    expect(inForce.settings.dripFigure).toBe(true);
    expect(inForce.changedByName).toBe('Made-up Admin');
  });

  it('a row that arrived after the answer is taken over the answer', () => {
    const inForce = settingsInForce(heldRow({ drip_figure: 1, updated_at: '2027-01-01 10:09:00.000Z', updated_by_name: 'Made-up Admin' }), answer());
    expect(inForce.settings.dripFigure).toBe(true);
    expect(inForce.changedByName).toBe('Made-up Admin');
  });

  it('with the same time the answer and the row say the same, and the answer is taken', () => {
    expect(settingsInForce(heldRow(), answer()).changedAt).toBe('2027-01-01T10:00:00.000Z');
  });

  it('an answer without a row never hides a row the phone holds', () => {
    const inForce = settingsInForce(heldRow({ drip_figure: 1 }), answer({ row: false }));
    expect(inForce.settings.dripFigure).toBe(true);
    expect(inForce.ownRow).toBe(true);
    expect(settingsInForce(null, answer({ row: false }))).toMatchObject({ ownRow: false, changedAt: null });
  });

  it('a time reads as day, month, year and the clock, and a value that is no time reads as nothing', () => {
    const shown = formatWhen('2027-01-01T10:05:00');
    expect(shown).toBe('1 Jan 2027, 10:05');
    expect(formatWhen('not a time')).toBe('');
    expect(formatWhen(null)).toBe('');
  });
});

describe('the mission on the page', () => {
  it('names the mission from its row, and says when it is completed', () => {
    expect(missionOnPage(M, { id: M, name: 'Made-up mission', status: 'active' }, 'Made-up clinic')).toEqual({ id: M, name: 'Made-up mission', completed: false });
    expect(missionOnPage(M, { id: M, name: 'Made-up mission', status: 'completed' }, 'Made-up clinic').completed).toBe(true);
  });

  it("an organization that keeps no missions is named by the organization's name", () => {
    expect(missionOnPage(null, null, 'Made-up clinic')).toEqual({ id: null, name: 'Made-up clinic', completed: false });
  });
});

describe('the team', () => {
  const user = (id: string, first: string, last: string, specialties: string[] = [], authorized: unknown = 1) => ({
    id,
    first_name: first,
    last_name: last,
    [USER_SPECIALTIES_KEY]: JSON.stringify(specialties),
    authorized,
  });
  const member = (userId: string, missionId = M, leftAt: string | null = null) => ({ mission_id: missionId, user_id: userId, kind: 'mission', left_at: leftAt });
  const marker = (userId: string, role: string, missionId = M) => ({ mission_id: missionId, scope_key: missionId, user_id: userId, role });

  const rows = {
    users: [
      user('u-surgeon', 'Made-up', 'Surgeon', ['Spine']),
      user('u-nurse', 'Made-up', 'Nurse', ['Anesthesia']),
      user('u-lead', 'Made-up', 'Lead', ['Anesthesia']),
      user('u-other', 'Made-up', 'Outsider', ['Anesthesia']),
      user('u-left', 'Made-up', 'Leaver'),
      user('u-pending', 'Made-up', 'Pending', [], 0),
      user('u-helper', 'Made-up', 'Helper'),
    ],
    members: [member('u-surgeon'), member('u-nurse'), member('u-lead'), member('u-other', OTHER), member('u-left', M, '2027-01-01'), member('u-pending'), member('u-helper')],
    markerRows: [marker('u-lead', ANESTHESIA_LEAD_MARKER), marker('u-surgeon', OTHER_LEAD), marker('u-helper', 'planner'), marker('u-nurse', ANESTHESIA_LEAD_MARKER, OTHER)],
  };
  const team = (levels: Parameters<typeof teamOnPhone>[0]['levels'] = null) => teamOnPhone({ missionId: M, ...rows, imageOf: () => null, levels });

  it("lists the mission's current, approved members only", () => {
    expect(team().map((p) => p.id).sort()).toEqual(['u-helper', 'u-lead', 'u-nurse', 'u-surgeon']);
  });

  it("is in the web page's order: the mission's lead, other leads, people holding Anesthesia, the rest", () => {
    expect(team().map((p) => p.id)).toEqual(['u-lead', 'u-surgeon', 'u-nurse', 'u-helper']);
  });

  it('gives a lead the label from the one file that spells it, and nobody else a label', () => {
    const byId = new Map(team().map((p) => [p.id, p]));
    expect(byId.get('u-lead')!.labels).toEqual([MISSION_ROLE_LABELS[ANESTHESIA_LEAD_MARKER].label]);
    expect(byId.get('u-lead')!.labels).toEqual(leadLabelsOnPage([ANESTHESIA_LEAD_MARKER]));
    expect(byId.get('u-surgeon')!.labels).toEqual([MISSION_ROLE_LABELS[OTHER_LEAD].label]);
    // A marker held on another mission, and a planner's marker, show no label here.
    expect(byId.get('u-nurse')!.labels).toEqual([]);
    expect(byId.get('u-helper')!.labels).toEqual([]);
  });

  it('holds no level without an answer of the server: the line is left out, never guessed', () => {
    expect(team().every((p) => p.level === null)).toBe(true);
  });

  it("takes each person's level from the server's answer, as it came", () => {
    const levels = {
      team: [
        { id: 'u-lead', name: 'Made-up Lead', image: null, specialties: ['Anesthesia'], level: 'Anesthesiologist', markers: [ANESTHESIA_LEAD_MARKER] },
        { id: 'u-nurse', name: 'Made-up Nurse', image: null, specialties: ['Anesthesia'], level: 'Nurse anesthetist, in training', markers: [] },
      ],
      localStaff: [],
    };
    const byId = new Map(team(levels).map((p) => [p.id, p]));
    expect(byId.get('u-lead')!.level).toBe('Anesthesiologist');
    expect(levelLine(byId.get('u-nurse')!.level!)).toBe('Level: Nurse anesthetist, in training');
    // A person the answer does not list keeps no level.
    expect(byId.get('u-surgeon')!.level).toBeNull();
  });

  it('an organization that keeps no missions has no team', () => {
    expect(teamOnPhone({ missionId: null, ...rows, imageOf: () => null, levels: null })).toEqual([]);
  });

  it("lists the mission's local staff that are in use, by name", () => {
    const staff = [
      { mission_id: M, scope_key: M, name: 'Zed Local', role: 'Recovery nurse', active: 1 },
      { mission_id: M, scope_key: M, name: 'Abe Local', role: null, active: 1 },
      { mission_id: M, scope_key: M, name: 'Gone Local', role: null, active: 0 },
      { mission_id: OTHER, scope_key: OTHER, name: 'Other Local', role: null, active: 1 },
    ];
    expect(localStaffOnPhone(staff, M)).toEqual([
      { name: 'Abe Local', role: null },
      { name: 'Zed Local', role: 'Recovery nurse' },
    ]);
  });
});

describe('what an admin holds', () => {
  const facts = { drugs: [], templates: [], limitTableId: null, clearanceRule: 'triage' as const };

  it("has the web page's lines in the web page's order, from the lists this phone holds", () => {
    const held = heldOnPhone({ drugRows: [], templateRows: [], limitTableId: null, clearanceRule: 'triage' });
    expect(held.map(({ where: _where, ...line }) => line)).toEqual(adminHeldLines(facts));
  });

  it("counts the organization's own rows as the web does", () => {
    const held = heldOnPhone({ drugRows: [{ active: 1 }, { active: 1 }, { active: 0 }], templateRows: [{ active: 1 }], limitTableId: null, clearanceRule: 'triage' });
    const web = adminHeldLines({ ...facts, drugs: [{ active: true }, { active: true }, { active: false }], templates: [{ active: true }] });
    expect(held.map((line) => line.value)).toEqual(web.map((line) => line.value));
  });

  it('leaves the clearance line out until the server answered', () => {
    const held = heldOnPhone({ drugRows: [], templateRows: [], limitTableId: null, clearanceRule: null });
    const webKeys = adminHeldLines(facts).map((line) => line.key);
    expect(webKeys).toContain('clearance');
    expect(held.map((line) => line.key)).toEqual(webKeys.filter((key) => key !== 'clearance'));
  });

  it('says under each list where it is changed: the drug list and the templates on the web, with their history', () => {
    const where = new Map(heldOnPhone({ drugRows: [], templateRows: [], limitTableId: null, clearanceRule: 'triage' }).map((line) => [line.key, line.where]));
    expect(where.get('drug_list')).toBe(HELD_CHANGED_WHERE.drug_list);
    expect(where.get('templates')).toBe(HELD_CHANGED_WHERE.templates);
    expect(where.get('limit_table')).toBe(HELD_CHANGED_WHERE.limit_table);
    expect(where.get('drug_list')).toMatch(/on the web/);
    expect(where.get('drug_list')).toMatch(/history/);
    expect(where.get('templates')).toMatch(/on the web/);
    expect(where.get('templates')).toMatch(/history/);
    // Every other line has no such sentence.
    const others = [...where.keys()].filter((key) => !(key in HELD_CHANGED_WHERE));
    expect(others).toContain('clearance');
    expect(others).toHaveLength(2);
    for (const key of others) expect(where.get(key)).toBeNull();
  });
});

describe('the way in', () => {
  const markers = [
    { userId: 'u-lead', role: ANESTHESIA_LEAD_MARKER },
    { userId: 'u-surgeon', role: OTHER_LEAD },
    { userId: 'u-helper', role: 'planner' },
  ];

  it("is drawn for the mission's lead and for an admin", () => {
    expect(drawsSettingsDoor({ isAdmin: false, userId: 'u-lead', markers })).toBe(true);
    expect(drawsSettingsDoor({ isAdmin: true, userId: 'u-admin', markers })).toBe(true);
  });

  it('is not drawn for a plain member, another lead, a planner, or nobody', () => {
    expect(drawsSettingsDoor({ isAdmin: false, userId: 'u-nurse', markers })).toBe(false);
    expect(drawsSettingsDoor({ isAdmin: false, userId: 'u-surgeon', markers })).toBe(false);
    expect(drawsSettingsDoor({ isAdmin: false, userId: 'u-helper', markers })).toBe(false);
    expect(drawsSettingsDoor({ isAdmin: false, userId: null, markers })).toBe(false);
    expect(drawsSettingsDoor({ isAdmin: false, userId: 'u-lead', markers: [] })).toBe(false);
  });
});
