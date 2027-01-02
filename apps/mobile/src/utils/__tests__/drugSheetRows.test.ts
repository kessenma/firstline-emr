// A mission's drugs sheet as the phone holds it (utils/drugSheet/rows.ts; drugs-on-a-mission,
// phase DR3): the list from the synced rows, what waits to be sent, what the server said, and
// the doors. Made-up drugs and people; every number is a test value.
import { ANESTHESIA_LEAD_MARKER, mayKeepDrugSheet, mayReadDrugSheet, type DrugSheetChange, type SheetKeepers } from '@firstline/shared/anesthesia';
import {
  SHEET_ROWS_SQL,
  clashesId,
  keepersOf,
  listedKeys,
  sheetDoors,
  sheetOnPhone,
  sheetRowOf,
  sheetScope,
  sheetStandingOnPhone,
  typedId,
  type Row,
} from '../drugSheet/rows';
import { USER_SPECIALTIES_KEY } from '../../db/specialtySql';

const M = '11111111-1111-4111-8111-111111111111';
const NOW = Date.parse('2027-01-02T12:00:00.000Z');

const row = (id: string, name: string, more: Row = {}): Row => ({
  id,
  mission_id: M,
  scope_key: M,
  drug_key: null,
  name,
  strength: null,
  amount_unit: null,
  on_site: 'not_known',
  amount: null,
  amount_note: null,
  on_site_by_name: null,
  on_site_at: null,
  needed: 0,
  needed_amount: null,
  needed_note: null,
  needed_by_name: null,
  needed_at: null,
  note: null,
  source: 'team',
  reported_by_name: null,
  updated_by_id: null,
  updated_by_name: 'Test Keeper',
  updated_at: '2027-01-01 10:00:00.000Z',
  created_at: '2027-01-01 10:00:00.000Z',
  ...more,
});

const clash = (id: string, at: string, more: Partial<DrugSheetChange> = {}): DrugSheetChange => ({
  id,
  rowId: 'r1',
  part: 'on_site',
  before: { onSite: 'yes', amount: 15, amountNote: null, unit: 'boxes', byName: 'Test Sara', at: '2027-01-02T11:10:00.000Z' },
  after: { onSite: 'yes', amount: 12, amountNote: null, unit: 'boxes' },
  byName: 'Test Omar',
  typedAt: '2027-01-02T11:02:00.000Z',
  at,
  via: 'web',
  kept: false,
  ...more,
});

