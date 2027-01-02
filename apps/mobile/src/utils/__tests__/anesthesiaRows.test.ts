// The synced anesthesia tables on the phone (utils/anesthesia/rows.ts): names, reads, the
// statements that write them and the mappers that read them back.
import {
  ALL_CASES_SQL,
  ANES_TABLES,
  CASE_SQL,
  DRUG_ROWS_SQL,
  ENTRY_TABLE_NAMES,
  LIMIT_CHOICES_SQL,
  PATIENT_CASES_SQL,
  PATIENT_CASE_COUNT_SQL,
  STAFF_SQL,
  TEMPLATE_ROWS_SQL,
  UNSENT_TABLE,
  caseFromRow,
  casesFromRows,
  chartingStatement,
  checklistStatement,
  checklistsFromRows,
  controlledDrugStatement,
  controlledDrugsFromRows,
  correctionStatements,
  doseStatement,
  handoffStatement,
  infusionStepStatement,
  dosesFromRows,
  entriesSql,
  entryTableOf,
  eventStatement,
  eventsFromRows,
  fluidStatement,
  fluidsFromRows,
  readingStatement,
  readingsFromRows,
  recoveryStatement,
  signStatement,
  skippedStepsStatement,
  splitChartingEvents,
  staffEndStatement,
  staffFromRows,
  staffStatement,
  startCaseStatements,
  strikeStatement,
  toAnesCase,
  type EntryStamp,
  type Statement,
} from '../anesthesia/rows';
import { PATIENT_FACTS_SQL, WEIGHT_READINGS_SQL } from '../anesthesia/chartFacts';
import {
  ANESTHESIA_TABLE_ORDER,
  CHARTING_HANDOVER,
  CHARTING_TAKEN_OVER,
  emptyRoundDraft,
  readRound,
  roundFields,
} from '@firstline/shared/anesthesia';
import type { Author, StartCaseValue } from '@firstline/shared/anesthesia';
import { iso, monitors } from '@firstline/shared/anesthesia/testing';
import * as fs from 'fs';
import * as path from 'path';

const author: Author = { id: 'user-1', name: 'Dr Test', deviceId: 'device-1' };
const now = iso('14:31');

/** Turns an INSERT statement back into the row SQLite would hold. */
function rowOf(s: Statement): Record<string, unknown> {
  const m = /^INSERT INTO (\w+) \(([^)]+)\) VALUES \(([^)]+)\)$/.exec(s.sql);
  if (!m) throw new Error(`not an insert: ${s.sql}`);
  const names = m[2].split(', ');
  expect(m[3].split(', ')).toHaveLength(names.length);
  expect(s.params).toHaveLength(names.length);
  return Object.fromEntries(names.map((n, i) => [n, s.params[i]]));
}

const tableOf = (s: Statement) => /^(?:INSERT INTO|UPDATE) (\w+)/.exec(s.sql)?.[1];

const stamp = (id: string, over: Partial<EntryStamp> = {}): EntryStamp => ({
  id,
  caseId: 'case-1',
  patientId: 'patient-1',
  happenedAt: iso('14:05'),
  author,
  nowIso: now,
  ...over,
});

