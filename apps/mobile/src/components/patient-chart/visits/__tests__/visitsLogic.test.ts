// Pure rules of the phone's visits: synced rows → typed rows, visits with their readings, display
// text, the day's visit (Q73) and the local writes for adding, editing and removing vitals.
// Dates are built with local-time constructors so the tests pass in any time zone.
import {
  switchEntryUnit,
  validateCreateEncounter,
  validateCreateObservations,
  type EncounterRow,
  type ObservationRow,
} from '@firstline/shared/visits';
import {
  buildVisits,
  cleanDecimalTyping,
  draftBmi,
  draftFromVital,
  draftWarnings,
  emptyVitalsDraft,
  encounterFromSyncRow,
  encountersFromSyncRows,
  findDayVisit,
  formatObservationValue,
  isMeasureVital,
  isWaitingToSync,
  localDateOf,
  noteIdsByEncounter,
  observationFromSyncRow,
  observationMeasure,
  observationsFromSyncRows,
  parseComponents,
  parseDecimal,
  planAddVitals,
  planEditVital,
  planRemoveVital,
  planRemoveVisit,
  withoutRemovedVisits,
  readVitalField,
  summarizeVisits,
  toNumber,
  utcOffsetMinutesAt,
  vitalsLine,
  type VitalsDraft,
} from '../visitsLogic';

const PATIENT = '11111111-1111-4111-8111-111111111111';
const V1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const V2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function enc(over: Partial<EncounterRow> = {}): EncounterRow {
  return {
    id: V1,
    patientId: PATIENT,
    class: 'AMB',
    status: 'in_progress',
    startAt: new Date(2026, 11, 13, 9, 0).toISOString(),
    endAt: null,
    reasonText: null,
    missionId: null,
    videoCallSessionId: null,
    source: 'clinician',
    recordedById: 'u1',
    recordedByName: 'Dr. Test',
    note: null,
    createdAt: '2026-12-13T09:00:00.000Z',
    updatedAt: '2026-12-13T09:00:00.000Z',
    ...over,
  };
}

function obs(over: Partial<ObservationRow> = {}): ObservationRow {
  return {
    id: 'o1',
    patientId: PATIENT,
    encounterId: V1,
    category: 'vital_signs',
    codeSystem: 'http://loinc.org',
    code: '8310-5',
    codeDisplay: 'Body temperature',
    text: 'Temperature',
    valueNum: 36.8,
    unit: 'Cel',
    valueText: null,
    components: null,
    referenceRangeText: null,
    effectiveAt: '2026-12-13T09:05:00.000Z',
    status: 'final',
    note: null,
    source: 'clinician',
    recordedById: 'u1',
    recordedByName: 'Dr. Test',
    createdAt: '2026-12-13T09:05:00.000Z',
    updatedAt: '2026-12-13T09:05:00.000Z',
    ...over,
  };
}