describe('the list from the synced rows', () => {
  it('asks for the rows by name, then strength, and never by a number', () => {
    expect(SHEET_ROWS_SQL).toBe("SELECT * FROM mission_drug_sheet_rows WHERE scope_key = ? ORDER BY lower(name), lower(coalesce(strength, '')), created_at");
    expect(sheetScope(M)).toBe(M);
    expect(sheetScope(null)).toBe('org');
  });

  it('keeps the order the query gave, whatever the numbers are', () => {
    const rows = [
      row('r1', 'Testdrug A', { amount_unit: 'boxes', on_site: 'yes', amount: 5, needed: 1, needed_amount: 900 }),
      row('r2', 'Testdrug B', { amount_unit: 'boxes', on_site: 'yes', amount: 900, needed: 1, needed_amount: 5 }),
      row('r3', 'Testdrug C'),
    ];
    const sheet = sheetOnPhone({ rows, typedRows: [], saidRows: [], drugRows: [], nowMs: NOW });
    expect(sheet.map((r) => r.id)).toEqual(['r1', 'r2', 'r3']);
    expect(sheetOnPhone({ rows: [...rows].reverse(), typedRows: [], saidRows: [], drugRows: [], nowMs: NOW }).map((r) => r.id)).toEqual(['r3', 'r2', 'r1']);
  });

  it('reads a row as it is stored: the number itself, times a phone can parse, nothing changed', () => {
    const read = sheetRowOf(
      row('r1', 'Testdrug A', {
        strength: '1 test unit per box',
        amount_unit: 'boxes',
        on_site: 'yes',
        amount: 20,
        amount_note: 'in the test cupboard',
        on_site_by_name: 'Test Omar',
        on_site_at: '2026-12-27 09:30:00.000Z',
        needed: 1,
        needed_amount: 40,
        needed_at: '2027-01-01 09:30:00.000Z',
      }),
    )!;
    expect(read).toMatchObject({
      name: 'Testdrug A',
      strength: '1 test unit per box',
      amountUnit: 'boxes',
      onSite: 'yes',
      amount: 20,
      amountNote: 'in the test cupboard',
      onSiteAt: '2026-12-27T09:30:00.000Z',
      needed: true,
      neededAmount: 40,
      neededAt: '2027-01-01T09:30:00.000Z',
    });
    // A value this build does not know is not guessed at: on site falls back to "not known".
    expect(sheetRowOf(row('r2', 'Testdrug B', { on_site: 'plenty' }))!.onSite).toBe('not_known');
    // A number that is not a whole number in range is not read as one.
    expect(sheetRowOf(row('r3', 'Testdrug C', { amount: '20.5' }))!.amount).toBeNull();
    expect(sheetRowOf(row('', 'Testdrug D'))).toBeNull();
  });

  it('says where a name came from, as the drug list stands on this phone', () => {
    const drugRows = [
      { key: 'test_a', active: 1 },
      { key: 'test_gone', active: 0 },
    ];
    const sheet = sheetOnPhone({
      rows: [row('r1', 'Testdrug A', { drug_key: 'test_a' }), row('r2', 'Testdrug Gone', { drug_key: 'test_gone' }), row('r3', 'Typed name')],
      typedRows: [],
      saidRows: [],
      drugRows,
      nowMs: NOW,
    });
    expect(sheet.map((r) => r.listState)).toEqual(['listed', 'not_in_list', 'typed']);
    // No list of its own: the built-in list's keys.
    expect(listedKeys([]).size).toBeGreaterThan(0);
  });

  it('marks the parts this phone changed and has not sent', () => {
    const typedRows = [
      { id: typedId('r1', 'on_site'), row_id: 'r1', scope_key: M, part: 'on_site', seen: '{"onSite":"not_known","amount":null,"amountNote":null}', unit: null, typed_at: '2027-01-02T11:00:00.000Z' },
      { id: typedId('r1', 'row'), row_id: 'r1', scope_key: M, part: 'row', seen: null, unit: null, typed_at: '2027-01-02T11:00:00.000Z' },
      { id: 'broken', row_id: 'r2', scope_key: M, part: 'something else', seen: null, unit: null, typed_at: '2027-01-02T11:00:00.000Z' },
    ];
    const sheet = sheetOnPhone({ rows: [row('r1', 'Testdrug A'), row('r2', 'Testdrug B')], typedRows, saidRows: [], drugRows: [], nowMs: NOW });
    expect(sheet[0].waiting).toEqual(['on_site', 'row']);
    expect(sheet[1].waiting).toEqual([]);
  });

  it('keeps what the server did not store beside its row, with what was typed', () => {
    const saidRows = [
      {
        id: typedId('r1', 'on_site'),
        row_id: 'r1',
        scope_key: M,
        part: 'on_site',
        kind: 'refused',
        typed: JSON.stringify({ values: { onSite: 'yes', amount: 20, amountNote: null }, unit: 'boxes', typedAt: '2027-01-02T11:00:00.000Z' }),
        answer: JSON.stringify({ status: 403, message: 'A made-up sentence from the server.' }),
        at: '2027-01-02T11:30:00.000Z',
      },
      {
        id: typedId('r1', 'needed'),
        row_id: 'r1',
        scope_key: M,
        part: 'needed',
        kind: 'unit_changed',
        typed: JSON.stringify({ values: { needed: true, neededAmount: 40, neededNote: null }, unit: 'boxes', typedAt: '2027-01-02T11:00:00.000Z' }),
        answer: JSON.stringify({ unit: 'bags' }),
        at: '2027-01-02T11:30:00.000Z',
      },
    ];
    const [r1] = sheetOnPhone({ rows: [row('r1', 'Testdrug A')], typedRows: [], saidRows, drugRows: [], nowMs: NOW });
    expect(r1.said).toEqual([
      expect.objectContaining({ kind: 'refused', part: 'on_site', message: 'A made-up sentence from the server.', typed: { values: { onSite: 'yes', amount: 20, amountNote: null }, unit: 'boxes', typedAt: '2027-01-02T11:00:00.000Z' } }),
      expect.objectContaining({ kind: 'unit_changed', part: 'needed', unit: 'bags', typed: expect.objectContaining({ values: { needed: true, neededAmount: 40, neededNote: null }, unit: 'boxes' }) }),
    ]);
  });

  it("shows the server's clash lines for a day after each was stored, and not after", () => {
    const lines = [clash('c-new', '2027-01-02T11:10:00.000Z'), clash('c-old', '2027-01-01T11:59:00.000Z')];
    const saidRows = [{ id: clashesId('r1'), row_id: 'r1', scope_key: M, part: null, kind: 'clashes', typed: null, answer: JSON.stringify(lines), at: '2027-01-02T11:10:00.000Z' }];
    const at = (nowMs: number) => sheetOnPhone({ rows: [row('r1', 'Testdrug A')], typedRows: [], saidRows, drugRows: [], nowMs })[0].clashes.map((c) => c.id);
    expect(at(NOW)).toEqual(['c-new']);
    // A day and a minute after the newer line was stored: it is gone too.
    expect(at(Date.parse('2027-01-03T11:11:00.000Z'))).toEqual([]);
    // The lines are the server's, kept whole: both values, who and when.
    const [line] = sheetOnPhone({ rows: [row('r1', 'Testdrug A')], typedRows: [], saidRows, drugRows: [], nowMs: NOW })[0].clashes;
    expect(line).toEqual(lines[0]);
  });
});

