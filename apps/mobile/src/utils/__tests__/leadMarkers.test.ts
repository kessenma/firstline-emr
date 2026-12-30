// Which markers a person holds on a mission, and the label a lead carries after the name
// (utils/myCases/leadMarkers.ts). Held here:
// - the rows are read as the phone holds them; a row without a person or a marker is skipped;
// - a person's markers are those of the mission asked about, never another mission's;
// - a lead gets the shared file's label, two joined when the person holds both; a planner, an
//   unknown marker and a person without an account get none;
// - the words come from the shared labels file (none is typed here);
// - a label is not a right: the reader the planning rules use drops the label-only marker,
//   and the list of markers that plan does not name it.
// Made-up people only.
import { LEAD_ROLES, MISSION_ROLE_LABELS, PLANNING_MISSION_ROLES, scopeKeyOf } from '@firstline/shared/my-cases';
import { MISSION_MARKERS_SQL, leadLabelOnMission, markersFromRows, markersOfPerson } from '../myCases/leadMarkers';
import { missionRoleFromRow } from '../myCases/rows';
import { hasPlannerOn, type MissionContext } from '../myCases/actor';

const ANES = MISSION_ROLE_LABELS.anesthesia_lead.label;
const SURG = MISSION_ROLE_LABELS.surgical_lead.label;

const row = (mission: string | null, user: string | null, role: string | null, scope?: string) => ({
  id: `${mission}-${user}-${role}`,
  mission_id: mission,
  scope_key: scope ?? mission ?? 'org',
  user_id: user,
  role,
  added_by_id: 'admin-1',
  created_at: '2026-03-01T08:00:00.000Z',
});

const ROWS = [
  row('mission-a', 'sara', 'anesthesia_lead'),
  row('mission-a', 'omar', 'surgical_lead'),
  row('mission-a', 'lina', 'planner'),
  row('mission-a', 'both', 'surgical_lead'),
  row('mission-a', 'both', 'anesthesia_lead'),
  row('mission-b', 'omar', 'anesthesia_lead'),
  row('mission-a', 'nour', 'a_marker_added_later'),
];

describe('the marker rows as the phone holds them', () => {
  it('reads every row that names a person and a marker, with its mission', () => {
    const markers = markersFromRows(ROWS);
    expect(markers).toHaveLength(ROWS.length);
    expect(markers[0]).toEqual({ scopeKey: 'mission-a', userId: 'sara', role: 'anesthesia_lead' });
    expect(markers[1]).toEqual({ scopeKey: 'mission-a', userId: 'omar', role: 'surgical_lead' });
  });

  it('skips a row without a person or without a marker, and reads nothing from no rows', () => {
    expect(markersFromRows([row('mission-a', null, 'planner'), row('mission-a', 'sara', null), row('mission-a', '  ', 'planner')])).toEqual([]);
    expect(markersFromRows(null)).toEqual([]);
    expect(markersFromRows(undefined)).toEqual([]);
  });

  it('takes the mission from the row’s scope key, and from its mission when the key is missing', () => {
    const noKey = { ...row('mission-a', 'sara', 'planner'), scope_key: null };
    expect(markersFromRows([noKey])[0].scopeKey).toBe(scopeKeyOf('mission-a'));
    const org = { ...row(null, 'sara', 'planner'), scope_key: null };
    expect(markersFromRows([org])[0].scopeKey).toBe(scopeKeyOf(null));
  });

  it('asks the phone’s own table for the four columns it reads', () => {
    expect(MISSION_MARKERS_SQL).toBe('SELECT mission_id, scope_key, user_id, role FROM mission_roles');
  });
});

