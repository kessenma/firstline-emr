// The assessment before anesthesia on the phone (utils/anesthesia/assessment.ts), as jest can
// hold it without a screen:
// - saving writes ONE local row, with the columns the upload sends and the server reads;
// - a correction leaves the original row in the table and marks it as the server marks it;
//   nothing is deleted or overwritten;
// - the reader is the web's: its two checks and no others, every item may stay empty, and typed
//   text is kept as typed;
// - the fasting fields only put in their separators;
// - the two marks are the server's answer or they are left out: the phone's files name none of
//   the functions that decide a mark.
// Made-up people only; every value here is a test value.
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  LAST_SOLIDS_LABEL,
  ANESTHESIA_TABLES,
  ASSESSMENT_EMPTY_ERROR,
  ASSESSMENT_READY_NEEDS,
  NOT_READY_LABEL,
  emptyAssessmentDraft,
  readAssessmentDraft,
  validateServerEntryInput,
  type AssessmentDraft,
  type Author,
  type PatientClearanceResponse,
} from '@firstline/shared/anesthesia';
import { buildAnesthesiaRequest } from '../../services/powersync/anesthesiaUpload';
import { uploadRouteFor } from '../../services/powersync/uploadRoutes';
import {
  MARKS_NEED_CONNECTION,
  MARKS_WAIT_FOR_UPLOAD,
  READY_UNPICKED_NOTE,
  assessmentRowsFrom,
  assessmentSyncMark,
  assessmentsSignature,
  assessmentsView,
  dayInput,
  fastingInput,
  fastingParts,
  fastingReadBack,
  isClearanceAnswer,
  marksToShow,
  patientAssessments,
  readPhoneAssessment,
  saveAssessmentStatements,
  typedClock,
  typedDay,
  wheelStart,
  pickedInput,
  dayWithClock,
} from '../anesthesia/assessment';
import { WAITING_TO_SYNC } from '../anesthesia/recordView';
import { unsentMark, type UnsentChange } from '../anesthesia/unsent';

const PATIENT = '11111111-1111-4111-8111-111111111111';
const FIRST = '22222222-2222-4222-8222-222222222222';
const SECOND = '33333333-3333-4333-8333-333333333333';
const USER = '44444444-4444-4444-8444-444444444444';
const NOW = new Date(2026, 2, 3, 9, 0, 0).getTime();
const author: Author = { id: USER, name: 'Dr Made-up Tester', deviceId: 'test-phone-1' };

const filled = (over: Partial<AssessmentDraft> = {}): AssessmentDraft => ({
  ...emptyAssessmentDraft(),
  asaClass: 2,
  airway: { mallampati: '2', expected_difficult: 'no' },
  airwayNote: 'test airway note',
  lastSolidsAt: '2026-03-02T22:00',
  history: { heart: 'no', smoker: 'yes' },
  technique: 'General',
  planNote: 'test plan note',
  consentNoted: true,
  ready: true,
  note: 'test note',
  ...over,
});

const read = (draft: AssessmentDraft, over: { id?: string; replaces?: string | null } = {}) => {
  const result = readPhoneAssessment(draft, {
    id: over.id ?? FIRST,
    patientId: PATIENT,
    replaces: over.replaces ?? null,
    nowMs: NOW,
    deviceId: author.deviceId,
  });
  if (!result.ok) throw new Error(result.errors.join(' '));
  return result.value;
};

/** The statement as the row PowerSync would queue: column → value. */
function rowOf(statement: { sql: string; params: unknown[] }): Record<string, unknown> {
  const columns = /\(([^)]+)\) VALUES/.exec(statement.sql)![1].split(',').map((c) => c.trim());
  return Object.fromEntries(columns.map((c, i) => [c, statement.params[i]]));
}

