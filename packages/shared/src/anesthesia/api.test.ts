// What a client may upload to the anesthesia routes (api.ts): the readers of request bodies.
import { describe, expect, test } from 'bun:test';
import {
  ANESTHESIA_TABLE_ORDER,
  ANESTHESIA_TABLES,
  CASE_STAFF_ROLES,
  ENTRY_ROUTE_SEGMENTS,
  ROUND_NUMBER_KEYS,
  ROUND_READING_CODES,
  camelKeys,
  entrySegmentFor,
  isEntrySegment,
  patchChangesCharting,
  validateCaseInput,
  validateCasePatch,
  validateDrugInput,
  validateEntryInput,
  validateEntryPatch,
  validateLimitTableChoice,
  validateTemplateInput,
} from './api';
import { LIMIT_CHOICE_NEEDS_A_TABLE, OWN_TABLE_NEEDS_A_ROW } from './limitChoiceSave';
import { LOAD_CALC_TABLE, STATPEARLS_TABLE, activeTable } from './localAnestheticLimits';
import { emptyMonitors } from './catalog';
import { VITAL_SIGNS } from '../visits';
import { monitors } from './testing/fixtures';

// Ids are built here, not written out, so no long literal sits in the file.
const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const CASE = uuid(1);
const PATIENT = uuid(2);
const T = (clock: string) => `2026-03-03T${clock}:00.000Z`;

const base = (n: number, over: Record<string, unknown> = {}) => ({
  id: uuid(n),
  caseId: CASE,
  happenedAt: T('14:05'),
  enteredAt: T('14:06'),
  authorName: 'Dr Test',
  deviceId: 'device-1',
  ...over,
});

const errorsOf = (r: { ok: boolean; errors?: string[] }) => (r.ok ? [] : (r.errors ?? []));

describe('names', () => {
  test('every table of the feature has a place in the order, once', () => {
    expect([...ANESTHESIA_TABLE_ORDER].sort()).toEqual(Object.values(ANESTHESIA_TABLES).sort());
    expect(ANESTHESIA_TABLE_ORDER.indexOf('surgical_cases')).toBeLessThan(ANESTHESIA_TABLE_ORDER.indexOf('case_staff'));
    expect(ANESTHESIA_TABLE_ORDER.indexOf('surgical_cases')).toBeLessThan(ANESTHESIA_TABLE_ORDER.indexOf('case_doses'));
  });

  test('entry routes map to entry tables and back', () => {
    expect(isEntrySegment('doses')).toBe(true);
    expect(isEntrySegment('cases')).toBe(false);
    expect(isEntrySegment('toString')).toBe(false);
    for (const [segment, table] of Object.entries(ENTRY_ROUTE_SEGMENTS)) {
      expect(entrySegmentFor(table)).toBe(segment as keyof typeof ENTRY_ROUTE_SEGMENTS);
    }
    expect(entrySegmentFor('case_controlled_drugs')).toBe('controlled-drugs');
  });

  test('round readings use the codes of the visit vitals', () => {
    expect(Object.keys(ROUND_READING_CODES).sort()).toEqual([...ROUND_NUMBER_KEYS].sort());
    expect(ROUND_READING_CODES.pulse.code).toBe(VITAL_SIGNS.heart_rate.code);
    expect(ROUND_READING_CODES.respiration.code).toBe(VITAL_SIGNS.respiratory_rate.code);
    expect(ROUND_READING_CODES.spo2.code).toBe(VITAL_SIGNS.oxygen_saturation.code);
    expect(ROUND_READING_CODES.temperature.code).toBe(VITAL_SIGNS.temperature.code);
    const parts = VITAL_SIGNS.blood_pressure.components ?? [];
    expect(ROUND_READING_CODES.systolic.code).toBe(parts.find((p) => p.key === 'systolic')?.code ?? '');
    expect(ROUND_READING_CODES.diastolic.code).toBe(parts.find((p) => p.key === 'diastolic')?.code ?? '');
    // End-tidal CO2 as a partial pressure. Checked on loinc.org, 19 Dec 2026.
    expect(ROUND_READING_CODES.etco2).toMatchObject({ code: '19891-1', unit: 'mm[Hg]' });
  });
});

