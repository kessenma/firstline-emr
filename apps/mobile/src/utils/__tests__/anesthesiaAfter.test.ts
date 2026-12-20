// After "Anesthesia end", the record as the Summary reads it, and what is running at a handover
// (utils/anesthesia: after.ts, recordView.ts, running.ts).
import { DRUG_LIST, MINUTE_MS, templateByKey } from '@firstline/shared/anesthesia';
import { anesCase, at, dose, event, fluid, iso, reading, record } from '@firstline/shared/anesthesia/testing';
import {
  RECOVERY_NOTE_KIND,
  RECOVERY_ROUND_INTERVAL_MIN,
  afterMissing,
  afterView,
  emptyRecoveryNote,
  handoverSummary,
  isRecoveryNote,
  readRecoveryNote,
  recoveryNoteLine,
  recoveryRoundLine,
  splitAfterNotes,
} from '../anesthesia/after';
import { CORRECTION, LATE_ENTRY, WAITING_TO_SYNC, phoneRecordLines, replaceFormFor } from '../anesthesia/recordView';
import { runningNow } from '../anesthesia/running';
import type { PhoneControlledDrug, PhoneEvent } from '../anesthesia/rows';
import type { UnsentChange } from '../anesthesia/unsent';

const extras = { receivedAt: iso('14:59'), replaces: null, addendum: false };
const note = (clock: string, detail: string, over: Partial<PhoneEvent> = {}): PhoneEvent =>
  ({ ...event('note', clock, { detail }), kind: RECOVERY_NOTE_KIND, ...extras, ...over }) as PhoneEvent;

describe('after anesthesia end', () => {
  const ended = record({
    events: [event('anesthesia_start', '14:00'), event('surgery_end', '14:40'), event('anesthesia_end', '14:50')],
    doses: [dose('Ketamine', 100, 'mg', '14:05', { drugKey: 'ketamine' }), dose('Ketamine', 50, 'mg', '14:25', { drugKey: 'ketamine' })],
    fluids: [fluid('fluid_in', 500, '14:10')],
    readings: [reading('14:45', { pulse: 80, systolic: 120, diastolic: 70, spo2: 97 }), reading('15:00', { pulse: 78, systolic: null, diastolic: null, spo2: 98 })],
  });

  test('while the case runs there is no After', () => {
    const running = record({ events: [event('anesthesia_start', '14:00')] });
    expect(afterView(running, at('14:30'))).toEqual({ endMs: null, rounds: [], nextRoundInMs: null, sinceEndMs: null });
    expect(recoveryRoundLine(afterView(running, at('14:30')))).toBeNull();
    expect(afterMissing(running, [])).toEqual([]);
  });

  test('rounds since the end, and a slower timer that only counts', () => {
    const view = afterView(ended, at('15:05'));
    expect(view.endMs).toBe(at('14:50'));
    expect(view.rounds.map((r) => r.pulse)).toEqual([78]);
    // Counted from the last round in recovery, at the draft interval.
    expect(view.nextRoundInMs).toBe((RECOVERY_ROUND_INTERVAL_MIN - 5) * MINUTE_MS);
    expect(recoveryRoundLine(view)).toBe(`Next round in ${RECOVERY_ROUND_INTERVAL_MIN - 5} min`);
    expect(recoveryRoundLine(afterView(ended, at('15:20')))).toBe('Round due 5 min ago');
    // No round yet in recovery: counted from anesthesia end.
    const none = afterView(record({ events: ended.events }), at('14:52'));
    expect(none.rounds).toEqual([]);
    expect(none.nextRoundInMs).toBe((RECOVERY_ROUND_INTERVAL_MIN - 2) * MINUTE_MS);
  });

  test('the handover summary lists what was charted, and nothing else', () => {
    expect(handoverSummary({ operation: 'Tibial nail', technique: 'Spinal', record: ended })).toEqual([
      'Tibial nail · Spinal',
      'Anesthesia 14:00 to 14:50 (50 min)',
      'Surgery end 14:40',
      'Ketamine: 150 mg in all',
      'Fluid in: 500 ml',
      'Last round of the case 14:45: 120/70 · pulse 80 · SpO2 97',
    ]);
  });

  test('the note after: any complication, yes or no, never answered for the person', () => {
    expect(emptyRecoveryNote()).toEqual({ complication: null, text: '' });
    expect(readRecoveryNote(emptyRecoveryNote())).toEqual({ ok: false, error: 'Say whether there was any complication.' });
    expect(readRecoveryNote({ complication: 'yes', text: '  ' })).toEqual({ ok: false, error: 'Say what the complication was.' });
    expect(readRecoveryNote({ complication: 'no', text: '' })).toEqual({ ok: true, detail: 'Complication: no' });
    expect(readRecoveryNote({ complication: 'yes', text: ' Nausea, settled ' })).toEqual({ ok: true, detail: 'Complication: yes. Nausea, settled' });
    expect(recoveryNoteLine({ detail: 'Complication: no' })).toBe('Note after: Complication: no');
  });

  test('notes after are kept apart from steps and notes, and their absence is listed as missing', () => {
    const n = note('15:10', 'Complication: no');
    expect(isRecoveryNote(n)).toBe(true);
    const step = { ...event('incision', '14:10'), ...extras } as PhoneEvent;
    expect(splitAfterNotes([step, n])).toEqual({ charted: [step], afterNotes: [n] });
    expect(afterMissing(ended, [])).toEqual([{ key: 'recovery_note', text: 'No note after the case (any complication?)' }]);
    expect(afterMissing(ended, [n])).toEqual([]);
    // A struck note is no note.
    expect(afterMissing(ended, [note('15:10', 'Complication: no', { status: 'entered_in_error' })])).toHaveLength(1);
  });
});

