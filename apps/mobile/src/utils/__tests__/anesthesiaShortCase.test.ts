// The short case on the phone (round 2, plan D9), its view model: what starting one writes, what
// the server reads of that write, and what the open case shows for each kind. Made-up people
// only; every number is a test value and names no regimen.
import {
  ANESTHESIA_TABLES,
  SHORT_CASE_KINDS,
  SHORT_CASE_KIND_LABELS,
  SHORT_CASE_MISSING,
  SHORT_KINDS_THAT_NEED_A_DOSE,
  validateCaseCreate,
  type Author,
  type ShortCaseKind,
} from '@firstline/shared/anesthesia';
import { dose, event, infusionStep, record } from '@firstline/shared/anesthesia/testing';
import { messageKey, setActiveI18n, setLanguage } from '@firstline/shared/i18n';
import { buildAnesthesiaRequest } from '../../services/powersync/anesthesiaUpload';
import { caseFromRow } from '../anesthesia/rows';
import * as words from '../anesthesia/shortCase';
import {
  SHORT_CASE_KIND_WORDS,
  SHORT_CASE_SENTENCES,
  SHORT_KIND_NEEDED,
  emptyShortStart,
  readShortStart,
  shortCaseListLine,
  shortCaseModel,
  shortCaseStatements,
  shortKindChoices,
  shortKindsDraftLine,
  shortRoundFields,
} from '../anesthesia/shortCase';

const CASE_ID = '11111111-1111-4111-8111-111111111111';
const PATIENT_ID = '22222222-2222-4222-8222-222222222222';
const EVENT_ID = '33333333-3333-4333-8333-333333333333';
const author: Author = { id: '44444444-4444-4444-8444-444444444444', name: 'Dr Test Person', deviceId: 'device-test' };
const NOW = '2026-03-03T14:20:00.000Z';
const STARTED = '2026-03-03T14:05:00.000Z';

const statements = (shortKind: ShortCaseKind, where: string | null = 'Ward 3') =>
  shortCaseStatements({ caseId: CASE_ID, patientId: PATIENT_ID, value: { shortKind, where }, startAtIso: STARTED, author, nowIso: NOW, newId: () => EVENT_ID });

/** A statement's columns and values as one object. */
function written(s: { sql: string; params: unknown[] }): Record<string, unknown> {
  const names = /\(([^)]+)\) VALUES/.exec(s.sql)![1].split(', ');
  return Object.fromEntries(names.map((n, i) => [n, s.params[i]]));
}

afterEach(() => setActiveI18n(null));

describe('starting a short case', () => {
  test('nothing is chosen for the person, and a kind is needed', () => {
    expect(emptyShortStart()).toEqual({ shortKind: null, where: '' });
    expect(readShortStart(emptyShortStart())).toEqual({ ok: false, error: SHORT_KIND_NEEDED });
    expect(readShortStart({ shortKind: 'not_a_kind' as ShortCaseKind, where: '' })).toEqual({ ok: false, error: SHORT_KIND_NEEDED });
  });

  test('the place is kept as typed, or left out', () => {
    expect(readShortStart({ shortKind: 'line', where: '  Ward 3, bed 2 ' })).toEqual({ ok: true, value: { shortKind: 'line', where: 'Ward 3, bed 2' } });
    expect(readShortStart({ shortKind: 'line', where: '   ' })).toEqual({ ok: true, value: { shortKind: 'line', where: null } });
  });

  test('the form offers the shared kinds in the shared order, marked as a draft', () => {
    expect(shortKindChoices().map((c) => c.value)).toEqual([...SHORT_CASE_KINDS]);
    expect(shortKindChoices().map((c) => c.label)).toEqual(SHORT_CASE_KINDS.map((k) => SHORT_CASE_KIND_LABELS[k]));
    expect(shortKindsDraftLine()).toBe('Draft, not yet checked by a clinician.');
  });

  test.each([...SHORT_CASE_KINDS])('%s: it writes the case and the confirmed start time, and nothing else', (kind) => {
    const made = statements(kind);
    expect(made).toHaveLength(2);
    expect(made[0].sql).toMatch(new RegExp(`^INSERT INTO ${ANESTHESIA_TABLES.CASES} `));
    expect(made[1].sql).toMatch(new RegExp(`^INSERT INTO ${ANESTHESIA_TABLES.EVENTS} `));
    const row = written(made[0]);
    expect(row).toMatchObject({
      id: CASE_ID,
      patient_id: PATIENT_ID,
      kind: 'short',
      short_kind: kind,
      operation: SHORT_CASE_KIND_LABELS[kind],
      hospital: 'Ward 3',
      status: 'running',
      charting_user_id: author.id,
      charting_device_id: 'device-test',
      created_at: NOW,
    });
    // No mission unless the start form settled one, no way of staffing, no equipment answer, no template.
    for (const column of ['mission_id', 'staffing_mode', 'monitors', 'encounter_id', 'planned_on']) expect(row).not.toHaveProperty(column);
    expect(row.template_key).toBe('');
    expect(row.technique).toBe('');
    // With a mission settled by the start form, the row carries it, and nothing else changes.
    const MISSION = '55555555-5555-4555-8555-555555555555';
    const onMission = shortCaseStatements({ caseId: CASE_ID, patientId: PATIENT_ID, value: { shortKind: kind, where: 'Ward 3' }, startAtIso: STARTED, missionId: MISSION, author, nowIso: NOW, newId: () => EVENT_ID });
    expect(onMission).toHaveLength(2);
    expect(written(onMission[0])).toEqual({ ...row, mission_id: MISSION });
    expect(written(shortCaseStatements({ caseId: CASE_ID, patientId: PATIENT_ID, value: { shortKind: kind, where: 'Ward 3' }, startAtIso: STARTED, missionId: null, author, nowIso: NOW, newId: () => EVENT_ID })[0])).toEqual(row);
    // The one entry: the start, at the time the person confirmed, not at the time of saving.
    expect(written(made[1])).toMatchObject({ id: EVENT_ID, case_id: CASE_ID, patient_id: PATIENT_ID, kind: 'anesthesia_start', happened_at: STARTED, entered_at: NOW, status: 'final' });
  });

  test('no statement of a short case is a dose, a drip, a round or a note', () => {
    const tables = SHORT_CASE_KINDS.flatMap((k) => statements(k)).map((s) => /INSERT INTO (\w+)/.exec(s.sql)![1]);
    expect([...new Set(tables)].sort()).toEqual([ANESTHESIA_TABLES.EVENTS, ANESTHESIA_TABLES.CASES].sort());
  });
});