describe('saving an assessment on the phone', () => {
  it('writes one local row, into the table the upload entry sends', () => {
    const statements = saveAssessmentStatements(read(filled()), author);
    expect(statements).toHaveLength(1);
    expect(statements[0].sql.startsWith(`INSERT INTO ${ANESTHESIA_TABLES.ASSESSMENTS} (`)).toBe(true);
    expect(uploadRouteFor(ANESTHESIA_TABLES.ASSESSMENTS)).toMatchObject({ kind: 'special', handler: 'anesthesia' });
    expect(rowOf(statements[0])).toEqual({
      id: FIRST,
      patient_id: PATIENT,
      case_id: null,
      happened_at: new Date(NOW).toISOString(),
      entered_at: new Date(NOW).toISOString(),
      author_id: USER,
      author_name: 'Dr Made-up Tester',
      device_id: 'test-phone-1',
      status: 'final',
      replaces: null,
      asa_class: 2,
      asa_emergency: 0,
      airway: JSON.stringify({ mallampati: '2', expected_difficult: 'no', note: 'test airway note' }),
      last_solids_at: new Date(2026, 2, 2, 22, 0).toISOString(),
      last_clear_fluids_at: null,
      history: JSON.stringify({ heart: 'no', smoker: 'yes' }),
      plan: 'General: test plan note',
      consent_noted: 1,
      ready: 1,
      note: 'test note',
    });
  });

  it('the row goes to the route that exists, and the server reads every column back as it was saved', () => {
    const body = read(filled());
    const row = rowOf(saveAssessmentStatements(body, author)[0]);
    const { id, ...opData } = row;
    const plan = buildAnesthesiaRequest(ANESTHESIA_TABLES.ASSESSMENTS, 'PUT', String(id), opData, null, author.deviceId);
    if (plan.kind !== 'request') throw new Error('expected a request');
    expect(plan.request.method).toBe('POST');
    expect(plan.request.path).toBe('/anesthesia/assessments');
    const parsed = validateServerEntryInput(ANESTHESIA_TABLES.ASSESSMENTS, plan.request.body);
    if (!parsed.ok) throw new Error(parsed.errors.join(' '));
    expect(parsed.value).toMatchObject({
      id: FIRST,
      patientId: PATIENT,
      caseId: null,
      replaces: null,
      deviceId: 'test-phone-1',
      asaClass: body.asaClass,
      asaEmergency: body.asaEmergency,
      airway: body.airway,
      lastSolidsAt: body.lastSolidsAt,
      lastClearFluidsAt: null,
      history: body.history,
      plan: body.plan,
      consentNoted: true,
      ready: true,
      note: body.note,
    });
  });

  it('stamps this phone as the device; everything else is the shared reader\'s answer', () => {
    const shared = readAssessmentDraft(filled(), { id: FIRST, patientId: PATIENT, nowMs: NOW });
    if (!shared.ok) throw new Error('expected ok');
    expect(read(filled())).toEqual({ ...shared.value, deviceId: 'test-phone-1' });
  });
});

