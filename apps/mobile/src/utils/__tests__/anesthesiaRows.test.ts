import {
  ALL_CASES_SQL,
  ANES_TABLES,
  CASE_SQL,
  ENTRY_TABLE_NAMES,
  PATIENT_CASE_COUNT_SQL,
  STAFF_SQL,
  caseFromRow,
  casesFromRows,
  checklistStatement,
  checklistsFromRows,
  doseStatement,
  dosesFromRows,
  entriesSql,
  eventStatement,
  eventsFromRows,
  fluidStatement,
  fluidsFromRows,
  readingStatement,
  readingsFromRows,
  signStatement,
  skippedStepsStatement,
  staffFromRows,
  startCaseStatements,
  strikeStatement,
  type Statement,
} from '../anesthesia/rows';
import { PATIENT_FACTS_SQL, WEIGHT_READINGS_SQL } from '../anesthesia/chartFacts';
import { emptyRoundDraft, readRound, roundFields } from '@firstline/shared/anesthesia';
import type { StartCaseValue } from '@firstline/shared/anesthesia';
import type { Author } from '@firstline/shared/anesthesia';
import { iso, monitors } from '@firstline/shared/anesthesia/testing';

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

describe('anesthesia rows (local-only tables)', () => {
  test('seven prototype tables, each with a proto_ name', () => {
    expect(Object.values(ANES_TABLES)).toEqual([
      'proto_surgical_cases', 'proto_case_staff', 'proto_case_events', 'proto_case_doses',
      'proto_case_fluids', 'proto_case_readings', 'proto_case_checklist',
    ]);
    expect(Object.values(ENTRY_TABLE_NAMES).every((t) => t.startsWith('proto_case_'))).toBe(true);
  });

  test('reads are single-table selects', () => {
    for (const sql of [CASE_SQL, ALL_CASES_SQL, PATIENT_CASE_COUNT_SQL, STAFF_SQL, entriesSql('doses'), WEIGHT_READINGS_SQL, PATIENT_FACTS_SQL]) {
      expect(sql).toMatch(/^SELECT /);
      expect(sql).not.toMatch(/JOIN|DELETE|UPDATE|INSERT/i);
    }
    expect(entriesSql('readings')).toContain('proto_case_readings');
  });

  test('starting a case writes the case and the people on it, and reads back the same', () => {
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
    expect(statements.map(tableOf)).toEqual(['proto_surgical_cases', 'proto_case_staff', 'proto_case_staff']);
    const read = caseFromRow(rowOf(statements[0]));
    expect(read).toEqual({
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
      deviceId: 'device-1',
      signedAt: null,
      signedByName: null,
    });
    const staff = staffFromRows(statements.slice(1).map(rowOf));
    expect(staff.map((s) => [s.id, s.role, s.userId, s.name])).toEqual([
      ['staff-1', 'surgeon', 'u1', 'Dr Surgeon'],
      ['staff-2', 'watcher', null, 'Dr Surgeon'],
    ]);
    expect(staff[0].fromAt).toBe(now);
    expect(staff[0].untilAt).toBeNull();
  });

  test('every entry stores happened-at, entered-at, author and device', () => {
    const happenedAt = iso('14:05');
    const common = { caseId: 'case-1', happenedAt, author, nowIso: now };
    const round = readRound({ ...emptyRoundDraft(), pulse: '76', spo2: '98' }, roundFields(monitors('pulse_oximeter')), true);
    if (!round.ok) throw new Error('round should read');
    const statements = [
      eventStatement({ id: 'e1', kind: 'incision', ...common }),
      doseStatement({
        id: 'd1',
        value: { drug: 'Ketamine', drugKey: 'ketamine', strength: null, dose: 7, unit: 'mg', route: 'IV', calledOutBy: 'Dr Surgeon', readBack: true },
        ...common,
      }),
      fluidStatement({ id: 'f1', kind: 'fluid_in', volumeMl: 500, label: 'Ringer', ...common }),
      readingStatement({ id: 'r1', values: { ...round.values, respondsToVoice: 'yes' }, ...common }),
      checklistStatement({ id: 'c1', pause: 'checklist_1', answers: { identity: 'done', allergy: 'No' }, ...common }),
    ];
    for (const s of statements) {
      expect(rowOf(s)).toMatchObject({
        case_id: 'case-1',
        happened_at: happenedAt,
        entered_at: now,
        author_id: 'user-1',
        author_name: 'Dr Test',
        device_id: 'device-1',
        status: 'final',
      });
    }
    expect(eventsFromRows([rowOf(statements[0])])[0]).toMatchObject({ id: 'e1', kind: 'incision', detail: null, enteredAt: now });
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
  });

  test('a note keeps its text; an empty detail is stored as nothing', () => {
    const base = { caseId: 'case-1', happenedAt: now, author, nowIso: now };
    expect(rowOf(eventStatement({ id: 'e1', kind: 'note', detail: ' Patient moved ', ...base })).detail).toBe('Patient moved');
    expect(rowOf(eventStatement({ id: 'e2', kind: 'help_called', detail: '  ', ...base })).detail).toBeNull();
    expect(rowOf(doseStatement({
      id: 'd1', value: { drug: 'Ketamine', drugKey: null, strength: null, dose: 7, unit: 'mg', route: null }, ...base,
    }))).toMatchObject({ called_out_by: null, read_back: 0, route: null });
  });

  test('a correction updates the entry in place and deletes nothing', () => {
    const s = strikeStatement('doses', 'd1', { status: 'entered_in_error', struckAt: now, struckByName: 'Dr Test' });
    expect(s.sql).toBe('UPDATE proto_case_doses SET status = ?, struck_at = ?, struck_by_name = ? WHERE id = ?');
    expect(s.params).toEqual(['entered_in_error', now, 'Dr Test', 'd1']);
    const struck = dosesFromRows([
      { id: 'd1', case_id: 'case-1', happened_at: now, drug: 'Ketamine', dose: 7, unit: 'mg', status: 'entered_in_error', struck_at: now, struck_by_name: 'Dr Test' },
    ])[0];
    expect(struck).toMatchObject({ status: 'entered_in_error', struckAt: now, struckByName: 'Dr Test', enteredAt: now });
  });

  test('skipped steps and the pretend signature are updates on the case', () => {
    const skip = skippedStepsStatement('case-1', ['checklist_1'], now);
    expect(tableOf(skip)).toBe('proto_surgical_cases');
    expect(skip.params).toEqual(['["checklist_1"]', now, 'case-1']);
    const sign = signStatement('case-1', author, now);
    expect(sign.sql).toContain("status = 'signed'");
    expect(sign.sql).toContain("status != 'signed'");
    expect(sign.params).toEqual([now, 'user-1', 'Dr Test', now, 'case-1']);
    const signed = caseFromRow({ id: 'case-1', patient_id: 'p', status: 'signed', signed_at: now, signed_by_name: 'Dr Test', skipped_steps: '["checklist_1", 5]' });
    expect(signed).toMatchObject({ status: 'signed', signedAt: now, signedByName: 'Dr Test', skippedSteps: ['checklist_1'] });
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
    expect(staffFromRows([{ id: 's', role: 'pilot' }, { role: 'surgeon' }])).toEqual([]);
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
  });
});