describe('anesthesia rows (synced tables)', () => {
  test('the tables are the server’s twelve, and nothing is called proto_ any more', () => {
    expect(Object.values(ANES_TABLES).sort()).toEqual([...ANESTHESIA_TABLE_ORDER].sort());
    expect(Object.values(ANES_TABLES).some((t) => t.startsWith('proto_'))).toBe(false);
    expect(Object.values(ENTRY_TABLE_NAMES)).toEqual([
      'case_events', 'case_doses', 'case_fluids', 'case_readings', 'case_checklist', 'case_controlled_drugs',
      // Round 2: the steps of a drip, and where the patient went (their own tables, not among the twelve).
      'case_infusion_steps', 'case_handoffs',
    ]);
    expect(entryTableOf('case_doses')).toBe('doses');
    expect(entryTableOf('surgical_cases')).toBeNull();
    expect(UNSENT_TABLE).toBe('anesthesia_unsent');
  });

  test('reads are single-table selects with no ORDER BY on a time', () => {
    const reads = [
      CASE_SQL, ALL_CASES_SQL, PATIENT_CASES_SQL, PATIENT_CASE_COUNT_SQL, STAFF_SQL, LIMIT_CHOICES_SQL,
      TEMPLATE_ROWS_SQL, DRUG_ROWS_SQL, entriesSql('doses'), entriesSql('controlledDrugs'),
    ];
    for (const sql of [...reads, WEIGHT_READINGS_SQL, PATIENT_FACTS_SQL]) {
      expect(sql).toMatch(/^SELECT /);
      expect(sql).not.toMatch(/JOIN|DELETE|UPDATE|INSERT/i);
    }
    for (const sql of reads) expect(sql).not.toMatch(/ORDER BY/i);
    expect(entriesSql('readings')).toBe('SELECT * FROM case_readings WHERE case_id = ?');
  });

  test('nothing in the phone’s anesthesia code deletes a synced row', () => {
    const dir = path.join(__dirname, '../anesthesia');
    const files = [...fs.readdirSync(dir).map((f) => path.join(dir, f)), path.join(__dirname, '../../services/anesthesiaCases.ts')];
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) {
      const deletes = fs.readFileSync(file, 'utf8').match(/DELETE FROM \$\{[^}]+\}|DELETE FROM \w+/g) ?? [];
      // The one table rows ever leave is the phone's own held table, when a change is sent again.
      expect(deletes.filter((d) => d !== 'DELETE FROM ${UNSENT_TABLE}')).toEqual([]);
    }
  });

  test('starting a case writes the case and the people on it; the starter is charting on this device', () => {
    const value: StartCaseValue = {
      operation: 'Tibial nail',
      staffingMode: 'surgeon_led',
      technique: 'Spinal',
      templateKey: 'spinal',
      monitors: monitors('pulse_oximeter'),
      noSeparateWatcher: true,
      staff: [
        { role: 'surgeon', userId: 'u1', name: 'Dr Surgeon' },
        { role: 'watcher', userId: null, name: 'Dr Surgeon' },
      ],
    };
    let n = 0;
    const statements = startCaseStatements({
      caseId: 'case-1', patientId: 'patient-1', value, author, nowIso: now, newId: () => `staff-${++n}`,
    });
    expect(statements.map(tableOf)).toEqual(['surgical_cases', 'case_staff', 'case_staff']);
    const row = rowOf(statements[0]);
    expect(row).toMatchObject({
      patient_id: 'patient-1',
      status: 'running',
      charting_user_id: 'user-1',
      charting_user_name: 'Dr Test',
      charting_device_id: 'device-1',
      charting_since: now,
      created_by_id: 'user-1',
      device_id: 'device-1',
    });
    const read = caseFromRow(row)!;
    expect(read).toMatchObject({
      id: 'case-1',
      patientId: 'patient-1',
      operation: 'Tibial nail',
      staffingMode: 'surgeon_led',
      technique: 'Spinal',
      templateKey: 'spinal',
      monitors: value.monitors,
      skippedSteps: [],
      noSeparateWatcher: true,
      status: 'running',
      createdAt: now,
      createdByName: 'Dr Test',
      chartingUserId: 'user-1',
      chartingDeviceId: 'device-1',
      receivedAt: null,
    });
    const staffRows = statements.slice(1).map(rowOf);
    for (const r of staffRows) expect(r).toMatchObject({ case_id: 'case-1', patient_id: 'patient-1', author_id: 'user-1', device_id: 'device-1' });
    const staff = staffFromRows(staffRows);
    expect(staff.map((s) => [s.id, s.role, s.userId, s.name])).toEqual([
      ['staff-1', 'surgeon', 'u1', 'Dr Surgeon'],
      ['staff-2', 'watcher', null, 'Dr Surgeon'],
    ]);
    expect(staff[0].fromAt).toBe(now);
    expect(staff[0].untilAt).toBeNull();
  });

  test('every entry carries patient, author id and name, device, happened-at and entered-at', () => {
    const round = readRound({ ...emptyRoundDraft(), pulse: '76', spo2: '98' }, roundFields(monitors('pulse_oximeter')), true);
    if (!round.ok) throw new Error('round should read');
    const statements = [
      eventStatement(stamp('e1'), { kind: 'incision' }),
      doseStatement(stamp('d1'), {
        drug: 'Ketamine', drugKey: 'ketamine', strength: null, dose: 7, unit: 'mg', route: 'IV', calledOutBy: 'Dr Surgeon', readBack: true,
      }),
      fluidStatement(stamp('f1'), { kind: 'fluid_in', volumeMl: 500, label: 'Ringer' }),
      readingStatement(stamp('r1'), { ...round.values, respondsToVoice: 'yes' }),
      checklistStatement(stamp('c1'), { pause: 'checklist_1', answers: { identity: 'done', allergy: 'No' } }),
      controlledDrugStatement(stamp('k1'), {
        drug: 'Ketamine', drugKey: 'ketamine', drawnUp: 200, wasted: null, unit: 'mg', witnessUserId: null, witnessName: ' Rana Aziz ',
      }),
      // Round 2. A test value, not a regimen.
      infusionStepStatement(stamp('i1'), { step: 'start', drug: 'Test drug', drugKey: null, strength: null, route: null, rate: 1, rateUnit: 'ml/h' }),
      handoffStatement(stamp('h1'), { wentTo: 'ward', wentToLabel: 'Ward', wentToNote: null, receiverUserId: null, receiverName: null, receiverRole: null }),
    ];
    expect(statements.map(tableOf)).toEqual(Object.values(ENTRY_TABLE_NAMES));
    for (const s of statements) {
      expect(rowOf(s)).toMatchObject({
        case_id: 'case-1',
        patient_id: 'patient-1',
        happened_at: iso('14:05'),
        entered_at: now,
        author_id: 'user-1',
        author_name: 'Dr Test',
        device_id: 'device-1',
        status: 'final',
        replaces: null,
        addendum: 0,
      });
    }
    expect(eventsFromRows([rowOf(statements[0])])[0]).toMatchObject({ id: 'e1', kind: 'incision', detail: null, enteredAt: now, receivedAt: null });
    expect(dosesFromRows([rowOf(statements[1])])[0]).toMatchObject({
      id: 'd1', drug: 'Ketamine', drugKey: 'ketamine', dose: 7, unit: 'mg', route: 'IV', calledOutBy: 'Dr Surgeon', readBack: true,
    });
    expect(fluidsFromRows([rowOf(statements[2])])[0]).toMatchObject({ id: 'f1', kind: 'fluid_in', volumeMl: 500, label: 'Ringer' });
    expect(readingsFromRows([rowOf(statements[3])])[0]).toMatchObject({
      id: 'r1', pulse: 76, spo2: 98, systolic: null, temperature: null, respondsToVoice: 'yes',
    });
    expect(checklistsFromRows([rowOf(statements[4])])[0]).toMatchObject({
      id: 'c1', pause: 'checklist_1', answers: { identity: 'done', allergy: 'No' },
    });
    expect(controlledDrugsFromRows([rowOf(statements[5])])[0]).toMatchObject({
      id: 'k1', drug: 'Ketamine', drawnUp: 200, wasted: null, unit: 'mg', witnessName: 'Rana Aziz',
    });
  });

  test('an entry on a signed case is an addendum; a delivered row says the server has it', () => {
    const late = rowOf(eventStatement(stamp('e9', { addendum: true }), { kind: 'note', detail: 'Late' }));
    expect(late.addendum).toBe(1);
    const [read] = eventsFromRows([{ ...late, received_at: '2026-03-03 14:32:00+00', addendum: true }]);
    expect(read).toMatchObject({ addendum: true, receivedAt: '2026-03-03 14:32:00+00' });
  });

  test('a note keeps its text; an empty detail is stored as nothing', () => {
    expect(rowOf(eventStatement(stamp('e1'), { kind: 'note', detail: ' Patient moved ' })).detail).toBe('Patient moved');
    expect(rowOf(eventStatement(stamp('e2'), { kind: 'help_called', detail: '  ' })).detail).toBeNull();
    expect(rowOf(doseStatement(stamp('d1'), { drug: 'Ketamine', drugKey: null, strength: null, dose: 7, unit: 'mg', route: null }))).toMatchObject({
      called_out_by: null, read_back: 0, route: null,
    });
  });

  test('a strike updates the entry in place, once, and deletes nothing', () => {
    const s = strikeStatement('doses', 'd1', { status: 'entered_in_error', struckAt: now, struckByName: 'Dr Test' });
    expect(s.sql).toBe("UPDATE case_doses SET status = ?, struck_at = ?, struck_by_name = ? WHERE id = ? AND status != 'entered_in_error'");
    expect(s.params).toEqual(['entered_in_error', now, 'Dr Test', 'd1']);
    const struck = dosesFromRows([
      { id: 'd1', case_id: 'case-1', happened_at: now, drug: 'Ketamine', dose: 7, unit: 'mg', status: 'entered_in_error', struck_at: now, struck_by_name: 'Dr Test' },
    ])[0];
    expect(struck).toMatchObject({ status: 'entered_in_error', struckAt: now, struckByName: 'Dr Test', enteredAt: now });
  });

  test('a correction is two writes: the new entry naming the old one, and the old one struck', () => {
    const s = stamp('d2', { replaces: 'd1' });
    const write = doseStatement(s, { drug: 'Ketamine', drugKey: 'ketamine', strength: null, dose: 70, unit: 'mg', route: 'IV' });
    const both = correctionStatements('doses', 'd1', write, s);
    expect(both).toHaveLength(2);
    expect(rowOf(both[0])).toMatchObject({ replaces: 'd1', dose: 70 });
    expect(both[1].sql).toMatch(/^UPDATE case_doses SET status = \?/);
    expect(both[1].params).toEqual(['entered_in_error', now, 'Dr Test', 'd1']);
  });

  test('changes of the case: skipped steps, recovery, the signature and who is charting', () => {
    const skip = skippedStepsStatement('case-1', ['checklist_1']);
    expect(tableOf(skip)).toBe('surgical_cases');
    expect(skip.params).toEqual(['["checklist_1"]', 'case-1']);
    expect(skip.sql).toContain("status != 'signed'");

    const recovery = recoveryStatement('case-1');
    expect(recovery.sql).toBe("UPDATE surgical_cases SET status = 'recovery' WHERE id = ? AND status IN ('planned', 'running')");

    const sign = signStatement('case-1', author, now);
    expect(sign.sql).toContain("status = 'signed'");
    expect(sign.sql).toContain("status != 'signed'");
    expect(sign.params).toEqual([now, 'user-1', 'Dr Test', 'case-1']);

    const charting = chartingStatement('case-1', { userId: 'user-2', userName: 'Dr Other', deviceId: 'device-2' }, now);
    expect(charting.sql).toBe(
      "UPDATE surgical_cases SET charting_user_id = ?, charting_user_name = ?, charting_device_id = ?, charting_since = ? WHERE id = ? AND status != 'signed'",
    );
    expect(charting.params).toEqual(['user-2', 'Dr Other', 'device-2', now, 'case-1']);

    const signed = caseFromRow({ id: 'case-1', patient_id: 'p', status: 'signed', signed_at: now, signed_by_name: 'Dr Test', skipped_steps: '["checklist_1", 5]' });
    expect(signed).toMatchObject({ status: 'signed', signedAt: now, signedByName: 'Dr Test', skippedSteps: ['checklist_1'] });
  });

  test('a person joins and leaves: a new staff row, and the old one gets its end once', () => {
    const join = rowOf(staffStatement({ id: 's9', caseId: 'case-1', patientId: 'patient-1', userId: 'u2', name: 'Dr Next', role: 'anesthesia_provider', author, nowIso: now }));
    expect(join).toMatchObject({ case_id: 'case-1', patient_id: 'patient-1', role: 'anesthesia_provider', from_at: now, name: 'Dr Next' });
    const leave = staffEndStatement('s1', now);
    expect(leave.sql).toBe('UPDATE case_staff SET until_at = ? WHERE id = ? AND until_at IS NULL');
    expect(leave.params).toEqual([now, 's1']);
  });

  test('the server’s statuses read as they are; the older screens see recovery as running', () => {
    for (const status of ['planned', 'running', 'recovery', 'signed'] as const) {
      const c = caseFromRow({ id: 'c', patient_id: 'p', status })!;
      expect(c.status).toBe(status);
      expect(toAnesCase(c).status).toBe(status === 'signed' ? 'signed' : 'running');
    }
    expect(caseFromRow({ id: 'c', patient_id: 'p', status: 'nonsense' })?.status).toBe('running');
  });

  test('the events the server writes when charting changes hands are kept apart', () => {
    const rows = [
      { id: 'e1', case_id: 'c', happened_at: iso('14:00'), kind: 'anesthesia_start' },
      { id: 'e2', case_id: 'c', happened_at: iso('14:10'), kind: CHARTING_TAKEN_OVER, detail: 'Dr B took over charting from Dr A' },
      { id: 'e3', case_id: 'c', happened_at: iso('14:20'), kind: CHARTING_HANDOVER, detail: 'Dr B handed charting to Dr C' },
    ];
    const { charted, charting } = splitChartingEvents(eventsFromRows(rows));
    expect(charted.map((e) => e.id)).toEqual(['e1']);
    expect(charting.map((e) => e.id)).toEqual(['e2', 'e3']);
  });

  test('entries are sorted by the moment, whatever text form the time has', () => {
    const read = eventsFromRows([
      { id: 'b', happened_at: '2026-03-03T14:10:00.000Z', kind: 'incision' },
      { id: 'a', happened_at: '2026-03-03 14:05:00+00', kind: 'anesthesia_start' },
    ]);
    expect(read.map((e) => e.id)).toEqual(['a', 'b']);
  });

  test('rows that cannot be read are dropped or defaulted, never thrown on', () => {
    expect(caseFromRow(null)).toBeNull();
    expect(caseFromRow({ id: 'x' })).toBeNull();
    expect(casesFromRows(undefined)).toEqual([]);
    expect(casesFromRows([{ id: 'x' }, { id: 'c', patient_id: 'p', monitors: '{broken', skipped_steps: 'null', staffing_mode: 'other' }])).toMatchObject([
      { id: 'c', staffingMode: 'provider', skippedSteps: [], monitors: { ecg: { inUse: false, reason: '' } } },
    ]);
    expect(caseFromRow({ id: 'c', patient_id: 'p', monitors: '{"ecg":{"inUse":true,"reason":5},"bp_cuff":3}' })?.monitors).toMatchObject({
      ecg: { inUse: true, reason: '' },
      bp_cuff: { inUse: false, reason: '' },
    });
    expect(caseFromRow({ id: 'c', patient_id: 'p', no_separate_watcher: true })?.noSeparateWatcher).toBe(true);
    expect(staffFromRows([{ id: 's', role: 'pilot' }, { role: 'surgeon' }])).toEqual([]);
    expect(staffFromRows([{ id: 's', role: 'nurse', name: 'N' }])).toHaveLength(1);
    expect(staffFromRows(undefined)).toEqual([]);
    expect(eventsFromRows([{ id: 'e' }, { id: 'e2', happened_at: now }])).toEqual([]);
    expect(dosesFromRows([{ id: 'd', happened_at: now, drug: 'X', dose: 'abc', unit: 'mg' }])).toEqual([]);
    expect(dosesFromRows([{ id: 'd', happened_at: now, drug: 'X', dose: '2.5', unit: 'mg' }])[0].dose).toBe(2.5);
    expect(fluidsFromRows([{ id: 'f', happened_at: now, kind: 'soup', volume_ml: 5 }])).toEqual([]);
    expect(readingsFromRows([{ id: 'r', happened_at: now, pulse: '', systolic: Number.NaN, responds_to_voice: 'maybe' }])[0]).toMatchObject({
      pulse: null, systolic: null, respondsToVoice: null,
    });
    expect(readingsFromRows([{ id: 'r', happened_at: now, responds_to_voice: 'no' }])[0].respondsToVoice).toBe('no');
    expect(checklistsFromRows([{ id: 'c', happened_at: now, pause: 'checklist_9' }])).toEqual([]);
    expect(checklistsFromRows([{ id: 'c', happened_at: now, pause: 'checklist_3', answers: '{"a":"done","b":1,"c":""}' }])[0].answers).toEqual({ a: 'done' });
    expect(checklistsFromRows([{ id: 'c', happened_at: now, pause: 'checklist_3', answers: '7' }])[0].answers).toEqual({});
    expect(controlledDrugsFromRows([{ id: 'k', happened_at: now, drug: 'Ketamine' }])).toEqual([]);
  });
});