describe('a correction keeps the original', () => {
  const correction = () => read(filled({ asaClass: 3 }), { id: SECOND, replaces: FIRST });

  it('adds a new row that names the one it replaces, and strikes that one: two statements, no delete', () => {
    const statements = saveAssessmentStatements(correction(), author, { id: FIRST });
    expect(statements).toHaveLength(2);
    expect(rowOf(statements[0])).toMatchObject({ id: SECOND, replaces: FIRST, asa_class: 3, status: 'final' });
    expect(statements[1].sql).toBe(
      `UPDATE ${ANESTHESIA_TABLES.ASSESSMENTS} SET status = ?, struck_at = ?, struck_by_name = ? WHERE id = ? AND status != 'entered_in_error'`,
    );
    // The marks the server gives the replaced one: struck at the correction's time, by its author.
    expect(statements[1].params).toEqual(['entered_in_error', new Date(NOW).toISOString(), 'Dr Made-up Tester', FIRST]);
    for (const s of statements) expect(/\bDELETE\b|\bREPLACE\b/i.test(s.sql)).toBe(false);
    // Only the three strike columns change: no answer of the original is overwritten.
    expect(/asa_class|airway|history|plan|ready|note|happened_at/.test(statements[1].sql)).toBe(false);
  });

  it('the strike uploads as a strike of that row, never as a delete', () => {
    const [, strike] = saveAssessmentStatements(correction(), author, { id: FIRST });
    const opData = { status: strike.params[0], struck_at: strike.params[1], struck_by_name: strike.params[2] };
    const plan = buildAnesthesiaRequest(ANESTHESIA_TABLES.ASSESSMENTS, 'PATCH', FIRST, opData, null, author.deviceId);
    if (plan.kind !== 'request') throw new Error('expected a request');
    expect(plan.request).toEqual({
      method: 'PATCH',
      path: `/anesthesia/assessments/${FIRST}`,
      body: { status: 'entered_in_error', struck_at: new Date(NOW).toISOString(), struck_by_name: 'Dr Made-up Tester' },
    });
    expect(buildAnesthesiaRequest(ANESTHESIA_TABLES.ASSESSMENTS, 'DELETE', FIRST, null, null, author.deviceId).kind).toBe('skip');
  });

  it('the original reads struck afterwards, with who and when, and the correction is the newest', () => {
    const first = rowOf(saveAssessmentStatements(read(filled()), author)[0]);
    const [insertNew, strike] = saveAssessmentStatements(correction(), author, { id: FIRST });
    const rows = assessmentRowsFrom([
      { ...first, status: strike.params[0], struck_at: strike.params[1], struck_by_name: strike.params[2] },
      { ...rowOf(insertNew), happened_at: new Date(NOW + 60_000).toISOString() },
    ]);
    const view = assessmentsView(rows);
    expect(view.newest?.id).toBe(SECOND);
    expect(view.earlier.map((r) => r.id)).toEqual([FIRST]);
    expect(view.earlier[0]).toMatchObject({ status: 'entered_in_error', struckByName: 'Dr Made-up Tester', asaClass: 2, ready: true });
  });

  it('a correction of one the server refused strikes the kept copy, not a synced row', () => {
    const held: UnsentChange = {
      id: `${ANESTHESIA_TABLES.ASSESSMENTS}:${FIRST}`,
      table: ANESTHESIA_TABLES.ASSESSMENTS,
      rowId: FIRST,
      caseId: null,
      patientId: PATIENT,
      op: 'PUT',
      data: { asa_class: 2 },
      code: 'feature_off',
      message: '',
      refusedAt: new Date(NOW).toISOString(),
    };
    const [, strike] = saveAssessmentStatements(correction(), author, { id: FIRST, held });
    expect(strike.sql.startsWith('UPDATE anesthesia_unsent SET data = ?')).toBe(true);
    expect(JSON.parse(String(strike.params[0]))).toMatchObject({ asa_class: 2, status: 'entered_in_error', struck_by_name: 'Dr Made-up Tester' });
  });

  it('refuses to save a correction that does not name what it replaces', () => {
    expect(() => saveAssessmentStatements(correction(), author, { id: 'another-id' })).toThrow();
    expect(() => saveAssessmentStatements(correction(), author)).toThrow();
  });
});

