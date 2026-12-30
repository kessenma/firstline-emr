// The spreadsheet side of the My cases import and the command line's rows (package C).
import { describe, expect, test } from 'bun:test';
import {
  IMPORT_TEMPLATE_HEADER,
  casesCsv,
  csvCell,
  dayRange,
  importClashes,
  importColumnOf,
  importRowsCsv,
  parseImportCsv,
  sortCaseLines,
  type CaseLine,
  type ImportRow,
} from './index';

const line = (over: Partial<CaseLine>): CaseLine => ({
  caseId: 'c',
  day: '2027-01-04',
  room: 'Room 1',
  position: 1,
  minutes: 60,
  standby: false,
  patientId: 'p',
  initials: 'A.T.',
  firstName: 'Amal',
  lastName: 'Testpatient',
  mrn: '1042',
  operation: 'Hernia repair',
  status: 'planned',
  confirmed: false,
  toConfirm: false,
  surgeons: [],
  assistants: [],
  anesthesia: [],
  nurses: [],
  ...over,
});

describe('reading a spreadsheet', () => {
  test('header spellings: MRN, Record number, Date, Theatre, Duration', () => {
    expect(importColumnOf('Record number')).toBe('mrn');
    expect(importColumnOf(' Date ')).toBe('plannedOn');
    expect(importColumnOf('Theatre')).toBe('room');
    expect(importColumnOf('Duration')).toBe('plannedMinutes');
    expect(importColumnOf('Ward')).toBeNull();
  });

  test('rows: day first or ISO days, whole numbers, standby words, blank lines skipped', () => {
    const parsed = parseImportCsv(
      'Record number,Date,Procedure,Room,Order,Minutes,Standby,Ward\n1042,4/1/2027,Hernia repair,Room 1,2,90,yes,B\n\n,2027-01-05,"Cleft lip, repair",,,,no,\n',
    );
    expect(parsed.problems).toEqual([]);
    expect(parsed.ignored).toEqual(['Ward']);
    expect(parsed.lines).toEqual([2, 4]);
    expect(parsed.rows[0]).toMatchObject({ mrn: '1042', plannedOn: '2027-01-04', operation: 'Hernia repair', room: 'Room 1', listPosition: 2, plannedMinutes: 90, standby: true });
    expect(parsed.rows[1]).toMatchObject({ mrn: null, plannedOn: '2027-01-05', operation: 'Cleft lip, repair', standby: false });
  });

  test('what stops a file: no day or operation column, a bad number, no rows', () => {
    expect(parseImportCsv('mrn,operation\n1,x\n').problems[0]).toContain('plannedOn');
    expect(parseImportCsv('plannedOn,operation,order\n2027-01-04,x,first\n').problems[0]).toContain('Line 2');
    expect(parseImportCsv(`${IMPORT_TEMPLATE_HEADER}\n`).problems).toEqual(['The file has a header but no rows.']);
    expect(parseImportCsv('').problems).toEqual(['The file is empty.']);
  });
});