describe('reading a body', () => {
  test('a phone row (column names, 0/1, JSON text) reads the same as a web form', () => {
    expect(camelKeys({ happened_at: 'x', with_epinephrine: 1, mg_per_ml: 5 })).toEqual({
      happenedAt: 'x',
      withEpinephrine: 1,
      mgPerMl: 5,
    });
    expect(camelKeys(null)).toBeNull();
    expect(camelKeys([1])).toBeNull();
    const fromPhone = validateEntryInput('case_doses', {
      id: uuid(10),
      case_id: CASE,
      happened_at: '2026-03-03 14:05:00.000Z',
      entered_at: T('14:06'),
      author_name: 'Dr Test',
      device_id: 'device-1',
      drug: 'Lidocaine',
      drug_key: 'lidocaine',
      dose: '200',
      unit: 'mg',
      with_epinephrine: 1,
      read_back: 0,
      volume_ml: 20,
      mg_per_ml: 10,
    });
    const fromWeb = validateEntryInput(
      'case_doses',
      base(10, {
        drug: 'Lidocaine',
        drugKey: 'lidocaine',
        dose: 200,
        unit: 'mg',
        withEpinephrine: true,
        readBack: false,
        volumeMl: 20,
        mgPerMl: 10,
      }),
    );
    expect(fromPhone.ok).toBe(true);
    expect(fromPhone).toEqual(fromWeb);
  });

  test('a body that is not an object is refused', () => {
    expect(validateCaseInput('x').ok).toBe(false);
    expect(validateEntryInput('case_events', null).ok).toBe(false);
    expect(validateEntryPatch('case_events', []).ok).toBe(false);
  });
});

describe('a case', () => {
  const input = {
    id: CASE,
    patientId: PATIENT,
    operation: ' Tibial nail ',
    staffingMode: 'surgeon_led',
    technique: 'Spinal',
    templateKey: 'spinal',
    monitors: JSON.stringify(monitors('pulse_oximeter', 'bp_cuff')),
    skippedSteps: '[]',
    noSeparateWatcher: 1,
    createdAt: T('13:55'),
    createdByName: 'Dr Test',
    deviceId: 'device-1',
  };

  test('reads what the phone sends when it starts a case', () => {
    const r = validateCaseInput(input);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({
      id: CASE,
      patientId: PATIENT,
      operation: 'Tibial nail',
      staffingMode: 'surgeon_led',
      status: 'running',
      noSeparateWatcher: true,
      skippedSteps: [],
      encounterId: null,
      missionId: null,
    });
    expect(r.value.monitors.bp_cuff).toEqual({ inUse: true, reason: '' });
    expect(r.value.monitors.capnography).toEqual({ inUse: false, reason: 'Not available here' });
  });

  test('every monitor needs an answer, and the basics are required', () => {
    const r = validateCaseInput({ ...input, monitors: {}, operation: ' ', staffingMode: 'both', id: 'abc' });
    const errors = errorsOf(r);
    expect(errors).toContain('id must be a uuid.');
    expect(errors).toContain('operation is needed.');
    expect(errors.some((e) => e.startsWith('staffingMode must be one of'))).toBe(true);
    expect(errors.filter((e) => e.startsWith('monitors.')).length).toBe(Object.keys(emptyMonitors()).length);
  });

  test('a case can be made as planned, but not as signed', () => {
    expect(validateCaseInput({ ...input, status: 'planned' }).ok).toBe(true);
    expect(validateCaseInput({ ...input, status: 'signed' }).ok).toBe(false);
  });

  test('a change may carry skipped steps, a status, a signature and who is charting', () => {
    const r = validateCasePatch({
      skipped_steps: '["tourniquet_up"]',
      status: 'signed',
      signed_at: T('15:00'),
      signed_by_name: 'Dr Test',
      updated_at: T('15:00'),
      signed_by_id: uuid(9),
    });
    expect(r).toEqual({
      ok: true,
      value: { skippedSteps: ['tourniquet_up'], status: 'signed', signedAt: T('15:00'), signedByName: 'Dr Test' },
    });
    const charting = validateCasePatch({
      chartingUserId: uuid(9),
      chartingUserName: 'Dr Omar',
      chartingDeviceId: 'phone-b',
      chartingSince: T('14:30'),
      deviceId: 'phone-a',
    });
    expect(charting.ok && patchChangesCharting(charting.value)).toBe(true);
    expect(r.ok && patchChangesCharting(r.value)).toBe(false);
  });

  test('nothing else about a case changes', () => {
    const r = validateCasePatch({ operation: 'Other', patientId: PATIENT, monitors: {} });
    expect(errorsOf(r)).toEqual(["These fields of a case can't be changed: monitors, operation, patientId."]);
    expect(errorsOf(validateCasePatch({ status: 'signed' }))).toEqual(['signedAt is needed to sign a case.']);
    expect(errorsOf(validateCasePatch({ chartingUserName: 'Dr Omar' }))).toEqual([
      'chartingSince is needed when the charting user or device changes.',
    ]);
  });
});