describe('the form records what was picked or typed, nothing more', () => {
  const ask = (draft: AssessmentDraft) => readPhoneAssessment(draft, { id: FIRST, patientId: PATIENT, nowMs: NOW, deviceId: 'test-phone-1' });

  it('every item may stay empty: any one answer is enough to save', () => {
    const singles: Partial<AssessmentDraft>[] = [
      { asaClass: 4 },
      { asaEmergency: true },
      { airway: { teeth: 'loose' } },
      { airwayNote: 'x' },
      { lastSolidsAt: '2026-03-02T22:00' },
      { lastClearFluidsAt: '2026-03-03T06:00' },
      { history: { diabetes: 'yes' } },
      { historyNote: 'x' },
      { technique: 'Spinal' },
      { planNote: 'x' },
      { consentNoted: true },
      { note: 'x' },
    ];
    for (const one of singles) expect(ask({ ...emptyAssessmentDraft(), ...one })).toMatchObject({ ok: true });
  });

  it('holds only the web\'s two checks: an empty form, and Ready without the class and the plan', () => {
    expect(ask(emptyAssessmentDraft())).toEqual({ ok: false, errors: [ASSESSMENT_EMPTY_ERROR] });
    expect(ask({ ...emptyAssessmentDraft(), ready: true })).toEqual({ ok: false, errors: [ASSESSMENT_READY_NEEDS] });
    expect(ask({ ...emptyAssessmentDraft(), ready: true, asaClass: 1, technique: 'General' })).toMatchObject({ ok: true });
  });

  it('works out nothing: no class, no airway verdict and no Ready follow from the other answers', () => {
    const body = read({
      ...emptyAssessmentDraft(),
      airway: { mallampati: '4', mouth_opening: 'limited', neck_movement: 'limited' },
      history: { heart: 'yes', lungs: 'yes', sleep_apnea: 'yes' },
      lastSolidsAt: '2026-03-03T08:55',
    });
    expect(body.asaClass).toBeNull();
    expect(body.asaEmergency).toBe(false);
    expect(Object.keys(body.airway)).toEqual(['mallampati', 'mouth_opening', 'neck_movement']);
    expect(body.ready).toBe(false);
    expect(body.plan).toBeNull();
    expect(body.note).toBeNull();
  });

  it('keeps typed text as typed: no unit is converted and no number is rounded', () => {
    const typed = 'wt 61.45 kg,  2 x 0.125 mg/kg (test)\nsecond line 1,5';
    const body = read({ ...emptyAssessmentDraft(), airwayNote: typed, historyNote: typed, planNote: typed, note: typed });
    expect(body.airway.note).toBe(typed);
    expect(body.history.note).toBe(typed);
    expect(body.plan).toBe(typed);
    expect(body.note).toBe(typed);
  });

  it('a fasting time is kept as the time typed, and never judged', () => {
    const body = read({ ...emptyAssessmentDraft(), lastSolidsAt: '2026-03-03T08:59', lastClearFluidsAt: '2026-03-03T09:00' });
    expect(body.lastSolidsAt).toBe(new Date(2026, 2, 3, 8, 59).toISOString());
    expect(body.lastClearFluidsAt).toBe(new Date(2026, 2, 3, 9, 0).toISOString());
    expect(Object.keys(body).some((k) => /enough|fasted|hours|score|risk/i.test(k))).toBe(false);
  });

  it('says plainly what an unpicked Ready choice is kept as', () => {
    expect(READY_UNPICKED_NOTE).toBe(`Nothing picked is kept as "${NOT_READY_LABEL}".`);
  });
});

describe('the typed fasting fields', () => {
  it('only put in the separators', () => {
    expect(typedDay('20260302')).toBe('2026-03-02');
    expect(typedDay('2026-03')).toBe('2026-03');
    expect(typedDay('2026')).toBe('2026');
    expect(typedDay('202603021')).toBe('2026-03-02');
    expect(typedClock('2200')).toBe('22:00');
    expect(typedClock('22')).toBe('22');
    expect(typedClock('7')).toBe('7');
  });

  it('both empty is nothing recorded; half filled is not silently completed', () => {
    expect(fastingInput('', '')).toBe('');
    expect(fastingInput('2026-03-02', '')).toBe('2026-03-02T');
    expect(fastingInput('', '22:00')).toBe('T22:00');
    const half = readPhoneAssessment(
      { ...emptyAssessmentDraft(), lastSolidsAt: fastingInput('2026-03-02', '') },
      { id: FIRST, patientId: PATIENT, nowMs: NOW, deviceId: 'd' },
    );
    expect(half.ok).toBe(false);
  });

  it('a stored time comes back as the two fields, and reads back as a day and a time', () => {
    expect(fastingParts('2026-03-02T22:00')).toEqual({ day: '2026-03-02', clock: '22:00' });
    expect(fastingParts('')).toEqual({ day: '', clock: '' });
    expect(fastingReadBack('2026-03-02', '22:00')).toBe('2 Mar 2026 22:00');
    expect(fastingReadBack('2026-03-02', '')).toBe('');
    expect(fastingReadBack('2026-13-45', '25:99')).toBe('');
  });

  it('the day buttons give this device\'s day, for a person to tap', () => {
    expect(dayInput(NOW)).toBe('2026-03-03');
    expect(dayInput(NOW, 1)).toBe('2026-03-02');
    expect(dayInput(new Date(2026, 2, 1, 0, 30).getTime(), 1)).toBe('2026-02-28');
  });
});