describe('writing a spreadsheet', () => {
  test('cells: quotes when needed, and a formula start is kept as text', () => {
    expect(csvCell('a, b')).toBe('"a, b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell('-5')).toBe('-5');
    expect(csvCell(null)).toBe('');
    expect(csvCell(true)).toBe('yes');
  });

  test('import rows written and read back are the same rows', () => {
    const rows: ImportRow[] = [
      { mrn: '1042', plannedOn: '2027-01-04', operation: 'Hernia repair, left', room: 'Room 1', listPosition: 2, plannedMinutes: 90, standby: true, surgeonEmail: 'x@testaccount.invalid' },
      { firstName: 'Dina', lastName: 'Testpatient (run-1)', dob: '1959-04-13', plannedOn: '2027-01-05', operation: 'Thyroidectomy' },
    ];
    const back = parseImportCsv(importRowsCsv(rows));
    expect(back.problems).toEqual([]);
    expect(back.rows[0]).toMatchObject(rows[0]!);
    expect(back.rows[1]).toMatchObject(rows[1]!);
  });

  test('the export: initials unless names, people joined, read back by the import', () => {
    const csv = casesCsv([line({ surgeons: ['Test Clinician 1', 'Test Clinician 2'], standby: true })], { names: false });
    const [head, first] = csv.split('\r\n');
    expect(head).toContain(',initials,');
    expect(head).not.toContain('firstName');
    expect(first).toBe('2027-01-04,Room 1,1,60,yes,1042,A.T.,Hernia repair,planned,no,Test Clinician 1; Test Clinician 2,,,');
    expect(casesCsv([line({})], { names: true })).toContain('Amal,Testpatient');
    const back = parseImportCsv(csv);
    expect(back.ignored).toEqual(['initials', 'status', 'confirmed', 'surgeons', 'assistants', 'anesthesiaTeam', 'nurses']);
    expect(back.rows[0]).toMatchObject({ mrn: '1042', plannedOn: '2027-01-04', room: 'Room 1', listPosition: 1, standby: true });
  });

  test('order: day, room (none last), standby last, place', () => {
    const sorted = sortCaseLines([
      line({ caseId: 'd', room: null }),
      line({ caseId: 'c', standby: true, position: 1 }),
      line({ caseId: 'b', position: 2 }),
      line({ caseId: 'a', position: 1 }),
      line({ caseId: 'e', day: '2027-01-03', room: 'Room 2' }),
    ]);
    expect(sorted.map((l) => l.caseId)).toEqual(['e', 'a', 'b', 'c', 'd']);
  });
});

describe('clashes of an import', () => {
  const rows: ImportRow[] = [
    { mrn: '1', plannedOn: '2027-01-04', operation: 'A', room: 'Room 1', listPosition: 1 },
    { mrn: '2', plannedOn: '2027-01-04', operation: 'B', room: 'room 1 ', listPosition: 3 },
    { mrn: '2', plannedOn: '2027-01-04', operation: 'C', room: 'Room 1', listPosition: 3 },
    { mrn: '3', plannedOn: '2027-01-05', operation: 'D' },
  ];
  const matched = [
    { index: 0, patientId: 'p1', initials: 'A.A.' },
    { index: 1, patientId: 'p2', initials: 'B.B.' },
    { index: 2, patientId: 'p2', initials: 'B.B.' },
    { index: 3, patientId: 'p3', initials: 'C.C.' },
  ];
  const existing = [
    { id: 'x', patientId: 'p1', plannedOn: '2027-01-04', room: 'Room 2', listPosition: 1, operation: 'Old case', cancelled: false },
    { id: 'y', patientId: 'p9', plannedOn: '2027-01-04', room: 'Room 1', listPosition: 1, operation: 'Other case', cancelled: false },
    { id: 'z', patientId: 'p3', plannedOn: '2027-01-05', room: null, listPosition: null, operation: 'Cancelled case', cancelled: true },
  ];

  test('a patient with a case that day, the same patient twice, a place already taken', () => {
    const clashes = importClashes(rows, matched, existing);
    expect(clashes.map((c) => `${c.index}:${c.kind}`)).toEqual(['0:patient_has_case', '0:place_taken', '2:same_patient_twice', '2:place_taken']);
    expect(clashes[0]!.text).toBe('A.A. already has a case on 2027-01-04: Old case');
    expect(clashes[1]!.text).toContain('by Other case');
    expect(clashes[3]!.text).toContain('by row 2');
  });

  test('cancelled cases and unmatched rows never clash', () => {
    expect(importClashes(rows, [matched[3]!], existing)).toEqual([]);
    expect(importClashes(rows, [], existing)).toEqual([]);
  });
});

describe('--day, --from, --to', () => {
  test('one day, a range, the server default, and what is refused', () => {
    expect(dayRange({ day: '2027-01-04' })).toEqual({ from: '2027-01-04', to: '2027-01-04' });
    expect(dayRange({ from: '2027-01-04', to: '2027-01-08' })).toEqual({ from: '2027-01-04', to: '2027-01-08' });
    expect(dayRange({ from: '2027-01-04' })).toEqual({ from: '2027-01-04', to: null });
    expect(dayRange({})).toEqual({ from: null, to: null });
    expect(dayRange({ day: '2027-02-30' })).toContain('YYYY-MM-DD');
    expect(dayRange({ day: '2027-01-04', from: '2027-01-04' })).toContain('not both');
    expect(dayRange({ to: '2027-01-04' })).toContain('--to goes with --from');
    expect(dayRange({ from: '2027-01-05', to: '2027-01-04' })).toContain('before');
  });
});