describe('entries', () => {
  test('an event keeps its kind and detail; the charting kinds belong to the server', () => {
    const r = validateEntryInput('case_events', base(20, { kind: 'incision', detail: ' Left leg ' }));
    expect(r.ok && r.value).toMatchObject({ kind: 'incision', detail: 'Left leg', status: 'final', addendum: false, replaces: null });
    expect(validateEntryInput('case_events', base(21, { kind: 'a_kind_from_a_newer_app' })).ok).toBe(true);
    expect(validateEntryInput('case_events', base(22, { kind: 'Not A Kind' })).ok).toBe(false);
    for (const kind of ['charting_handover', 'charting_taken_over']) {
      expect(errorsOf(validateEntryInput('case_events', base(23, { kind })))).toEqual([
        'The server writes charting events itself; change the case instead.',
      ]);
    }
  });

  test('a dose is stored as typed: any drug text, any unit, any positive number', () => {
    const r = validateEntryInput('case_doses', base(30, { drug: 'Something new', dose: 7.5, unit: 'drops' }));
    expect(r.ok && r.value).toMatchObject({
      drug: 'Something new',
      dose: 7.5,
      unit: 'drops',
      drugKey: null,
      withEpinephrine: false,
      volumeMl: null,
    });
    expect(errorsOf(validateEntryInput('case_doses', base(31, { drug: 'X', dose: 0, unit: 'mg' })))).toEqual([
      'dose must be a number above 0.',
    ]);
    expect(validateEntryInput('case_doses', base(32, { dose: 5, unit: 'mg' })).ok).toBe(false);
  });

  test('a fluid needs a kind and a volume', () => {
    expect(validateEntryInput('case_fluids', base(40, { kind: 'urine', volumeMl: 150 })).ok).toBe(true);
    expect(validateEntryInput('case_fluids', base(41, { kind: 'coffee', volumeMl: 150 })).ok).toBe(false);
    expect(validateEntryInput('case_fluids', base(42, { kind: 'urine' })).ok).toBe(false);
  });

  test('a round keeps only what was typed; an empty round is refused', () => {
    const r = validateEntryInput('case_readings', base(50, { pulse: 76, systolic: '118', diastolic: 72, responds_to_voice: 'yes' }));
    expect(r.ok && r.value).toMatchObject({
      pulse: 76,
      systolic: 118,
      diastolic: 72,
      spo2: null,
      etco2: null,
      respiration: null,
      temperature: null,
      respondsToVoice: 'yes',
    });
    expect(errorsOf(validateEntryInput('case_readings', base(51)))).toEqual(['A round needs at least one reading.']);
    expect(validateEntryInput('case_readings', base(52, { respondsToVoice: 'no' })).ok).toBe(true);
    expect(validateEntryInput('case_readings', base(53, { pulse: 'fast' })).ok).toBe(false);
  });

  test('a checklist pause keeps its answers', () => {
    const r = validateEntryInput('case_checklist', base(60, { pause: 'checklist_2', answers: '{"site_marked":"done","blood_loss":"no"}' }));
    expect(r.ok && r.value).toMatchObject({ pause: 'checklist_2', answers: { site_marked: 'done', blood_loss: 'no' } });
    expect(validateEntryInput('case_checklist', base(61, { pause: 'checklist_9' })).ok).toBe(false);
  });

  test('the controlled-drug log needs an amount drawn up or wasted', () => {
    const ok = validateEntryInput('case_controlled_drugs', base(70, { drug: 'Morphine', unit: 'mg', drawnUp: 10, wasted: 4, witnessName: 'Nurse Salma' }));
    expect(ok.ok && ok.value).toMatchObject({ drawnUp: 10, wasted: 4, witnessUserId: null, witnessName: 'Nurse Salma' });
    expect(errorsOf(validateEntryInput('case_controlled_drugs', base(71, { drug: 'Morphine', unit: 'mg' })))).toEqual([
      'Give the amount drawn up or the amount wasted.',
    ]);
  });

  test('staff: an account or a typed name, in one of the roles', () => {
    const r = validateEntryInput('case_staff', {
      id: uuid(80),
      case_id: CASE,
      user_id: null,
      name: 'Nurse Salma',
      role: 'watcher',
      from_at: T('13:55'),
      created_at: T('13:55'),
    });
    expect(r.ok && r.value).toMatchObject({ userId: null, name: 'Nurse Salma', role: 'watcher', providerType: null, untilAt: null });
    expect(CASE_STAFF_ROLES).toContain('supervisor');
    expect(validateEntryInput('case_staff', { id: uuid(81), caseId: CASE, name: 'X', role: 'visitor', fromAt: T('13:55') }).ok).toBe(false);
  });

  test('an assessment belongs to a patient, with or without a case', () => {
    const r = validateEntryInput('anesthesia_assessments', {
      id: uuid(90),
      patientId: PATIENT,
      happenedAt: T('09:00'),
      enteredAt: T('09:10'),
      deviceId: 'web',
      asaClass: 2,
      airway: { mallampati: '2' },
      history: '{"asthma":"no"}',
      ready: true,
    });
    expect(r.ok && r.value).toMatchObject({
      patientId: PATIENT,
      caseId: null,
      asaClass: 2,
      asaEmergency: false,
      airway: { mallampati: '2' },
      history: { asthma: 'no' },
      ready: true,
      consentNoted: false,
    });
    expect(r.ok && 'addendum' in r.value).toBe(false);
    expect(validateEntryInput('anesthesia_assessments', { id: uuid(91), patientId: PATIENT, happenedAt: T('09:00'), enteredAt: T('09:10'), deviceId: 'web', asaClass: 7 }).ok).toBe(false);
  });

  test('a correction points at the entry it replaces; an addendum is flagged', () => {
    const r = validateEntryInput('case_doses', base(100, { drug: 'Ketamine', dose: 13, unit: 'mg', replaces: uuid(30), addendum: 1 }));
    expect(r.ok && r.value).toMatchObject({ replaces: uuid(30), addendum: true });
    expect(validateEntryInput('case_doses', base(101, { drug: 'Ketamine', dose: 13, unit: 'mg', replaces: 'that one' })).ok).toBe(false);
  });

  test('an entry struck before it was ever uploaded arrives struck', () => {
    const r = validateEntryInput('case_events', base(110, { kind: 'note', status: 'entered_in_error', struck_at: T('14:10'), struck_by_name: 'Dr Test' }));
    expect(r.ok && r.value).toMatchObject({ status: 'entered_in_error', struckAt: T('14:10'), struckByName: 'Dr Test' });
    expect(validateEntryInput('case_events', base(111, { kind: 'note', status: 'entered_in_error' })).ok).toBe(false);
  });
});