describe('which markers a person holds on a mission', () => {
  const markers = markersFromRows(ROWS);

  it('gives the markers of that mission only, each once', () => {
    expect(markersOfPerson(markers, 'mission-a', 'omar')).toEqual(['surgical_lead']);
    expect(markersOfPerson(markers, 'mission-b', 'omar')).toEqual(['anesthesia_lead']);
    expect(markersOfPerson(markers, 'mission-a', 'both')).toEqual(['surgical_lead', 'anesthesia_lead']);
    expect(markersOfPerson([...markers, ...markers], 'mission-a', 'sara')).toEqual(['anesthesia_lead']);
  });

  it('gives none for someone unmarked, another mission, or no person', () => {
    expect(markersOfPerson(markers, 'mission-a', 'nobody')).toEqual([]);
    expect(markersOfPerson(markers, 'mission-c', 'sara')).toEqual([]);
    expect(markersOfPerson(markers, 'mission-a', null)).toEqual([]);
    expect(markersOfPerson(markers, null, 'sara')).toEqual([]);
  });
});

describe('the label after a name', () => {
  const markers = markersFromRows(ROWS);

  it('is the shared file’s label for each lead', () => {
    expect(leadLabelOnMission(markers, 'mission-a', 'sara')).toBe(ANES);
    expect(leadLabelOnMission(markers, 'mission-a', 'omar')).toBe(SURG);
    expect(LEAD_ROLES).toEqual(['anesthesia_lead', 'surgical_lead']);
  });

  it('joins both for a person who holds both, anesthesia first, whatever order the rows came in', () => {
    expect(leadLabelOnMission(markers, 'mission-a', 'both')).toBe(`${ANES} · ${SURG}`);
  });

  it('follows the mission: the same person carries another label, or none, elsewhere', () => {
    expect(leadLabelOnMission(markers, 'mission-b', 'omar')).toBe(ANES);
    expect(leadLabelOnMission(markers, 'mission-b', 'sara')).toBeNull();
    expect(leadLabelOnMission(markers, null, 'sara')).toBeNull();
  });

  it('is nothing for a planner, a marker this build does not know, an unmarked person and no person', () => {
    expect(leadLabelOnMission(markers, 'mission-a', 'lina')).toBeNull();
    expect(leadLabelOnMission(markers, 'mission-a', 'nour')).toBeNull();
    expect(leadLabelOnMission(markers, 'mission-a', 'nobody')).toBeNull();
    expect(leadLabelOnMission(markers, 'mission-a', null)).toBeNull();
    expect(leadLabelOnMission(markers, 'mission-a', undefined)).toBeNull();
    expect(leadLabelOnMission([], 'mission-a', 'sara')).toBeNull();
  });
});

describe('a label is not a right', () => {
  const surgicalOnly = [row('mission-a', 'omar', 'surgical_lead')];

  it('the list of markers that plan does not name the label-only marker', () => {
    expect([...PLANNING_MISSION_ROLES]).toEqual(['planner', 'anesthesia_lead']);
    expect((PLANNING_MISSION_ROLES as readonly string[]).includes('surgical_lead')).toBe(false);
  });

  it('the reader the planning rules use does not see a label-only row, while the label does', () => {
    expect(surgicalOnly.map(missionRoleFromRow).filter(Boolean)).toEqual([]);
    expect(leadLabelOnMission(markersFromRows(surgicalOnly), 'mission-a', 'omar')).toBe(SURG);
  });

  it('a mission whose only marker is that label has no planner as far as the phone’s rules read it', () => {
    const roles = surgicalOnly.map(missionRoleFromRow).filter((r): r is NonNullable<typeof r> => !!r);
    const ctx = { scopeKey: scopeKeyOf('mission-a'), roles } as unknown as MissionContext;
    expect(hasPlannerOn(ctx)).toBe(false);
  });

  it('a marker added later is kept as a row and gives neither a label nor a place in the planning reader', () => {
    const later = [row('mission-a', 'nour', 'a_marker_added_later')];
    expect(markersOfPerson(markersFromRows(later), 'mission-a', 'nour')).toEqual(['a_marker_added_later']);
    expect(leadLabelOnMission(markersFromRows(later), 'mission-a', 'nour')).toBeNull();
    expect(later.map(missionRoleFromRow).filter(Boolean)).toEqual([]);
  });
});