describe('the doors: what the shared rules say on the facts this phone holds', () => {
  const members = [
    { mission_id: M, user_id: 'u-lead', kind: 'mission', left_at: null },
    { mission_id: M, user_id: 'u-member', kind: 'mission', left_at: null },
    { mission_id: M, user_id: 'u-anes', kind: 'mission', left_at: null },
    { mission_id: M, user_id: 'u-left', kind: 'mission', left_at: '2026-12-30 10:00:00.000Z' },
  ];
  const markerRows = [
    { mission_id: M, scope_key: M, user_id: 'u-lead', role: ANESTHESIA_LEAD_MARKER },
    { mission_id: M, scope_key: M, user_id: 'u-left', role: ANESTHESIA_LEAD_MARKER },
    { mission_id: M, scope_key: M, user_id: 'u-member', role: 'planner' },
  ];
  const standing = (userId: string, more: { isAdmin?: boolean; status?: string; specialties?: string[]; missionId?: string | null } = {}) =>
    sheetStandingOnPhone({
      missionId: more.missionId === undefined ? M : more.missionId,
      userId,
      isAdmin: more.isAdmin ?? false,
      members,
      markerRows,
      missionRow: { id: M, name: 'Made-up mission', status: more.status ?? 'active' },
      userRow: { id: userId, [USER_SPECIALTIES_KEY]: JSON.stringify(more.specialties ?? []) },
    });
  const doors = (userId: string, keepers: SheetKeepers, more: Parameters<typeof standing>[1] = {}) => sheetDoors(standing(userId, more), keepers);

  it('a member who is not a keeper reads the sheet and gets no door to change it', () => {
    expect(doors('u-member', 'lead')).toEqual({ read: true, keep: false });
    // A planner's marker is not the one the rule asks for.
    expect(standing('u-member').markers).toEqual(['planner']);
    // Holding Anesthesia keeps nothing while the mission's setting says the head of anesthesia and admins.
    expect(doors('u-anes', 'lead', { specialties: ['Anesthesia'] })).toEqual({ read: true, keep: false });
  });

  it("the mission's head of anesthesia and an admin get the door", () => {
    expect(doors('u-lead', 'lead')).toEqual({ read: true, keep: true });
    expect(doors('u-admin', 'lead', { isAdmin: true })).toEqual({ read: true, keep: true });
  });

  it('with the setting on anesthesia staff, a member who holds Anesthesia gets the door, and another member does not', () => {
    expect(doors('u-anes', 'anesthesia_staff', { specialties: ['Anesthesia'] })).toEqual({ read: true, keep: true });
    expect(doors('u-member', 'anesthesia_staff', { specialties: ['Made-up specialty'] })).toEqual({ read: true, keep: false });
  });

  it('a marker left on someone who has gone gives nothing, and someone outside the mission reads nothing', () => {
    expect(doors('u-left', 'lead')).toEqual({ read: false, keep: false });
    expect(doors('u-stranger', 'anesthesia_staff', { specialties: ['Anesthesia'] })).toEqual({ read: false, keep: false });
  });

  it('on a completed mission only an admin still gets the door', () => {
    expect(doors('u-lead', 'lead', { status: 'completed' })).toEqual({ read: true, keep: false });
    expect(doors('u-anes', 'anesthesia_staff', { status: 'completed', specialties: ['Anesthesia'] })).toEqual({ read: true, keep: false });
    expect(doors('u-admin', 'lead', { isAdmin: true, status: 'completed' })).toEqual({ read: true, keep: true });
  });

  it("an organization that keeps no missions: everyone reads its one sheet, admins keep it", () => {
    expect(doors('u-stranger', 'lead', { missionId: null })).toEqual({ read: true, keep: false });
    expect(doors('u-admin', 'lead', { missionId: null, isAdmin: true })).toEqual({ read: true, keep: true });
  });

  it('is the shared rule and nothing else: the same answer for every standing', () => {
    for (const userId of ['u-lead', 'u-member', 'u-anes', 'u-left', 'u-stranger']) {
      for (const keepers of ['lead', 'anesthesia_staff'] as const) {
        for (const isAdmin of [false, true]) {
          for (const status of ['active', 'completed']) {
            for (const specialties of [[], ['Anesthesia']]) {
              const s = standing(userId, { isAdmin, status, specialties });
              expect(sheetDoors(s, keepers)).toEqual({ read: mayReadDrugSheet(s), keep: mayKeepDrugSheet(s, keepers) });
            }
          }
        }
      }
    }
  });

  it("reads who keeps the sheet from the mission's settings row; no row is the default", () => {
    expect(keepersOf(null)).toBe('lead');
    expect(keepersOf({ scope_key: M, sheet_keepers: 'anesthesia_staff' })).toBe('anesthesia_staff');
    expect(keepersOf({ scope_key: M, sheet_keepers: 'everyone' })).toBe('lead');
  });
});