describe('reading the phone\'s rows', () => {
  const stored = (over: Record<string, unknown> = {}) => ({
    ...rowOf(saveAssessmentStatements(read(filled()), author)[0]),
    received_at: null,
    ...over,
  });

  it('marks an assessment the server does not have yet in the record\'s own words', () => {
    const [waiting] = assessmentRowsFrom([stored()]);
    const [onServer] = assessmentRowsFrom([stored({ received_at: '2026-03-03T09:00:05.000Z' })]);
    expect(assessmentSyncMark(waiting, new Map())).toBe(WAITING_TO_SYNC);
    expect(assessmentSyncMark(onServer, new Map())).toBeNull();
  });

  it('one the server refused is still read, with the refusal\'s mark', () => {
    const held: UnsentChange = {
      id: 'h1',
      table: ANESTHESIA_TABLES.ASSESSMENTS,
      rowId: FIRST,
      caseId: null,
      patientId: PATIENT,
      op: 'PUT',
      data: stored(),
      code: 'already_replaced',
      message: 'Another assessment already replaces that one.',
      refusedAt: '2026-03-03T09:01:00.000Z',
    };
    const rows = patientAssessments([], [held]);
    expect(rows.map((r) => r.id)).toEqual([FIRST]);
    expect(assessmentSyncMark(rows[0], new Map([[FIRST, held]]))).toBe(unsentMark('already_replaced'));
  });

  it('a row that cannot be read is dropped, not guessed', () => {
    expect(assessmentRowsFrom([{ id: 'x' }, { happened_at: '2026-03-03T09:00:00.000Z' }])).toEqual([]);
    expect(assessmentRowsFrom([stored({ airway: 'not json', history: '[1]' })])[0]).toMatchObject({ airway: {}, history: {} });
  });

  it('the signature changes when an assessment is added, struck or stored', () => {
    const a = assessmentRowsFrom([stored()]);
    const b = assessmentRowsFrom([stored({ received_at: '2026-03-03T09:00:05.000Z' })]);
    const c = assessmentRowsFrom([stored({ status: 'entered_in_error' })]);
    expect(new Set([assessmentsSignature([]), assessmentsSignature(a), assessmentsSignature(b), assessmentsSignature(c)]).size).toBe(4);
  });
});

describe('the two marks are the server\'s answer, or they are left out', () => {
  const answer: PatientClearanceResponse = {
    rule: 'both',
    needed: ['triage', 'anesthesia'],
    status: 'Pre-Op / Not Cleared',
    triage: { cleared: false, fromStatus: false, markedByName: null, markedAt: null },
    anesthesia: { ready: true, assessmentId: FIRST, byName: 'Dr Made-up Tester', at: '2026-03-03T09:00:00.000Z' },
    missing: ['triage'],
    triageMarkByHand: true,
  };

  it('shown only from an answer, with a connection, when nothing waits to be sent', () => {
    expect(marksToShow({ answer, failed: false, connected: true, unsentAssessment: false })).toEqual({ kind: 'shown', clearance: answer });
  });

  it('without a connection no mark is shown, even when an answer is still in hand', () => {
    expect(marksToShow({ answer, failed: false, connected: false, unsentAssessment: false })).toEqual({ kind: 'left_out', why: MARKS_NEED_CONNECTION });
    expect(marksToShow({ answer: null, failed: true, connected: true, unsentAssessment: false })).toEqual({ kind: 'left_out', why: MARKS_NEED_CONNECTION });
  });

  it('while an assessment waits to be sent the server\'s marks would be old: left out, not guessed', () => {
    expect(marksToShow({ answer, failed: false, connected: true, unsentAssessment: true })).toEqual({ kind: 'left_out', why: MARKS_WAIT_FOR_UPLOAD });
  });

  it('before the answer arrives nothing is shown', () => {
    expect(marksToShow({ answer: null, failed: false, connected: true, unsentAssessment: false })).toEqual({ kind: 'waiting' });
  });

  it('takes only the route\'s own shape as an answer', () => {
    expect(isClearanceAnswer(answer)).toBe(true);
    expect(isClearanceAnswer({ error: 'Not Found' })).toBe(false);
    expect(isClearanceAnswer(null)).toBe(false);
    expect(isClearanceAnswer({ ...answer, anesthesia: { ready: 'yes' } })).toBe(false);
  });

  it('no phone file of the assessment holds a copy of the rule that decides a mark', () => {
    const src = join(__dirname, '..', '..');
    const files = [
      'utils/anesthesia/assessment.ts',
      'hooks/useAnesthesiaAssessments.ts',
      'services/anesthesiaClearance.ts',
      'screens/anesthesia/AnesthesiaAssessmentScreen.tsx',
      'components/patient-chart/anesthesia/assessment/AssessmentPage.tsx',
      'components/patient-chart/anesthesia/assessment/AssessmentCardView.tsx',
      'components/patient-chart/anesthesia/assessment/AssessmentFormView.tsx',
      'components/patient-chart/anesthesia/assessment/ClearanceMarksBox.tsx',
    ];
    const deciders = /isAnesthesiaReady|triageIsCleared|checkMoveToCleared|statusIsCleared|neededMarks|isMoveToCleared|surgeryClearanceOf|CLEARED_STATUS/;
    for (const file of files) {
      const text = readFileSync(join(src, file), 'utf8');
      expect({ file, names: deciders.exec(text)?.[0] ?? null }).toEqual({ file, names: null });
      // The one airway mark comes from the person's own verdict item: no file here reads a finding.
      expect({ file, reads: /mallampati|mouth_opening|neck_movement/.exec(text)?.[0] ?? null }).toEqual({ file, reads: null });
    }
    // The answer comes from the one route that exists for it.
    expect(readFileSync(join(src, 'services/anesthesiaClearance.ts'), 'utf8')).toContain('/api/anesthesia/clearance?patientId=');
  });
});

