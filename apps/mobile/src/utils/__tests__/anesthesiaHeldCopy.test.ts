// The copy of held (refused) anesthesia changes a person can share before discarding them
// (utils/anesthesia/heldCopy.ts, open-prs board PR-Q9): readable for a clinician, enough to find
// the record (initials and record number as the chart shows them, case), and no internal ids.
import { ANESTHESIA_TABLES } from '@firstline/shared/anesthesia';
import { heldCopyText, heldDay, heldFields, heldPatient, heldTime, HELD_COPY_TITLE } from '../anesthesia/heldCopy';
import { CASE_SIGNED, FEATURE_OFF, type UnsentChange } from '../anesthesia/unsent';

/** A local wall-clock time as stored (ISO), so the expected text doesn't depend on the time zone. */
const at = (h: number, m: number) => new Date(2026, 11, 28, h, m).toISOString();

const PATIENT_ID = '7f1c2a4e-1111-4c4c-9a9a-000000000001';
const CASE_ID = '7f1c2a4e-2222-4c4c-9a9a-000000000002';
const ENTRY_ID = '7f1c2a4e-3333-4c4c-9a9a-000000000003';
const AUTHOR_ID = '7f1c2a4e-4444-4c4c-9a9a-000000000004';

const note: UnsentChange = {
  id: `case_events:${ENTRY_ID}`,
  table: ANESTHESIA_TABLES.EVENTS,
  rowId: ENTRY_ID,
  caseId: CASE_ID,
  patientId: PATIENT_ID,
  op: 'PUT',
  data: {
    case_id: CASE_ID,
    patient_id: PATIENT_ID,
    kind: 'note',
    detail: 'Gave 500 ml more fluid',
    happened_at: at(13, 40),
    entered_at: at(13, 41),
    author_id: AUTHOR_ID,
    author_name: 'Dr Sara Haddad',
    device_id: 'device-abc',
    status: 'final',
    addendum: 0,
  },
  code: CASE_SIGNED,
  message: 'This record is signed. A new entry must be marked as an addendum.',
  refusedAt: at(14, 1),
};

const dose: UnsentChange = {
  id: `case_doses:dose-1`,
  table: ANESTHESIA_TABLES.DOSES,
  rowId: 'dose-1',
  caseId: CASE_ID,
  patientId: PATIENT_ID,
  op: 'PUT',
  data: { drug: 'Ketamine', dose: 50, unit: 'mg', route: 'IV', read_back: 1, happened_at: at(13, 20) },
  code: CASE_SIGNED,
  message: '',
  refusedAt: at(14, 0),
};

const context = {
  patients: [{ id: PATIENT_ID, first_name: 'Layla', last_name: 'Barakat', mrn: 42 }],
  cases: [{ id: CASE_ID, patient_id: PATIENT_ID, operation: 'Hernia repair', planned_on: '2026-12-28' }],
  copiedAt: at(15, 5),
};

