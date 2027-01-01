// Changes the server refused, kept on the phone (utils/anesthesia/unsent.ts): nothing charted is
// lost, the case shows what is not on the server, and a held change is sent again in order.
import { ANESTHESIA_TABLES } from '@firstline/shared/anesthesia';
import { UNSENT_TABLE, dosesFromRows } from '../anesthesia/rows';
import {
  CASE_SIGNED,
  FEATURE_OFF,
  FEATURE_OFF_NOTICE,
  UNSENT_CASES_SQL,
  UNSENT_FOR_CASE_SQL,
  canSendAgain,
  canSendAsLateEntry,
  holdStatements,
  patchHeldStatement,
  sendAgainStep,
  sendOrder,
  unsentFromRows,
  unsentId,
  unsentLine,
  unsentMark,
  unsentRowIds,
  unsentWhat,
  withUnsentRows,
  type RefusedChange,
  type UnsentChange,
} from '../anesthesia/unsent';

const T = '2026-03-03T14:31:00.000Z';

const doseData = {
  id: 'dose-1',
  case_id: 'case-1',
  patient_id: 'patient-1',
  happened_at: '2026-03-03T14:05:00.000Z',
  entered_at: '2026-03-03T14:05:10.000Z',
  author_name: 'Dr Test',
  drug: 'Ketamine',
  dose: 7,
  unit: 'mg',
  status: 'final',
  addendum: 0,
};

const refused = (over: Partial<RefusedChange> = {}): RefusedChange => ({
  table: ANESTHESIA_TABLES.DOSES,
  rowId: 'dose-1',
  caseId: 'case-1',
  patientId: 'patient-1',
  op: 'PUT',
  data: doseData,
  code: FEATURE_OFF,
  message: 'The anesthesia record is switched off.',
  status: 403,
  ...over,
});

/** A refused change as the held table gives it back. */
function held(over: Partial<RefusedChange> = {}, at = T): UnsentChange {
  const [, insert] = holdStatements(refused(over), at);
  const names = /\(([^)]+)\) VALUES/.exec(insert.sql)![1].split(', ');
  const [change] = unsentFromRows([Object.fromEntries(names.map((n, i) => [n, insert.params[i]]))]);
  return change;
}

describe('holding a refused change', () => {
  test('it is written to the phone’s own table, replacing an earlier copy of the same change', () => {
    const [remove, insert] = holdStatements(refused(), T);
    expect(remove).toEqual({ sql: `DELETE FROM ${UNSENT_TABLE} WHERE id = ?`, params: ['case_doses:dose-1'] });
    expect(insert.sql).toMatch(new RegExp(`^INSERT INTO ${UNSENT_TABLE} `));
    expect(insert.params).toEqual([
      'case_doses:dose-1', 'case_doses', 'dose-1', 'case-1', 'patient-1', 'PUT', JSON.stringify(doseData), FEATURE_OFF,
      'The anesthesia record is switched off.', 403, T,
    ]);
  });

  test('one held copy per row and kind of change', () => {
    expect(unsentId(refused())).toBe('case_doses:dose-1');
    const strike = { table: 'case_doses', rowId: 'dose-1', op: 'PATCH' as const, data: { struck_at: T, status: 'entered_in_error' } };
    expect(unsentId(strike)).toBe('case_doses:dose-1:status+struck_at');
    // The same strike refused twice is the same held change; a signature is another one.
    expect(unsentId({ ...strike, data: { status: 'entered_in_error', struck_at: 'later' } })).toBe(unsentId(strike));
    expect(unsentId({ table: 'surgical_cases', rowId: 'c', op: 'PATCH', data: { status: 'signed', signed_at: T, device_id: 'd' } })).toBe(
      'surgical_cases:c:signed_at+status',
    );
  });

  test('it reads back as it was held; rows of other tables or without ids are left out', () => {
    expect(held()).toEqual({
      id: 'case_doses:dose-1',
      table: 'case_doses',
      rowId: 'dose-1',
      caseId: 'case-1',
      patientId: 'patient-1',
      op: 'PUT',
      data: doseData,
      code: FEATURE_OFF,
      message: 'The anesthesia record is switched off.',
      refusedAt: T,
    });
    expect(unsentFromRows(undefined)).toEqual([]);
    expect(unsentFromRows([{ id: 'x', table_name: 'patients', row_id: 'p' }, { id: 'y', table_name: 'case_doses' }])).toEqual([]);
    expect(unsentFromRows([{ id: 'z', table_name: 'case_doses', row_id: 'd', data: '{broken' }])[0]).toMatchObject({ data: {}, code: 'refused', message: '' });
  });

  test('the reads are per case and for the list of cases', () => {
    expect(UNSENT_FOR_CASE_SQL).toBe(`SELECT * FROM ${UNSENT_TABLE} WHERE case_id = ?`);
    expect(UNSENT_CASES_SQL).toContain("table_name = 'surgical_cases' AND op = 'PUT'");
  });
});