describe('the record as the Summary reads it', () => {
  const held: UnsentChange = {
    id: 'case_doses:d2', table: 'case_doses', rowId: 'd2', caseId: 'c', patientId: 'p', op: 'PUT', data: {}, code: 'feature_off', message: '', refusedAt: iso('14:30'),
  };
  const doseA = { ...dose('Ketamine', 7, 'mg', '14:05', { id: 'd1', drugKey: 'ketamine', status: 'entered_in_error', struckAt: iso('14:07'), struckByName: 'Dr Test' }), ...extras };
  const doseB = { ...dose('Ketamine', 70, 'mg', '14:06', { id: 'd2', drugKey: 'ketamine' }), receivedAt: null, replaces: 'd1', addendum: false };
  const waiting = { ...event('incision', '14:10', { id: 'e1' }), receivedAt: null, replaces: null, addendum: false };
  const lateNote = { ...event('note', '15:30', { id: 'e2', detail: 'Family told' }), ...extras, addendum: true };
  const controlled: PhoneControlledDrug = {
    ...event('note', '14:50', { id: 'k1' }), ...extras, drug: 'Ketamine', drugKey: 'ketamine', drawnUp: 200, wasted: null, unit: 'mg', witnessUserId: null, witnessName: null,
  } as unknown as PhoneControlledDrug;
  const charting = { ...event('note', '14:20', { id: 'x1', detail: 'Dr B took over charting from Dr A' }), kind: 'charting_taken_over', ...extras } as unknown as PhoneEvent;

  const lines = phoneRecordLines({
    record: record({ events: [waiting, lateNote], doses: [doseA, doseB] }),
    afterNotes: [note('15:10', 'Complication: no', { id: 'n1' })],
    controlledDrugs: [controlled],
    chartingEvents: [charting],
    unsent: new Map([['d2', held]]),
  });
  const line = (id: string) => lines.find((l) => l.id === id)!;

  test('oldest first, every kind of entry on one list', () => {
    expect(lines.map((l) => l.id)).toEqual(['d1', 'd2', 'e1', 'x1', 'k1', 'n1', 'e2']);
  });

  test('the marks: not on the server, waiting to sync, late entry, correction', () => {
    expect(line('d2').marks).toEqual(['Not on the server', CORRECTION]);
    expect(line('d2').notOnServer).toBe(true);
    expect(line('e1').marks).toEqual([WAITING_TO_SYNC]);
    expect(line('e2').marks).toEqual([LATE_ENTRY]);
    expect(line('e2').text).toBe('Late note: Family told');
    expect(line('d1').marks).toEqual([]);
    expect(line('d1').struck).toBe(true);
  });

  test('the lines the phone adds', () => {
    expect(line('n1')).toMatchObject({ table: 'events', text: 'Note after: Complication: no' });
    expect(line('k1')).toMatchObject({ table: 'controlledDrugs', text: 'Controlled drug log. Ketamine: drawn up 200 mg' });
    // The server's own sentence, never struck from here, and on the server by definition.
    expect(line('x1')).toMatchObject({ table: 'charting', text: 'Dr B took over charting from Dr A', marks: [], notOnServer: false });
  });

  test('which form charts the replacement of a struck entry', () => {
    expect(replaceFormFor({ table: 'readings', text: '' })).toBe('round');
    expect(replaceFormFor({ table: 'doses', text: '' })).toBe('dose');
    expect(replaceFormFor({ table: 'fluids', text: '' })).toBe('fluid');
    expect(replaceFormFor({ table: 'events', text: 'Note: moved' })).toBe('note');
    expect(replaceFormFor({ table: 'events', text: 'Incision' })).toBeNull();
    expect(replaceFormFor({ table: 'checklists', text: '' })).toBeNull();
    expect(replaceFormFor({ table: 'charting', text: '' })).toBeNull();
  });
});

describe('what is running, for the person taking over', () => {
  test('timers, the last readings, open reminders and totals, as lines', () => {
    const running = runningNow({
      anesCase: anesCase({ technique: 'Spinal' }),
      template: templateByKey('spinal')!,
      record: record({
        events: [event('anesthesia_start', '14:00')],
        doses: [dose('Ketamine', 7, 'mg', '14:05', { drugKey: 'ketamine' })],
        fluids: [fluid('fluid_in', 500, '14:10')],
        readings: [reading('14:05', { pulse: 76, systolic: 118, diastolic: 72, spo2: 98 })],
      }),
      drugs: DRUG_LIST,
      nowMs: at('14:20'),
    });
    expect(running.now).toEqual([
      'Technique: Spinal',
      '20:00 since anesthesia start',
      'Last round 14:05: 118/72 · pulse 76 · SpO2 98',
      'Next step: Checklist pause 1',
    ]);
    expect(running.reminders).toEqual(expect.arrayContaining(['Round overdue by 10:00', 'Antibiotic not charted yet']));
    expect(running.totals).toEqual(['Ketamine 7 mg', 'Fluid in 500 ml']);
  });

  test('a case with nothing charted says so', () => {
    const empty = runningNow({ anesCase: anesCase({ technique: '' }), template: templateByKey('spinal')!, record: record(), drugs: DRUG_LIST, nowMs: at('14:20') });
    expect(empty.now.slice(0, 2)).toEqual(['Anesthesia start not charted yet', 'No round yet']);
    expect(empty.totals).toEqual([]);
  });
});