describe('heldCopyText', () => {
  it('names the patient, the case and section, what changed, when, and why it was refused', () => {
    expect(heldCopyText([note], context)).toBe(
      [
        HELD_COPY_TITLE,
        'Copied from this phone on 28 Dec 2026, 15:05. The server did not take these changes, so they are not in the record.',
        '',
        '1. L.B., record number 000042',
        'Case: Hernia repair, 28 Dec 2026',
        'What: An entry (Events and notes)',
        'Changed:',
        '- Kind: Note',
        '- Detail: Gave 500 ml more fluid',
        '- Time: 28 Dec 2026, 13:40',
        '- Typed at: 28 Dec 2026, 13:41',
        '- Entered by: Dr Sara Haddad',
        '- Entered after signing: no',
        'Refused 28 Dec 2026, 14:01: This record is signed. A new entry must be marked as an addendum.',
      ].join('\n'),
    );
  });

  it('carries no internal ids and no full patient name, as the chart shows initials', () => {
    const copy = heldCopyText([note, dose], context);
    for (const id of [PATIENT_ID, CASE_ID, ENTRY_ID, AUTHOR_ID, 'device-abc', note.id, 'Layla', 'Barakat']) {
      expect(copy).not.toContain(id);
    }
  });

  it('a refused step of a drip and a refused handoff are named, with what was entered as it was entered', () => {
    // A made-up drug at a test rate.
    const step: UnsentChange = {
      ...dose,
      id: 'case_infusion_steps:step-1',
      table: 'case_infusion_steps',
      rowId: 'step-1',
      data: { infusion_id: 'step-1', step: 'start', drug: 'Test drug', rate: 0.0125, rate_unit: 'mcg/kg/min', happened_at: at(13, 20) },
    };
    const went: UnsentChange = {
      ...dose,
      id: 'case_handoffs:ho-1',
      table: 'case_handoffs',
      rowId: 'ho-1',
      data: { went_to: 'ward', went_to_label: 'Ward', receiver_name: 'Nurse Made-up', receiver_role: 'ward nurse', happened_at: at(13, 50) },
    };
    const copy = heldCopyText([step, went], context);
    expect(copy).toContain('What: An entry (Drips)');
    expect(copy).toContain('- Rate: 0.0125');
    expect(copy).toContain('- Rate unit: mcg/kg/min');
    expect(copy).toContain('What: An entry (After the case)');
    expect(copy).toContain('- Went to label: Ward');
    expect(copy).toContain('- Receiver name: Nurse Made-up');
    expect(copy).not.toContain('step-1');
  });

  it('numbers every change, oldest refusal first for the same case, and says why without a server sentence', () => {
    const copy = heldCopyText([note, dose], context);
    expect(copy.indexOf('1. L.B.')).toBeLessThan(copy.indexOf('Ketamine'));
    expect(copy).toContain('2. L.B., record number 000042');
    expect(copy).toContain('What: An entry (Drugs)');
    expect(copy).toContain('- Read back: yes');
    expect(copy).toContain('Refused 28 Dec 2026, 14:00: The server did not accept it.');
  });

  it('a case the server never took names itself from its own held copy', () => {
    const newCase: UnsentChange = {
      id: `surgical_cases:${CASE_ID}`,
      table: ANESTHESIA_TABLES.CASES,
      rowId: CASE_ID,
      caseId: CASE_ID,
      patientId: PATIENT_ID,
      op: 'PUT',
      data: { patient_id: PATIENT_ID, operation: 'Cleft lip repair', staffing_mode: 'local_only', created_at: at(9, 0) },
      code: FEATURE_OFF,
      message: '',
      refusedAt: at(9, 5),
    };
    const copy = heldCopyText([newCase], { ...context, cases: [] });
    expect(copy).toContain('Case: Cleft lip repair, 28 Dec 2026');
    expect(copy).toContain('What: This case (Case)');
    expect(copy).toContain('- Staffing mode: local only');
    expect(copy).toContain('The anesthesia record is switched off for your organization.');
  });

  it('a patient the phone no longer has is said so, not left blank', () => {
    const copy = heldCopyText([note], { ...context, patients: [], cases: [] });
    expect(copy).toContain('1. A patient whose chart is not on this phone');
  });

  it('nothing could be read: says so instead of an empty copy', () => {
    expect(heldCopyText([], context)).toContain('No refused changes could be read from this phone.');
  });
});

describe('the parts', () => {
  it('heldPatient: initials and record number as the chart shows them, either alone when the other is missing', () => {
    expect(heldPatient({ first_name: 'Layla', last_name: 'Barakat', mrn: 42 })).toBe('L.B., record number 000042');
    expect(heldPatient({ first_name: 'Layla', last_name: 'Barakat', mrn: null })).toBe('L.B.');
    expect(heldPatient({ mrn: '123' })).toBe('Record number 000123');
  });

  it('heldFields: a strike shows its status; JSON columns read as words', () => {
    expect(
      heldFields({ table: ANESTHESIA_TABLES.EVENTS, data: { status: 'entered_in_error', struck_at: at(14, 30), struck_by_name: 'Dr Sara Haddad' } }),
    ).toEqual(['- Status: entered in error', '- Struck through at: 28 Dec 2026, 14:30', '- Struck through by: Dr Sara Haddad']);
    expect(heldFields({ table: ANESTHESIA_TABLES.CHECKLIST, data: { pause: 'checklist_1', answers: '{"identity":"done","site_marked":"yes"}' } })).toEqual([
      '- Pause: Checklist pause 1',
      '- Answers: identity: done; site marked: yes',
    ]);
  });

  it('heldFields: the same reading order whatever order the row was stored in', () => {
    // The order a held note came back in on the simulator.
    const stored = {
      addendum: 0,
      author_name: 'Dr Sara Haddad',
      detail: 'Gave 500 ml more fluid',
      entered_at: at(13, 41),
      happened_at: at(13, 40),
      kind: 'note',
    };
    expect(heldFields({ table: ANESTHESIA_TABLES.EVENTS, data: stored })).toEqual([
      '- Kind: Note',
      '- Detail: Gave 500 ml more fluid',
      '- Time: 28 Dec 2026, 13:40',
      '- Typed at: 28 Dec 2026, 13:41',
      '- Entered by: Dr Sara Haddad',
      '- Entered after signing: no',
    ]);
  });

  it('heldTime: phone clock for a time, the text itself when it is not one', () => {
    expect(heldTime(at(8, 5))).toBe('28 Dec 2026, 08:05');
    expect(heldTime('soon')).toBe('soon');
    expect(heldTime(null)).toBe('');
  });

  it('heldDay: a stored calendar day stays that day', () => {
    expect(heldDay('2026-12-28')).toBe('28 Dec 2026');
    expect(heldDay('2026-01-03')).toBe('3 Jan 2026');
    expect(heldDay('next week')).toBe('next week');
  });
});