describe('what the case shows', () => {
  test('a held new entry is read like any other row, so nothing charted disappears', () => {
    const rows = withUnsentRows([], [held()], 'case_doses');
    expect(dosesFromRows(rows)).toMatchObject([{ id: 'dose-1', drug: 'Ketamine', dose: 7, receivedAt: null }]);
    // While the synced table still has the row it is not shown twice.
    expect(withUnsentRows([{ id: 'dose-1', drug: 'Ketamine' }], [held()], 'case_doses')).toHaveLength(1);
    // Another table's held rows are not mixed in, and a held strike adds no row.
    expect(withUnsentRows([], [held()], 'case_fluids')).toEqual([]);
    expect(withUnsentRows([], [held({ op: 'PATCH', data: { status: 'entered_in_error' } })], 'case_doses')).toEqual([]);
  });

  test('a held strike shows on a held new entry, but not on an entry the server has', () => {
    const strike = held({ op: 'PATCH', data: { status: 'entered_in_error', struck_at: T, struck_by_name: 'Dr Test' }, code: 'not_found' });
    expect(dosesFromRows(withUnsentRows([], [strike, held()], 'case_doses'))[0]).toMatchObject({ status: 'entered_in_error', struckByName: 'Dr Test' });
    // The server has this entry and refused the strike: it still counts.
    const synced = [{ ...doseData, received_at: T }];
    expect(dosesFromRows(withUnsentRows(synced, [strike], 'case_doses'))[0]).toMatchObject({ status: 'final' });
  });

  test('the marks and sentences, in plain words', () => {
    expect(unsentMark(FEATURE_OFF)).toBe('Not on the server');
    expect(unsentMark(CASE_SIGNED)).toBe('Not saved on the server');
    expect(FEATURE_OFF_NOTICE).toContain('stays on this phone');
    expect(unsentRowIds([held(), held({ op: 'PATCH', rowId: 'dose-2', data: { status: 'entered_in_error' } })]).size).toBe(1);

    expect(unsentLine(held())).toBe('An entry: The anesthesia record is switched off for your organization.');
    const signed = 'This record is signed. An entry can no longer be struck; add an addendum that corrects it.';
    expect(unsentLine(held({ op: 'PATCH', data: { status: 'entered_in_error' }, code: CASE_SIGNED, message: signed }))).toBe(`A strike: ${signed}`);
    expect(unsentLine(held({ code: 'not_found', message: '', status: 404 }))).toBe('An entry: The server does not have this case or patient.');
    expect(unsentLine(held({ code: 'refused', message: '', status: 400 }))).toBe('An entry: The server did not accept it.');

    const onCase = (data: Record<string, unknown>, op: 'PUT' | 'PATCH' = 'PATCH') => unsentWhat({ table: 'surgical_cases', op, data });
    expect(onCase({}, 'PUT')).toBe('This case');
    expect(onCase({ status: 'signed' })).toBe('The signature');
    expect(onCase({ charting_since: T })).toBe('The change of who is charting');
    expect(onCase({ skipped_steps: '[]' })).toBe('A skipped step');
    expect(unsentWhat({ table: 'case_staff', op: 'PUT', data: {} })).toBe('A person on the case');
  });
});