describe('changing a stored entry', () => {
  test('a strike passes', () => {
    expect(validateEntryPatch('case_doses', { status: 'entered_in_error', struck_at: T('14:10'), struck_by_name: 'Dr Test' })).toEqual({
      ok: true,
      value: { status: 'entered_in_error', struckAt: T('14:10'), struckByName: 'Dr Test' },
    });
  });

  test('an edit is refused with the field names', () => {
    expect(errorsOf(validateEntryPatch('case_doses', { dose: 20, unit: 'mg' }))).toEqual([
      "An entry can't be changed, only struck. Refused: dose, unit.",
    ]);
    expect(validateEntryPatch('case_doses', { status: 'final' }).ok).toBe(false);
    expect(validateEntryPatch('case_doses', { status: 'entered_in_error' }).ok).toBe(false);
    expect(validateEntryPatch('case_doses', {}).ok).toBe(false);
  });

  test('a staff row also takes its end time; no other entry does', () => {
    expect(validateEntryPatch('case_staff', { until_at: T('15:00') })).toEqual({ ok: true, value: { untilAt: T('15:00') } });
    expect(validateEntryPatch('case_events', { untilAt: T('15:00') }).ok).toBe(false);
  });
});

describe('the organization lists', () => {
  test('a template holds steps, drug buttons and reminders, and no dose', () => {
    const r = validateTemplateInput({ key: 'spinal', name: 'Spinal', steps: ['anesthesia_start', 'spinal'], drugButtons: ['bupivacaine_heavy'], reminders: ['round_overdue'] });
    expect(r.ok && r.value).toEqual({
      id: null,
      key: 'spinal',
      name: 'Spinal',
      technique: null,
      steps: ['anesthesia_start', 'spinal'],
      drugButtons: ['bupivacaine_heavy'],
      reminders: ['round_overdue'],
      active: true,
      position: 0,
    });
    expect(validateTemplateInput({ key: 'Bad Key', name: 'x' }).ok).toBe(false);
  });

  test('a drug holds a name, strengths, a usual unit and route, and marks; never a dose', () => {
    const r = validateDrugInput({ key: 'morphine', name: 'Morphine', strengths: ['10 mg/ml'], unit: 'mg', route: 'IV', controlled: true });
    expect(r.ok && r.value).toMatchObject({ key: 'morphine', strengths: ['10 mg/ml'], controlled: true, antibiotic: false, active: true });
    expect(r.ok && Object.keys(r.value).some((k) => /dose|limit|max/i.test(k))).toBe(false);
    expect(validateDrugInput({ key: 'morphine', name: 'Morphine' }).ok).toBe(false);
  });

  test('a limit table choice says its table: a body without tableId is refused, "no table" is said with null', () => {
    const blank = { name: 'Madeupcaine', mgPerKg: '', maxMg: '200', epiMgPerKg: '', epiMaxMg: '' };
    for (const body of [{}, { ownRows: [] }, { ownRows: [blank] }, { id: '123e4567-e89b-42d3-a456-426614174000' }, { table: 'statpearls' }]) {
      expect(validateLimitTableChoice(body)).toEqual({ ok: false, errors: [LIMIT_CHOICE_NEEDS_A_TABLE] });
    }
    // Said on purpose, in either spelling of the field: saved as before.
    expect(validateLimitTableChoice({ tableId: null })).toEqual({ ok: true, value: { id: null, tableId: null, ownRows: [] } });
    expect(validateLimitTableChoice({ table_id: null }).ok).toBe(true);
    expect(validateLimitTableChoice({ tableId: '' }).ok).toBe(true);
    expect(validateLimitTableChoice({ tableId: 'statpearls' }).ok).toBe(true);
  });

  test('the limit table choice is which table, or the organization’s own rows as typed', () => {
    expect(validateLimitTableChoice({ tableId: 'load_calc' })).toEqual({ ok: true, value: { id: null, tableId: 'load_calc', ownRows: [] } });
    expect(validateLimitTableChoice({ tableId: null })).toEqual({ ok: true, value: { id: null, tableId: null, ownRows: [] } });
    expect(validateLimitTableChoice({ tableId: 'my_favourite' }).ok).toBe(false);
    const own = validateLimitTableChoice({
      tableId: 'own',
      ownRows: [{ name: 'Lidocaine', mgPerKg: '4', maxMg: '', epiMgPerKg: '', epiMaxMg: '', suggestedDose: '100' }],
    });
    expect(own.ok && own.value.ownRows).toEqual([{ name: 'Lidocaine', mgPerKg: '4', maxMg: '', epiMgPerKg: '', epiMaxMg: '' }]);
  });

  test('our own table without one complete row is refused, in the sentence the screens use', () => {
    const blank = { name: '', mgPerKg: '', maxMg: '', epiMgPerKg: '', epiMaxMg: '' };
    const refused = [
      { tableId: 'own' },
      { tableId: 'own', ownRows: [] },
      { tableId: 'own', ownRows: [blank] },
      // A name with no number, and a number with no name: neither is a row the check can use.
      { tableId: 'own', ownRows: [{ ...blank, name: 'Madeupcaine' }] },
      { tableId: 'own', ownRows: [{ ...blank, mgPerKg: '4' }] },
    ];
    for (const body of refused) {
      expect(validateLimitTableChoice(body)).toEqual({ ok: false, errors: [OWN_TABLE_NEEDS_A_ROW] });
    }
    expect(OWN_TABLE_NEEDS_A_ROW).toBe('Your own table needs at least one complete row.');
    // One complete row is enough; a blank row beside it is kept as typed.
    const kept = validateLimitTableChoice({ tableId: 'own', ownRows: [blank, { ...blank, name: 'Madeupcaine', maxMg: '200' }] });
    expect(kept.ok && kept.value.ownRows).toHaveLength(2);
    // Rows sent with another choice are not looked at: they are not stored either.
    expect(validateLimitTableChoice({ tableId: 'statpearls', ownRows: [blank] }).ok).toBe(true);
    expect(validateLimitTableChoice({ tableId: null, ownRows: [] }).ok).toBe(true);
  });

  test('a stored choice gives the client the same table the phone prototype built', () => {
    expect(activeTable({ tableId: 'load_calc', ownRows: [] })).toBe(LOAD_CALC_TABLE);
    expect(activeTable({ tableId: 'statpearls', ownRows: [] })).toBe(STATPEARLS_TABLE);
    const own = validateLimitTableChoice({ tableId: 'own', ownRows: [{ name: 'Lidocaine', mgPerKg: '4' }] });
    expect(own.ok && activeTable(own.value)?.rows.map((r) => r.key)).toEqual(['lidocaine']);
    expect(activeTable({ tableId: null, ownRows: [] })).toBeNull();
  });
});