describe('a short case started with no connection, when it is sent', () => {
  test('the queued row is the body the server reads as a short case', () => {
    const row = written(statements('nerve_block', null)[0]);
    const { id, ...opData } = row;
    const plan = buildAnesthesiaRequest(ANESTHESIA_TABLES.CASES, 'PUT', String(id), opData as never, null, author.deviceId);
    expect(plan.kind).toBe('request');
    if (plan.kind !== 'request') return;
    expect(plan.request.method).toBe('POST');
    expect(plan.request.path).toBe('/anesthesia/cases');
    const read = validateCaseCreate(plan.request.body);
    expect(read).toMatchObject({
      ok: true,
      value: { id: CASE_ID, patientId: PATIENT_ID, kind: 'short', shortKind: 'nerve_block', operation: 'Nerve block', status: 'running', staffingMode: null, monitors: null, missionId: null, hospital: null },
    });
  });

  test("a change of a stored case never carries its kind: a case's kind cannot be changed", () => {
    const plan = buildAnesthesiaRequest(ANESTHESIA_TABLES.CASES, 'PATCH', CASE_ID, { kind: 'operation', short_kind: null } as never, null, author.deviceId);
    expect(plan.kind).toBe('skip');
    const mixed = buildAnesthesiaRequest(ANESTHESIA_TABLES.CASES, 'PATCH', CASE_ID, { kind: 'operation', skipped_steps: '[]' } as never, null, author.deviceId);
    expect(mixed.kind === 'request' ? Object.keys(mixed.request.body as object) : []).toEqual(['skipped_steps']);
  });
});

describe('reading a stored case', () => {
  const base = { id: CASE_ID, patient_id: PATIENT_ID, operation: 'Nerve block', status: 'running', hospital: 'Ward 3' };

  test('a short row reads as a short case with its kind', () => {
    const c = caseFromRow({ ...base, kind: 'short', short_kind: 'nerve_block' })!;
    expect(c.kind).toBe('short');
    expect(c.shortKind).toBe('nerve_block');
  });

  test('an operation, a row from before round 2 and a kind this build does not know read exactly as before', () => {
    for (const row of [{ ...base, kind: 'operation' }, base, { ...base, kind: 'something_new', short_kind: 'nerve_block' }]) {
      const c = caseFromRow(row)!;
      expect('kind' in c).toBe(false);
      expect('shortKind' in c).toBe(false);
      expect(shortCaseListLine(c)).toBeNull();
    }
  });

  test('a short kind not on the list reads as Other', () => {
    const c = caseFromRow({ ...base, kind: 'short', short_kind: 'brand_new' })!;
    expect(c.shortKind).toBeNull();
    expect(shortCaseListLine(c)).toBe('Short case · Other');
  });
});