describe('sending again', () => {
  test('what can be sent again: a switched-off feature and a missing parent; a signed case only as a late entry', () => {
    expect(canSendAgain({ code: FEATURE_OFF })).toBe(true);
    expect(canSendAgain({ code: 'not_found' })).toBe(true);
    expect(canSendAgain({ code: CASE_SIGNED })).toBe(false);
    expect(canSendAgain({ code: 'refused' })).toBe(false);
    expect(canSendAsLateEntry({ code: CASE_SIGNED, op: 'PUT', table: 'case_events' })).toBe(true);
    expect(canSendAsLateEntry({ code: CASE_SIGNED, op: 'PATCH', table: 'case_events' })).toBe(false);
    expect(canSendAsLateEntry({ code: CASE_SIGNED, op: 'PUT', table: 'surgical_cases' })).toBe(false);
    expect(canSendAsLateEntry({ code: FEATURE_OFF, op: 'PUT', table: 'case_events' })).toBe(false);
  });

  test('parents first, new rows before changes, then oldest first', () => {
    const order = sendOrder([
      held({ op: 'PATCH', data: { status: 'entered_in_error' } }),
      held({ rowId: 'dose-9' }, '2026-03-03T14:40:00.000Z'),
      held(),
      held({ table: 'case_staff', rowId: 'staff-1', data: { id: 'staff-1' } }),
      held({ table: 'surgical_cases', rowId: 'case-1', op: 'PATCH', data: { status: 'signed' } }),
      held({ table: 'surgical_cases', rowId: 'case-1', data: { id: 'case-1' } }),
    ]).map((u) => u.id);
    expect(order).toEqual([
      'surgical_cases:case-1', 'surgical_cases:case-1:status', 'case_staff:staff-1', 'case_doses:dose-1', 'case_doses:dose-9',
      'case_doses:dose-1:status',
    ]);
  });

  test('a drip’s held steps and a held handoff are sent after their case, new rows before strikes', () => {
    const order = sendOrder([
      held({ table: 'case_handoffs', rowId: 'ho-1', data: { id: 'ho-1' } }),
      held({ table: 'case_infusion_steps', rowId: 'step-2', op: 'PATCH', data: { status: 'entered_in_error' } }),
      held({ table: 'case_infusion_steps', rowId: 'step-2', data: { id: 'step-2' } }, '2026-03-03T14:40:00.000Z'),
      held({ table: 'case_infusion_steps', rowId: 'step-1', data: { id: 'step-1' } }),
      held({ table: 'surgical_cases', rowId: 'case-1', data: { id: 'case-1' } }),
    ]).map((u) => u.id);
    expect(order).toEqual([
      'surgical_cases:case-1', 'case_infusion_steps:step-1', 'case_infusion_steps:step-2', 'case_infusion_steps:step-2:status',
      'case_handoffs:ho-1',
    ]);
  });

  test('a held new row goes back into its synced table and leaves the held one', () => {
    const step = sendAgainStep(held({ data: { ...doseData, received_at: null, uploaded_by_id: 'x', updated_at: T } }))!;
    expect(step.exists).toEqual({ sql: 'SELECT id FROM case_doses WHERE id = ? LIMIT 1', params: ['dose-1'] });
    expect(step.write.sql).toBe(
      'INSERT INTO case_doses (id, case_id, patient_id, happened_at, entered_at, author_name, drug, dose, unit, status, addendum) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    expect(step.write.params[0]).toBe('dose-1');
    // The server's own columns are not sent back.
    expect(step.write.sql).not.toMatch(/received_at|uploaded_by_id|updated_at/);
    expect(step.release).toEqual({ sql: `DELETE FROM ${UNSENT_TABLE} WHERE id = ?`, params: ['case_doses:dose-1'] });
  });

  test('as a late entry it is marked as entered after the signature', () => {
    const step = sendAgainStep(held({ code: CASE_SIGNED }), { asLateEntry: true })!;
    const names = /\(([^)]+)\) VALUES/.exec(step.write.sql)![1].split(', ');
    expect(step.write.params[names.indexOf('addendum')]).toBe(1);
  });

  test('a held change updates its row; the sending phone’s id is not a column of the case', () => {
    const strike = sendAgainStep(held({ op: 'PATCH', data: { status: 'entered_in_error', struck_at: T } }))!;
    expect(strike.write).toEqual({ sql: 'UPDATE case_doses SET status = ?, struck_at = ? WHERE id = ?', params: ['entered_in_error', T, 'dose-1'] });
    const charting = sendAgainStep(
      held({ table: 'surgical_cases', rowId: 'case-1', op: 'PATCH', data: { charting_user_id: 'u', charting_since: T, device_id: 'device-1' } }),
    )!;
    expect(charting.write.sql).toBe('UPDATE surgical_cases SET charting_user_id = ?, charting_since = ? WHERE id = ?');
  });

  test('nothing to write, or a column name that is not one: no step', () => {
    expect(sendAgainStep(held({ op: 'PATCH', data: {} }))).toBeNull();
    expect(sendAgainStep(held({ data: { id: 'dose-1' } }))).toBeNull();
    const odd = sendAgainStep(held({ data: { id: 'dose-1', drug: 'Ketamine', 'dose; DROP TABLE x': 1 } }))!;
    expect(odd.write.sql).toBe('INSERT INTO case_doses (id, drug) VALUES (?, ?)');
  });

  test('a change to a held row is kept with the held row', () => {
    const h = held();
    const s = patchHeldStatement(h, { status: 'entered_in_error', struck_at: T });
    expect(s.sql).toBe(`UPDATE ${UNSENT_TABLE} SET data = ? WHERE id = ?`);
    expect(JSON.parse(s.params[0] as string)).toMatchObject({ drug: 'Ketamine', status: 'entered_in_error', struck_at: T });
    expect(s.params[1]).toBe('case_doses:dose-1');
  });
});