// The fasting times are picked on the phone's own date and time wheels (FastingTimeField.tsx).
describe('the fasting wheels', () => {
  it('stand at the kept time when opened, or at this phone\'s minute while the field is empty', () => {
    expect(wheelStart('2026-03-02T22:00', NOW)).toEqual(new Date(2026, 2, 2, 22, 0, 0, 0));
    // Empty, or unreadable: the phone's time, with the seconds taken off (a wheel has no seconds).
    const odd = new Date(2026, 2, 3, 7, 41, 37, 512).getTime();
    expect(wheelStart('', odd)).toEqual(new Date(2026, 2, 3, 7, 41, 0, 0));
    expect(wheelStart('2026-13-45T25:99', odd)).toEqual(new Date(2026, 2, 3, 7, 41, 0, 0));
  });

  it('what was picked is kept to the minute, in this phone\'s own day and clock, and nothing is rounded', () => {
    expect(pickedInput(new Date(2026, 2, 2, 22, 7))).toBe('2026-03-02T22:07');
    expect(pickedInput(new Date(2026, 0, 1, 0, 1))).toBe('2026-01-01T00:01');
    // It goes back into the two parts the draft is made of, and reads back in words.
    expect(fastingParts(pickedInput(new Date(2026, 2, 2, 22, 7)))).toEqual({ day: '2026-03-02', clock: '22:07' });
    expect(fastingReadBack('2026-03-02', '22:07')).toBe('2 Mar 2026 22:07');
  });

  it('Android: the day of the first dialog with the clock of the second', () => {
    expect(dayWithClock(new Date(2026, 2, 2, 9, 30, 12), new Date(2020, 0, 1, 22, 7, 44))).toEqual(new Date(2026, 2, 2, 22, 7, 0, 0));
  });

  it('a picked time later than now is refused at the save with the web form\'s sentence', () => {
    const later = new Date(NOW + 60 * 60_000);
    const read = readPhoneAssessment({ ...emptyAssessmentDraft(), lastSolidsAt: pickedInput(later) }, { id: FIRST, patientId: PATIENT, nowMs: NOW, deviceId: 'd' });
    expect(read).toEqual({ ok: false, errors: [`${LAST_SOLIDS_LABEL}: the time can't be later than now.`] });
    const earlier = readPhoneAssessment({ ...emptyAssessmentDraft(), lastSolidsAt: pickedInput(new Date(NOW - 60 * 60_000)) }, { id: FIRST, patientId: PATIENT, nowMs: NOW, deviceId: 'd' });
    expect(earlier.ok).toBe(true);
  });
});