describe('the open short case, for each kind', () => {
  const started = event('anesthesia_start', '14:05');
  const ended = event('anesthesia_end', '14:30');
  const note = event('note', '14:10', { detail: 'Made-up note.' });

  test.each([...SHORT_CASE_KINDS])('%s: kind, place and the short Missing list', (kind) => {
    const c = { kind: 'short' as const, shortKind: kind, hospital: ' Ward 3 ' };
    const fresh = shortCaseModel(c, record({ events: [started] }), []);
    expect(fresh.facts).toEqual({ kind: SHORT_CASE_KIND_LABELS[kind], where: 'Ward 3', started: expect.any(String), ended: null });
    expect(fresh.finished).toBe(false);
    const needsDose = SHORT_KINDS_THAT_NEED_A_DOSE.includes(kind);
    expect(fresh.missing.map((m) => m.text)).toEqual([
      SHORT_CASE_MISSING.anesthesia_end,
      ...(needsDose ? [SHORT_CASE_MISSING.no_dose] : []),
      SHORT_CASE_MISSING.no_note,
    ]);
    expect(shortCaseListLine(c)).toBe(`Short case · ${SHORT_CASE_KIND_LABELS[kind]}`);

    // Everything the list asks for is there: nothing is missing, whatever else a full case would be asked.
    const whole = shortCaseModel(c, record({ events: [started, note, ended], doses: [dose('Testdrug', 1, 'mg', '14:06')] }), []);
    expect(whole.missing).toEqual([]);
    expect(whole.finished).toBe(true);
    expect(whole.facts.ended).not.toBeNull();
  });

  test('a block given as a drip is not listed as having no dose; a struck drip does not count', () => {
    const c = { kind: 'short' as const, shortKind: 'nerve_block' as const, hospital: null };
    const rec = record({ events: [started, note, ended] });
    expect(shortCaseModel(c, rec, []).missing.map((m) => m.key)).toEqual(['no_dose']);
    expect(shortCaseModel(c, rec, [infusionStep('start', 'Testdrip', '14:06', { rate: 1, rateUnit: 'ml/h' })]).missing).toEqual([]);
    expect(
      shortCaseModel(c, rec, [infusionStep('start', 'Testdrip', '14:06', { rate: 1, rateUnit: 'ml/h', status: 'entered_in_error' })]).missing.map((m) => m.key),
    ).toEqual(['no_dose']);
  });

  test('no place typed reads as none, and a struck start is no start', () => {
    const c = { kind: 'short' as const, shortKind: 'line' as const, hospital: null };
    const model = shortCaseModel(c, record({ events: [{ ...started, status: 'entered_in_error' as const }] }), []);
    expect(model.facts.where).toBeNull();
    expect(model.facts.started).toBeNull();
    expect(model.missing.map((m) => m.key)).toEqual(['anesthesia_start', 'anesthesia_end', 'no_note']);
  });

  test("a short case's round offers every field, whatever the case stores", () => {
    expect(shortRoundFields().map((f) => f.key)).toEqual(['pulse', 'systolic', 'diastolic', 'spo2', 'etco2', 'respiration', 'temperature']);
  });
});

describe('the words', () => {
  const marked = SHORT_CASE_SENTENCES.map((m) => m.message);

  test('every sentence the phone keeps in a constant is on the list of texts', () => {
    const constants = Object.entries(words).filter(([name, value]) => /^SHORT_[A-Z_]+$/.test(name) && typeof value === 'string') as [string, string][];
    expect(constants.length).toBeGreaterThan(10);
    for (const [, text] of constants) expect(marked).toContain(text);
  });

  test('the shared draft lists are on the list of texts, word for word', () => {
    for (const text of Object.values(SHORT_CASE_MISSING)) expect(marked).toContain(text);
    expect(SHORT_CASE_KIND_WORDS.map((m) => m.message)).toEqual(SHORT_CASE_KINDS.map((k) => SHORT_CASE_KIND_LABELS[k]));
    expect(SHORT_CASE_KIND_WORDS.every((m) => m.context === 'anesthesia')).toBe(true);
  });

  test('another language changes what is drawn, never what is stored', () => {
    // A kind's label is a word of the record: its row carries the record's context.
    setLanguage('de', { 'Short case': 'ZZ kurz', [messageKey('Nerve block', 'anesthesia')]: 'ZZ block' });
    expect(shortCaseListLine({ kind: 'short', shortKind: 'nerve_block' })).toBe('ZZ kurz · ZZ block');
    expect(written(statements('nerve_block')[0]).operation).toBe('Nerve block');
    expect(shortCaseModel({ kind: 'short', shortKind: 'nerve_block', hospital: null }, record(), []).facts.kind).toBe('Nerve block');
  });
});