function ids() {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('synced rows', () => {
  it('reads value_num as a number whether PowerSync gives a REAL or numeric text', () => {
    expect(toNumber(36.8)).toBe(36.8);
    expect(toNumber('36.80')).toBe(36.8);
    expect(toNumber('')).toBeNull();
    expect(toNumber('abc')).toBeNull();
    expect(toNumber(null)).toBeNull();
    expect(observationFromSyncRow({ id: 'x', category: 'vital_signs', value_num: '98' })!.valueNum).toBe(98);
  });

  it('parses blood pressure components from JSON text, values as numbers', () => {
    expect(parseComponents('[{"code":"8480-6","value":"128","unit":"mm[Hg]"},{"code":"8462-4","value":82,"unit":"mm[Hg]"}]')).toEqual([
      { code: '8480-6', value: 128, unit: 'mm[Hg]' },
      { code: '8462-4', value: 82, unit: 'mm[Hg]' },
    ]);
    expect(parseComponents('not json')).toBeNull();
    expect(parseComponents('null')).toBeNull();
    expect(parseComponents('[]')).toBeNull();
  });

  it('fixes Postgres timestamps (space separator) so Hermes can parse them', () => {
    const e = encounterFromSyncRow({
      id: V1,
      patient_id: PATIENT,
      class: 'VR',
      status: 'finished',
      start_at: '2026-12-10 14:00:00+00',
      created_at: '2026-12-10 14:00:00.123+00',
    })!;
    expect(e.startAt).toBe('2026-12-10T14:00:00Z');
    expect(e.class).toBe('VR');
    expect(Number.isNaN(Date.parse(e.startAt))).toBe(false);
  });

  it('drops rows without an id or category and removed rows', () => {
    expect(encountersFromSyncRows([{ id: V1, status: 'entered_in_error' }, { patient_id: PATIENT }, { id: V2 }]).map((e) => e.id)).toEqual([V2]);
    expect(
      observationsFromSyncRows([
        { id: 'a', category: 'vital_signs' },
        { id: 'b', category: 'something_new' },
        { id: 'c', category: 'laboratory', status: 'entered_in_error' },
      ]).map((o) => o.id),
    ).toEqual(['a']);
  });

  it('groups note ids by visit', () => {
    expect(noteIdsByEncounter([{ id: 'n1', encounter_id: V1 }, { id: 'n2', encounter_id: V1 }, { id: 'n3', encounter_id: null }])).toEqual({
      [V1]: ['n1', 'n2'],
    });
  });
});

describe('display', () => {
  it('formats values with their units', () => {
    expect(formatObservationValue(obs())).toBe('36.8°C');
    expect(formatObservationValue(obs({ valueNum: 98, unit: '%' }))).toBe('98%');
    expect(formatObservationValue(obs({ valueNum: 81.5, unit: 'kg' }))).toBe('81.5 kg');
    expect(formatObservationValue(obs({ valueNum: 180, unit: '[lb_av]' }))).toBe('180 lb');
    expect(formatObservationValue(obs({ valueNum: 1.1, unit: '{INR}' }))).toBe('1.1');
    expect(formatObservationValue(obs({ valueNum: 7.2, unit: '10*3/uL' }))).toBe('7.2 ×10³/µL');
    expect(formatObservationValue(obs({ valueNum: 13.9, unit: 'g/dL' }))).toBe('13.9 g/dL');
    expect(formatObservationValue(obs({ valueNum: null, unit: null, valueText: 'Negative' }))).toBe('Negative');
    expect(
      formatObservationValue(
        obs({
          code: '85354-9',
          valueNum: null,
          unit: null,
          components: [
            { code: '8480-6', value: 128, unit: 'mm[Hg]' },
            { code: '8462-4', value: 82, unit: 'mm[Hg]' },
          ],
        }),
      ),
    ).toBe('128/82 mmHg');
  });

  it('puts BP and pulse first in the short vitals line, newest reading of each', () => {
    const vitals = [
      obs({ id: 't1', effectiveAt: '2026-12-13T09:05:00Z' }),
      obs({ id: 't2', valueNum: 37.4, effectiveAt: '2026-12-13T11:00:00Z' }),
      obs({ id: 'p', code: '8867-4', text: 'Pulse', valueNum: 84, unit: '/min' }),
      obs({
        id: 'bp',
        code: '85354-9',
        text: 'Blood pressure',
        valueNum: null,
        unit: null,
        components: [
          { code: '8480-6', value: 128, unit: 'mm[Hg]' },
          { code: '8462-4', value: 82, unit: 'mm[Hg]' },
        ],
      }),
    ];
    expect(vitalsLine(vitals)).toBe('BP 128/82 mmHg · Pulse 84 /min · Temp 37.4°C');
  });

  it('marks rows the phone wrote that have not synced back', () => {
    expect(isWaitingToSync(obs({ recordedById: null }))).toBe(true);
    expect(isWaitingToSync(obs())).toBe(false);
    expect(isWaitingToSync(obs({ recordedById: null, source: 'import' }))).toBe(false);
  });

  it("shows heights, weights and temperatures in the viewer's units (Q74)", () => {
    const height = obs({ code: '8302-2', text: 'Height', valueNum: 176, unit: 'cm' });
    const weight = obs({ code: '29463-7', text: 'Weight', valueNum: 81.5, unit: 'kg' });
    const tempF = obs({ valueNum: 98.6, unit: '[degF]' });
    expect(formatObservationValue(height, 'us')).toBe('5 ft 9.3 in');
    expect(formatObservationValue(weight, 'us')).toBe('179.7 lb');
    expect(formatObservationValue(tempF, 'metric')).toBe('37 °C');
    // In the viewer's own units: as entered
    expect(formatObservationValue(weight, 'metric')).toBe('81.5 kg');
    expect(observationMeasure(weight, 'us')).toMatchObject({ converted: true, original: '81.5 kg' });
    expect(observationMeasure(weight, 'metric')).toMatchObject({ converted: false });
    // Without a system, as entered; other vitals and labs are never converted
    expect(formatObservationValue(height)).toBe('176 cm');
    expect(formatObservationValue(obs({ code: '8867-4', valueNum: 84, unit: '/min' }), 'us')).toBe('84 /min');
    expect(observationMeasure(obs({ category: 'laboratory', code: '4548-4', valueNum: 6, unit: 'kg' }), 'us')).toBeNull();
    expect(vitalsLine([weight, height], 4, 'us')).toBe('Wt 179.7 lb · Ht 5 ft 9.3 in');
    expect(isMeasureVital('weight')).toBe(true);
    expect(isMeasureVital('heart_rate')).toBe(false);
  });
});

describe('buildVisits', () => {
  it('lists visits newest first with vitals, labs, notes and BMI; results without a visit apart', () => {
    const encounters = [
      enc({ id: V1, startAt: '2026-12-01T09:00:00Z' }),
      enc({ id: V2, startAt: '2026-12-10T09:00:00Z', class: 'VR' }),
    ];
    const observations = [
      obs({ id: 'h', code: '8302-2', text: 'Height', valueNum: 176, unit: 'cm' }),
      obs({ id: 'w', code: '29463-7', text: 'Weight', valueNum: 81.5, unit: 'kg' }),
      obs({ id: 'lab', category: 'laboratory', code: '4548-4', text: 'HbA1c', valueNum: 6.1, unit: '%' }),
      obs({ id: 'loose', category: 'laboratory', encounterId: null, text: 'CRP', valueNum: 3, unit: 'mg/L' }),
      obs({ id: 'orphan', encounterId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' }),
    ];
    const data = buildVisits(encounters, observations, { [V1]: ['n1'] });
    expect(data.visits.map((v) => v.encounter.id)).toEqual([V2, V1]);
    const v1 = data.visits[1];
    expect(v1.vitals.map((o) => o.id)).toEqual(['h', 'w']);
    expect(v1.labs.map((o) => o.id)).toEqual(['lab']);
    expect(v1.noteIds).toEqual(['n1']);
    expect(v1.bmi).toBe(26.3);
    expect(data.visits[0].bmi).toBeNull();
    expect(data.unlinked.map((o) => o.id).sort()).toEqual(['loose', 'orphan']);

    const s = summarizeVisits(data);
    expect(s).toMatchObject({ count: 2, lastVisitAt: '2026-12-10T09:00:00Z', latestVitalsAt: '2026-12-01T09:00:00Z' });
    expect(s.latestVitalsLine).toBe('Wt 81.5 kg · Ht 176 cm');
  });
});

describe('the day\'s visit (Q73)', () => {
  const now = new Date(2026, 11, 13, 10, 0);

  it('takes the open visit of the phone\'s local day, latest started before now', () => {
    const early = enc({ id: V1, startAt: new Date(2026, 11, 13, 8, 0).toISOString() });
    const later = enc({ id: V2, startAt: new Date(2026, 11, 13, 9, 30).toISOString() });
    expect(findDayVisit([early, later], now)?.id).toBe(V2);
  });

  it('else the earliest one later that day', () => {
    const afternoon = enc({ id: V1, startAt: new Date(2026, 11, 13, 15, 0).toISOString() });
    const evening = enc({ id: V2, startAt: new Date(2026, 11, 13, 19, 0).toISOString() });
    expect(findDayVisit([evening, afternoon], now)?.id).toBe(V1);
  });

  it('ignores finished, cancelled and other days\' visits', () => {
    expect(
      findDayVisit(
        [
          enc({ id: V1, status: 'finished' }),
          enc({ id: V2, status: 'cancelled' }),
          enc({ id: 'y', startAt: new Date(2026, 11, 12, 23, 59).toISOString() }),
          enc({ id: 't', startAt: new Date(2026, 11, 14, 0, 1).toISOString() }),
        ],
        now,
      ),
    ).toBeNull();
  });

  it('uses the local date and offset the routes expect', () => {
    expect(localDateOf(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
    expect(utcOffsetMinutesAt(now)).toBe(-now.getTimezoneOffset() || 0);
  });
});

describe('the vitals form', () => {
  function filled(over: Partial<VitalsDraft> = {}): VitalsDraft {
    return { ...emptyVitalsDraft(), ...over };
  }

  it('reads typed numbers strictly: a comma or the Arabic mark as the point, nothing guessed', () => {
    expect(parseDecimal('36,8')).toBe(36.8);
    expect(parseDecimal('٣٦٫٨')).toBe(36.8);
    expect(parseDecimal(' 98 ')).toBe(98);
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('3x')).toBe('invalid');
    expect(parseDecimal('2,500')).toBe('invalid');
    expect(parseDecimal('2.5.1')).toBe('invalid');
    expect(cleanDecimalTyping('36,8.5a')).toBe('36,8.5a');
  });

  it('English typing of 2.5 and 2 saves as before', () => {
    const plan = planAddVitals(filled({ weight: { value: '2.5', unit: 'kg' }, heart_rate: { value: '2', unit: '/min' } }), {
      patientId: 'p1',
      encounters: [],
      now: new Date('2026-01-02T10:00:00Z'),
    });
    expect(plan.ok ? plan.count : plan.error).toBe(2);
    const rows = plan.ok ? plan.statements.map((s) => s.params) : [];
    expect(rows.some((p) => p.includes(2.5) && p.includes('kg'))).toBe(true);
    expect(rows.some((p) => p.includes(2) && p.includes('/min'))).toBe(true);
  });

  it.each([
    ['2,500', 'Temperature: 2,500 could mean 2.5 or 2500; type the number without a thousands mark.'],
    ['2.5.1', 'Temperature: enter a number.'],
  ])('a refused %p plans no statement at all', (typed, error) => {
    const plan = planAddVitals(filled({ temperature: { value: typed, unit: 'Cel' }, heart_rate: { value: '80', unit: '/min' } }), {
      patientId: 'p1',
      encounters: [],
      now: new Date('2026-01-02T10:00:00Z'),
    });
    expect(plan).toEqual({ ok: false, error });
  });

  it('blood pressure: 2,500 is refused with the reader sentence; text keeps the old one', () => {
    const now = new Date('2026-01-02T10:00:00Z');
    expect(planAddVitals(filled({ systolic: '1,200', diastolic: '80' }), { patientId: 'p1', encounters: [], now })).toEqual({
      ok: false,
      error: 'Blood pressure: 1,200 could mean 1.2 or 1200; type the number without a thousands mark.',
    });
    expect(planAddVitals(filled({ systolic: 'x', diastolic: '80' }), { patientId: 'p1', encounters: [], now })).toEqual({
      ok: false,
      error: 'Blood pressure: enter numbers only.',
    });
    const ok = planAddVitals(filled({ systolic: '١٢٠', diastolic: '80' }), { patientId: 'p1', encounters: [], now });
    expect(ok.ok).toBe(true);
    expect(ok.ok ? ok.statements.map((s) => String(s.params.join('|'))).join() : '').toContain('"value":120');
  });

  it('warns about values outside the usual range without blocking', () => {
    const draft = filled({ temperature: { value: '50', unit: 'Cel' }, systolic: '80', diastolic: '90' });
    expect(draftWarnings(draft)).toEqual([
      'Temperature 50°C is outside the usual range (30–45).',
      'Systolic is usually higher than diastolic.',
    ]);
    expect(draftWarnings(filled({ temperature: { value: '98.6', unit: '[degF]' } }))).toEqual([]);
  });

  it('works out BMI in either unit', () => {
    expect(draftBmi(filled({ height: { value: '176', unit: 'cm' }, weight: { value: '81.5', unit: 'kg' } }))).toBe(26.3);
    expect(draftBmi(filled({ height: { value: '69.3', unit: '[in_i]' }, weight: { value: '179.7', unit: '[lb_av]' } }))).toBe(26.3);
    expect(draftBmi(filled({ height: { value: '176', unit: 'cm' } }))).toBeNull();
    expect(
      draftBmi(filled({ height: { unit: 'ft_in', value: '', feet: '5', inches: '9.3' }, weight: { value: '179.7', unit: '[lb_av]' } })),
    ).toBe(26.3);
  });

  it("starts in the viewer's units and the toggle converts what was typed (Q74)", () => {
    const us = emptyVitalsDraft('us');
    expect(us.height).toEqual({ unit: 'ft_in', value: '', feet: '', inches: '' });
    expect(us.weight.unit).toBe('[lb_av]');
    expect(us.temperature.unit).toBe('[degF]');
    expect(us.heart_rate.unit).toBe('/min');
    expect(emptyVitalsDraft().weight.unit).toBe('kg');
    const flipped = switchEntryUnit({ value: '180', unit: '[lb_av]' }, 'kg');
    expect(flipped.value).toBe('81.6');
    // Flipping straight back restores what was typed
    expect(switchEntryUnit(flipped, '[lb_av]')).toEqual({ value: '180', unit: '[lb_av]' });
  });

  it('stores feet and inches as total inches, checked like other numbers', () => {
    expect(readVitalField('height', { unit: 'ft_in', value: '', feet: '5', inches: '9' })).toEqual({
      ok: true,
      value: 69,
      unit: '[in_i]',
    });
    expect(readVitalField('height', { unit: 'ft_in', value: '', feet: '', inches: '' })).toEqual({
      ok: true,
      value: null,
      unit: '[in_i]',
    });
    expect(readVitalField('height', { unit: 'ft_in', value: '', feet: 'x', inches: '' })).toEqual({
      ok: false,
      error: 'Height: enter a number.',
    });
    // A unit the vital doesn't know falls back to its first unit
    expect(readVitalField('weight', { value: '80', unit: 'stone' })).toEqual({ ok: true, value: 80, unit: 'kg' });
    const plan = planAddVitals(
      { ...emptyVitalsDraft('us'), height: { unit: 'ft_in', value: '', feet: '5', inches: '9' } },
      { patientId: PATIENT, encounters: [], now: new Date(2026, 11, 13, 10, 0), newId: ids() },
    );
    if (!plan.ok) throw new Error(plan.error);
    const h = plan.statements[1];
    const cols = /\(([^)]*)\)/.exec(h.sql)![1].split(', ');
    expect(h.params[cols.indexOf('value_num')]).toBe(69);
    expect(h.params[cols.indexOf('unit')]).toBe('[in_i]');
  });
});

describe('planAddVitals', () => {
  const now = new Date(2026, 11, 13, 10, 0);

  it('starts a new in-person visit when the day has no open one, visit first', () => {
    const draft = {
      ...emptyVitalsDraft(),
      temperature: { value: '98.6', unit: '[degF]' },
      systolic: '128',
      diastolic: '82',
    };
    const plan = planAddVitals(draft, { patientId: PATIENT, encounters: [enc({ status: 'finished' })], now, newId: ids() });
    if (!plan.ok) throw new Error(plan.error);
    expect(plan.newVisit).toBe(true);
    expect(plan.count).toBe(2);
    expect(plan.statements).toHaveLength(3);
    const [visit, temp, bp] = plan.statements;
    expect(visit.sql).toMatch(/^INSERT INTO patient_encounters \(id, patient_id, class, status, start_at, source/);
    expect(visit.params.slice(0, 5)).toEqual([plan.encounterId, PATIENT, 'AMB', 'in_progress', now.toISOString()]);
    // The visit as the route will receive it is valid
    expect(validateCreateEncounter({ id: plan.encounterId, class: 'AMB', status: 'in_progress', startAt: now.toISOString() }).ok).toBe(true);

    expect(temp.sql).toMatch(/^INSERT INTO patient_observations/);
    const col = (s: { sql: string; params: unknown[] }, name: string) => {
      const cols = /\(([^)]*)\)/.exec(s.sql)![1].split(', ');
      return s.params[cols.indexOf(name)];
    };
    expect(col(temp, 'encounter_id')).toBe(plan.encounterId);
    expect(col(temp, 'code')).toBe('8310-5');
    expect(col(temp, 'value_num')).toBe(98.6);
    expect(col(temp, 'unit')).toBe('[degF]');
    expect(col(bp, 'code')).toBe('85354-9');
    expect(col(bp, 'value_num')).toBeNull();
    expect(JSON.parse(col(bp, 'components') as string)).toEqual([
      { code: '8480-6', value: 128, unit: 'mm[Hg]' },
      { code: '8462-4', value: 82, unit: 'mm[Hg]' },
    ]);
  });

  it('goes into the day\'s open visit when there is one (no new visit)', () => {
    const today = enc({ id: V2, startAt: new Date(2026, 11, 13, 8, 0).toISOString() });
    const plan = planAddVitals(
      { ...emptyVitalsDraft(), heart_rate: { value: '84', unit: '/min' } },
      { patientId: PATIENT, encounters: [today], now, newId: ids() },
    );
    if (!plan.ok) throw new Error(plan.error);
    expect(plan).toMatchObject({ newVisit: false, encounterId: V2, count: 1 });
    expect(plan.statements).toHaveLength(1);
  });

  it('goes into a chosen visit, even a finished one, but not a cancelled one', () => {
    const draft = { ...emptyVitalsDraft(), heart_rate: { value: '84', unit: '/min' } };
    const finished = enc({ id: V1, status: 'finished', startAt: '2026-12-01T09:00:00Z' });
    const plan = planAddVitals(draft, { patientId: PATIENT, encounters: [finished], targetEncounterId: V1, now, newId: ids() });
    expect(plan.ok && plan.encounterId).toBe(V1);
    expect(planAddVitals(draft, { patientId: PATIENT, encounters: [enc({ status: 'cancelled' })], targetEncounterId: V1, now })).toEqual({
      ok: false,
      error: 'That visit was cancelled.',
    });
    expect(planAddVitals(draft, { patientId: PATIENT, encounters: [], targetEncounterId: V1, now })).toEqual({
      ok: false,
      error: 'That visit is no longer on this phone.',
    });
  });

  it('refuses an empty form, half a blood pressure, text and zero', () => {
    const base = { patientId: PATIENT, encounters: [], now };
    expect(planAddVitals(emptyVitalsDraft(), base)).toEqual({ ok: false, error: 'Enter at least one vital sign.' });
    expect(planAddVitals({ ...emptyVitalsDraft(), systolic: '120' }, base)).toEqual({
      ok: false,
      error: 'Blood pressure: enter both numbers (systolic and diastolic).',
    });
    expect(planAddVitals({ ...emptyVitalsDraft(), weight: { value: 'abc', unit: 'kg' } }, base)).toEqual({
      ok: false,
      error: 'Weight: enter a number.',
    });
    expect(planAddVitals({ ...emptyVitalsDraft(), heart_rate: { value: '0', unit: '/min' } }, base)).toEqual({
      ok: false,
      error: 'Pulse: enter a number above 0.',
    });
  });

  it('builds items the shared create validator accepts', () => {
    const draft = {
      ...emptyVitalsDraft(),
      temperature: { value: '36.8', unit: 'Cel' },
      heart_rate: { value: '84', unit: '/min' },
      respiratory_rate: { value: '16', unit: '/min' },
      oxygen_saturation: { value: '98', unit: '%' },
      height: { value: '176', unit: 'cm' },
      weight: { value: '81.5', unit: 'kg' },
      systolic: '128',
      diastolic: '82',
    };
    const plan = planAddVitals(draft, { patientId: PATIENT, encounters: [], now, newId: ids() });
    if (!plan.ok) throw new Error(plan.error);
    expect(plan.count).toBe(7);
    // Rebuild the route body from the statements and check it like the server does
    const items = plan.statements.slice(1).map((s) => {
      const cols = /\(([^)]*)\)/.exec(s.sql)![1].split(', ');
      const v = (c: string) => s.params[cols.indexOf(c)];
      return {
        id: v('id'),
        encounterId: v('encounter_id'),
        category: v('category'),
        codeSystem: v('code_system'),
        code: v('code'),
        text: v('text'),
        valueNum: v('value_num'),
        unit: v('unit'),
        components: v('components') ? JSON.parse(v('components') as string) : null,
        effectiveAt: v('effective_at'),
      };
    });
    expect(validateCreateObservations({ items, localDate: localDateOf(now) })).toMatchObject({ ok: true });
  });
});

describe('edit and remove a vital', () => {
  const nowIso = '2026-12-13T12:00:00.000Z';

  it('fills the form from a reading and writes only what changed', () => {
    const o = obs({ valueNum: 98.6, unit: '[degF]' });
    const filled = draftFromVital(o)!;
    expect(filled.key).toBe('temperature');
    expect(filled.draft.temperature).toEqual({ value: '98.6', unit: '[degF]' });
    expect(planEditVital(o, filled.draft, nowIso)).toEqual({ ok: true, statement: null });

    const changed = { ...filled.draft, temperature: { value: '37', unit: 'Cel' } };
    expect(planEditVital(o, changed, nowIso)).toEqual({
      ok: true,
      statement: {
        sql: 'UPDATE patient_observations SET value_num = ?, unit = ?, updated_at = ? WHERE id = ?',
        params: [37, 'Cel', nowIso, 'o1'],
      },
    });
  });

  it('edits a blood pressure as one reading', () => {
    const o = obs({
      code: '85354-9',
      text: 'Blood pressure',
      valueNum: null,
      unit: null,
      components: [
        { code: '8480-6', value: 128, unit: 'mm[Hg]' },
        { code: '8462-4', value: 82, unit: 'mm[Hg]' },
      ],
    });
    const filled = draftFromVital(o)!;
    expect([filled.draft.systolic, filled.draft.diastolic]).toEqual(['128', '82']);
    const plan = planEditVital(o, { ...filled.draft, systolic: '132' }, nowIso);
    expect(plan.ok && plan.statement?.sql).toBe('UPDATE patient_observations SET components = ?, updated_at = ? WHERE id = ?');
    expect(planEditVital(o, { ...filled.draft, diastolic: '' }, nowIso)).toEqual({
      ok: false,
      error: 'Blood pressure: enter both numbers, or remove the reading instead.',
    });
  });

  it('removes as entered in error; lab results stay read-only', () => {
    expect(planRemoveVital(obs(), nowIso)).toEqual({
      ok: true,
      statement: {
        sql: 'UPDATE patient_observations SET status = ?, updated_at = ? WHERE id = ?',
        params: ['entered_in_error', nowIso, 'o1'],
      },
    });
    const lab = obs({ category: 'laboratory', code: '4548-4', text: 'HbA1c' });
    expect(planRemoveVital(lab, nowIso).ok).toBe(false);
    expect(draftFromVital(lab)).toBeNull();
    expect(planEditVital(lab, emptyVitalsDraft(), nowIso).ok).toBe(false);
  });

  it('removes a whole visit as entered in error, once (Q95)', () => {
    expect(planRemoveVisit(enc(), nowIso)).toEqual({
      ok: true,
      statement: {
        sql: 'UPDATE patient_encounters SET status = ?, updated_at = ? WHERE id = ?',
        params: ['entered_in_error', nowIso, enc().id],
      },
    });
    expect(planRemoveVisit(enc({ status: 'entered_in_error' }), nowIso)).toEqual({ ok: true, statement: null });
  });

  it("hides the readings of visits removed on this phone (Q95)", () => {
    const e = enc();
    const list = [obs({ id: 'a', encounterId: e.id }), obs({ id: 'b', encounterId: null }), obs({ id: 'c', encounterId: 'other' })];
    expect(withoutRemovedVisits(list, new Set([e.id])).map((o) => o.id)).toEqual(['b', 'c']);
    expect(withoutRemovedVisits(list, new Set()).map((o) => o.id)).toEqual(['a', 'b', 'c']);
  });
});
