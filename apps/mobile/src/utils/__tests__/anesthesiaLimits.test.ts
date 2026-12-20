import { dose } from '../../testing/anesthesiaFixtures';
import { readDose, doseDraftFor, emptyDoseDraft } from '../anesthesia/forms';
import { drugByKey } from '../anesthesia/catalog';
import {
  ADDITIVE_BASIS,
  CHECK_DOES_NOT,
  CHECK_NOT_ADVICE,
  DEFAULT_LIMIT_SETTINGS,
  LIMITS_DIFFER,
  LOAD_CALC_TABLE,
  NO_WEIGHT_NOTE,
  PUBLISHED_TABLES,
  STATPEARLS_TABLE,
  activeTable,
  anyOver,
  canonicalDrugKey,
  checkCase,
  checkLimits,
  drugCheckLines,
  emptyOwnRow,
  isOver,
  limitFor,
  limitMg,
  mgPerMl,
  overLimitQuestion,
  parseLimitSettings,
  percentOf,
  previewCheck,
  readOwnRow,
  readOwnRows,
  readPositive,
  rowFor,
  rowText,
  serializeLimitSettings,
  togetherLine,
  volumeDose,
  type LimitTable,
} from '../anesthesia/localAnestheticLimits';
import { doseStatement, dosesFromRows } from '../anesthesia/rows';
import { doseDetail, doseLine } from '../anesthesia/summary';

const local = (drug: string, mg: number, clock: string, over: Parameters<typeof dose>[4] = {}) =>
  dose(drug, mg, 'mg', clock, over);

describe('the published tables, number by number', () => {
  // Each number is copied from its source (see the comments in localAnestheticLimits.ts).
  // A change here must come from re-reading that source, never from memory.
  test('LoAD Calc (Geneva), Healthcare 2021, Table 3', () => {
    expect(LOAD_CALC_TABLE.sourceUrl).toBe('https://pmc.ncbi.nlm.nih.gov/articles/PMC8303623/');
    expect(LOAD_CALC_TABLE.rows).toEqual([
      {
        key: 'levobupivacaine',
        name: 'Levobupivacaine',
        plain: { mgPerKg: 2, maxMg: 150 },
        withEpinephrine: { mgPerKg: 3, maxMg: 150 },
      },
      {
        key: 'lidocaine',
        name: 'Lidocaine',
        plain: { mgPerKg: 3, maxMg: 300 },
        withEpinephrine: { mgPerKg: 7, maxMg: 400 },
      },
      {
        key: 'ropivacaine',
        name: 'Ropivacaine',
        plain: { mgPerKg: 3, maxMg: 225 },
        withEpinephrine: { mgPerKg: 3, maxMg: 225 },
      },
    ]);
  });

  test('StatPearls, Table 1', () => {
    expect(STATPEARLS_TABLE.sourceUrl).toBe(
      'https://www.ncbi.nlm.nih.gov/sites/books/NBK574554/table/article-135278.table1/',
    );
    expect(STATPEARLS_TABLE.rows).toEqual([
      {
        key: 'lidocaine',
        name: 'Lidocaine',
        plain: { mgPerKg: 4.5, maxMg: 300 },
        withEpinephrine: { mgPerKg: 7, maxMg: 500 },
      },
      {
        key: 'bupivacaine',
        name: 'Bupivacaine',
        plain: { mgPerKg: 2.5, maxMg: 175 },
        withEpinephrine: { mgPerKg: 3, maxMg: 225 },
      },
    ]);
  });

  test('the two tables disagree, and the screen says a clinician picks', () => {
    const lidocaine = (t: LimitTable) => t.rows.find((r) => r.key === 'lidocaine')!;
    expect(lidocaine(LOAD_CALC_TABLE).plain.mgPerKg).not.toBe(lidocaine(STATPEARLS_TABLE).plain.mgPerKg);
    expect(LIMITS_DIFFER).toBe('Published limits differ. A clinician picks the table.');
    expect(PUBLISHED_TABLES).toEqual([LOAD_CALC_TABLE, STATPEARLS_TABLE]);
  });

  test('each table shows its numbers and says what the source does that the check does not', () => {
    expect(LOAD_CALC_TABLE.rows.flatMap(rowText)).toEqual([
      'Levobupivacaine: 2 mg per kg, at most 150 mg',
      'Levobupivacaine with epinephrine: 3 mg per kg, at most 150 mg',
      'Lidocaine: 3 mg per kg, at most 300 mg',
      'Lidocaine with epinephrine: 7 mg per kg, at most 400 mg',
      'Ropivacaine: 3 mg per kg, at most 225 mg',
      'Ropivacaine with epinephrine: 3 mg per kg, at most 225 mg',
    ]);
    expect(STATPEARLS_TABLE.rows.flatMap(rowText)).toEqual([
      'Lidocaine: 4.5 mg per kg, at most 300 mg',
      'Lidocaine with epinephrine: 7 mg per kg, at most 500 mg',
      'Bupivacaine: 2.5 mg per kg, at most 175 mg',
      'Bupivacaine with epinephrine: 3 mg per kg, at most 225 mg',
    ]);
    expect(LOAD_CALC_TABLE.notes[0]).toContain('at most 70 kg');
    expect(STATPEARLS_TABLE.notes[0]).toContain('400 mg in 24 hours');
  });

  test('the words on the info sheet', () => {
    expect(CHECK_NOT_ADVICE).toBe('A check, not advice. The clinician decides.');
    expect(NO_WEIGHT_NOTE).toBe("No weight: only the table's maximum in mg is checked");
    expect(ADDITIVE_BASIS.sourceUrl).toBe('https://www.ncbi.nlm.nih.gov/books/NBK499964/');
    expect(ADDITIVE_BASIS.quote).toContain('Systemic toxicity is additive when local anesthetics are combined.');
    expect(CHECK_DOES_NOT.join(' ')).toContain('weight on the chart as recorded');
    expect(CHECK_DOES_NOT.join(' ')).toContain('age, pregnancy, or heart, liver or kidney disease');
    expect(CHECK_DOES_NOT.join(' ')).toContain('no 24-hour total');
  });
});

describe('the limit for a weight', () => {
  test('the lower of mg per kg × weight and the maximum', () => {
    expect(limitMg({ mgPerKg: 3, maxMg: 300 }, 60)).toEqual({ mg: 180, from: 'per_kg' });
    expect(limitMg({ mgPerKg: 3, maxMg: 300 }, 120)).toEqual({ mg: 300, from: 'max' });
    expect(limitMg({ mgPerKg: 3, maxMg: 300 }, 100)).toEqual({ mg: 300, from: 'max' });
    expect(limitMg({ mgPerKg: 4.5, maxMg: 300 }, 12.5)).toEqual({ mg: 56.25, from: 'per_kg' });
  });

  test('no weight: only the maximum', () => {
    expect(limitMg({ mgPerKg: 3, maxMg: 300 }, null)).toEqual({ mg: 300, from: 'max' });
    expect(limitMg({ mgPerKg: 3, maxMg: 300 }, 0)).toEqual({ mg: 300, from: 'max' });
  });

  test('our own table may give only one of the two', () => {
    expect(limitMg({ mgPerKg: 2, maxMg: null }, 50)).toEqual({ mg: 100, from: 'per_kg' });
    expect(limitMg({ mgPerKg: 2, maxMg: null }, null)).toBeNull();
    expect(limitMg({ mgPerKg: null, maxMg: 200 }, 50)).toEqual({ mg: 200, from: 'max' });
  });

  test('with epinephrine uses that limit when the table has one', () => {
    const lidocaine = LOAD_CALC_TABLE.rows[1];
    expect(limitFor(lidocaine, true)).toEqual({ mgPerKg: 7, maxMg: 400 });
    expect(limitFor(lidocaine, false)).toEqual({ mgPerKg: 3, maxMg: 300 });
    expect(limitFor({ ...lidocaine, withEpinephrine: null }, true)).toEqual({ mgPerKg: 3, maxMg: 300 });
  });
});

describe('matching a charted drug to the table', () => {
  test('a list drug and the same name typed by hand match the same row', () => {
    expect(rowFor(LOAD_CALC_TABLE, { drug: 'Lidocaine', drugKey: 'lidocaine' })?.key).toBe('lidocaine');
    expect(rowFor(LOAD_CALC_TABLE, { drug: '  lidocaine ', drugKey: null })?.key).toBe('lidocaine');
    expect(rowFor(LOAD_CALC_TABLE, { drug: 'Ropivacaine', drugKey: null })?.key).toBe('ropivacaine');
  });

  test('a drug that is not in the table gets no row', () => {
    expect(rowFor(LOAD_CALC_TABLE, { drug: 'Bupivacaine', drugKey: 'bupivacaine' })).toBeNull();
    expect(rowFor(STATPEARLS_TABLE, { drug: 'Ketamine', drugKey: 'ketamine' })).toBeNull();
    expect(rowFor(STATPEARLS_TABLE, { drug: '', drugKey: null })).toBeNull();
    expect(rowFor(null, { drug: 'Lidocaine', drugKey: 'lidocaine' })).toBeNull();
  });

  test('heavy bupivacaine counts as bupivacaine', () => {
    expect(canonicalDrugKey({ drug: 'Bupivacaine, heavy', drugKey: 'bupivacaine_heavy' })).toBe('bupivacaine');
    expect(canonicalDrugKey({ drug: 'bupivacaine,  heavy', drugKey: null })).toBe('bupivacaine');
    expect(rowFor(STATPEARLS_TABLE, { drug: 'Bupivacaine, heavy', drugKey: 'bupivacaine_heavy' })?.key).toBe('bupivacaine');
  });
});

describe('volume and strength', () => {
  test('1% is 10 mg/mL', () => {
    expect(mgPerMl(1, '%')).toBe(10);
    expect(mgPerMl(0.5, '%')).toBe(5);
    expect(mgPerMl(20, 'mg/mL')).toBe(20);
  });

  test('shows the working', () => {
    expect(volumeDose('20', '0.5', '%')).toEqual({
      volumeMl: 20,
      strength: 0.5,
      strengthUnit: '%',
      mgPerMl: 5,
      mg: 100,
      strengthText: '0.5%',
      working: '20 mL × 0.5% (5 mg/mL) = 100 mg',
    });
    expect(volumeDose('7.5', '20', 'mg/mL')?.working).toBe('7.5 mL × 20 mg/mL = 150 mg');
    expect(volumeDose('3', '0.25', '%')?.mg).toBe(7.5);
    expect(volumeDose('1,5', '2', '%')?.mg).toBe(30);
  });

  test('nothing until both numbers are typed', () => {
    expect(volumeDose('', '1', '%')).toBeNull();
    expect(volumeDose('10', '', '%')).toBeNull();
    expect(volumeDose('10', '0', '%')).toBeNull();
    expect(volumeDose('ten', '1', '%')).toBeNull();
  });

  test('the dose form saves the milligrams, the working and the epinephrine answer', () => {
    const lidocaine = doseDraftFor(drugByKey('lidocaine')!);
    const volume = volumeDose('20', '1', '%');
    expect(readDose(lidocaine, { withEpinephrine: true, byVolume: true, volume })).toEqual({
      ok: true,
      value: {
        drug: 'Lidocaine',
        drugKey: 'lidocaine',
        strength: '1%',
        dose: 200,
        unit: 'mg',
        route: 'Local',
        withEpinephrine: true,
        volumeMl: 20,
        mgPerMl: 10,
      },
    });
    expect(readDose(lidocaine, { withEpinephrine: false, byVolume: true, volume: null })).toEqual({
      ok: false,
      error: 'Enter the volume and the strength.',
    });
    expect(readDose({ ...lidocaine, route: '' }, { withEpinephrine: false, byVolume: true, volume })).toEqual({
      ok: false,
      error: 'Choose the route.',
    });
    expect(readDose({ ...lidocaine, dose: '40' }, { withEpinephrine: true, byVolume: false, volume: null })).toEqual({
      ok: true,
      value: { drug: 'Lidocaine', drugKey: 'lidocaine', strength: null, dose: 40, unit: 'mg', route: 'Local', withEpinephrine: true },
    });
    // A drug outside the table is read exactly as before.
    expect(readDose({ ...emptyDoseDraft(), drug: 'Paracetamol', dose: '1', unit: 'g', route: 'IV' })).toEqual({
      ok: true,
      value: { drug: 'Paracetamol', drugKey: null, strength: null, dose: 1, unit: 'g', route: 'IV' },
    });
  });

  test('the record keeps the working', () => {
    expect(doseDetail({ strength: '0.5%', volumeMl: 20, mgPerMl: 5, withEpinephrine: true })).toBe(
      '20 mL × 0.5% (5 mg/mL) · with epinephrine',
    );
    expect(doseDetail({ strength: '20 mg/mL', volumeMl: 5, mgPerMl: 20 })).toBe('5 mL × 20 mg/mL');
    expect(doseDetail({ strength: '2%' })).toBe('strength 2%');
    expect(doseDetail({})).toBe('');
    expect(doseLine(local('Lidocaine', 100, '14:05', { strength: '0.5%', volumeMl: 20, mgPerMl: 5, route: 'Local' }))).toBe(
      'Lidocaine 100 mg Local · 20 mL × 0.5% (5 mg/mL)',
    );
  });
});

describe('the check', () => {
  test('off without a table', () => {
    expect(checkCase(null, [local('Lidocaine', 100, '14:05')], 60)).toBeNull();
    expect(anyOver(null)).toBe(false);
  });

  test('adds up the mg of a drug and compares with the limit for the weight', () => {
    const check = checkCase(LOAD_CALC_TABLE, [local('Lidocaine', 100, '14:05'), local('lidocaine', 53, '14:20')], 60)!;
    expect(check.weightKg).toBe(60);
    expect(check.drugs).toHaveLength(1);
    const [lidocaine] = check.drugs;
    expect(lidocaine.givenMg).toBe(153);
    expect(lidocaine.mgPerKg).toBeCloseTo(2.55);
    expect(lidocaine.plainLimit).toEqual({ mg: 180, from: 'per_kg' });
    expect(lidocaine.fraction).toBeCloseTo(0.85);
    expect(drugCheckLines(check, lidocaine)).toEqual([
      'Lidocaine: 153 mg given (2.55 mg per kg)',
      'Limit: 180 mg (3 mg per kg × 60 kg)',
      '85% of the limit',
    ]);
    expect(togetherLine(check)).toBeNull();
    expect(anyOver(check)).toBe(false);
  });

  test('a heavy patient meets the table’s maximum first', () => {
    const check = checkCase(LOAD_CALC_TABLE, [local('Lidocaine', 150, '14:05')], 120)!;
    expect(drugCheckLines(check, check.drugs[0])).toEqual([
      'Lidocaine: 150 mg given (1.25 mg per kg)',
      "Limit: 300 mg (the table's maximum)",
      '50% of the limit',
    ]);
  });

  test('no weight: only the maximum in mg is checked, and no mg per kg is shown', () => {
    const check = checkCase(STATPEARLS_TABLE, [local('Lidocaine', 200, '14:05')], null)!;
    expect(check.weightKg).toBeNull();
    expect(drugCheckLines(check, check.drugs[0])).toEqual([
      'Lidocaine: 200 mg given',
      "Limit: 300 mg (the table's maximum)",
      '66% of the limit',
    ]);
  });

  test('with epinephrine each dose counts against its own limit', () => {
    const doses = [
      local('Lidocaine', 90, '14:05'),
      local('Lidocaine', 210, '14:20', { withEpinephrine: true }),
    ];
    const check = checkCase(LOAD_CALC_TABLE, doses, 60)!;
    const [lidocaine] = check.drugs;
    // 90 of 180 plain, plus 210 of 400 with epinephrine (7 × 60 = 420, capped at 400).
    expect(lidocaine.fraction).toBeCloseTo(0.5 + 210 / 400);
    expect(drugCheckLines(check, lidocaine)).toEqual([
      'Lidocaine: 300 mg given (5 mg per kg)',
      'Limit without epinephrine: 180 mg (3 mg per kg × 60 kg)',
      "Limit with epinephrine: 400 mg (the table's maximum)",
      '103% of the limit',
    ]);
    expect(anyOver(check)).toBe(true);
  });

  test('a table without a limit for epinephrine falls back to its plain limit, and says so', () => {
    const table: LimitTable = { ...STATPEARLS_TABLE, rows: [{ ...STATPEARLS_TABLE.rows[0], withEpinephrine: null }] };
    const check = checkCase(table, [local('Lidocaine', 90, '14:05', { withEpinephrine: true })], 40)!;
    expect(drugCheckLines(check, check.drugs[0])).toEqual([
      'Lidocaine: 90 mg given (2.25 mg per kg)',
      'Limit with epinephrine: 180 mg (4.5 mg per kg × 40 kg) (the table has none of its own)',
      '50% of the limit',
    ]);
  });

  test('struck doses, other drugs and other units are not counted', () => {
    const doses = [
      local('Lidocaine', 100, '14:05'),
      local('Lidocaine', 900, '14:06', { status: 'entered_in_error' }),
      local('Ketamine', 50, '14:07'),
      dose('Lidocaine', 10, 'ml', '14:08'),
      dose('Lidocaine', 2, 'mcg', '14:09'),
    ];
    const check = checkCase(LOAD_CALC_TABLE, doses, 60)!;
    expect(check.drugs).toHaveLength(1);
    expect(check.drugs[0].givenMg).toBe(100);
    expect(check.drugs[0].notCounted).toBe(2);
    expect(drugCheckLines(check, check.drugs[0])).toContain('2 doses not in mg are not counted');
    const one = checkCase(LOAD_CALC_TABLE, doses.slice(0, 4), 60)!;
    expect(drugCheckLines(one, one.drugs[0])).toContain('1 dose not in mg is not counted');
  });

  test('our own table with only mg per kg can do nothing without a weight', () => {
    const table = activeTable({ tableId: 'own', ownRows: [{ ...emptyOwnRow(), name: 'Prilocaine', mgPerKg: '6' }] })!;
    const check = checkCase(table, [local('Prilocaine', 100, '14:05')], null)!;
    expect(check.drugs[0].fraction).toBeNull();
    expect(drugCheckLines(check, check.drugs[0])).toEqual([
      'Prilocaine: 100 mg given',
      'No limit can be worked out: the table gives only mg per kg and the chart has no weight',
    ]);
    expect(anyOver(check)).toBe(false);
    expect(overLimitQuestion(table, [], { drug: 'Prilocaine', drugKey: null, dose: 9000, unit: 'mg', withEpinephrine: false }, null)).toBeNull();
  });

  test('two local anesthetics: each one’s percent, and the percentages added', () => {
    const doses = [local('Lidocaine', 135, '14:05'), local('Bupivacaine', 50, '14:20', { drugKey: 'bupivacaine' })];
    const check = checkCase(STATPEARLS_TABLE, doses, 60)!;
    expect(check.drugs.map((d) => [d.name, percentOf(d.fraction!)])).toEqual([
      ['Lidocaine', 50], // 135 of 270 (4.5 × 60)
      ['Bupivacaine', 33], // 50 of 150 (2.5 × 60)
    ]);
    expect(togetherLine(check)).toBe('Together: 83% (percentages added)');
    expect(anyOver(check)).toBe(false);
  });

  test('together can pass the limit while each drug is under it', () => {
    const doses = [local('Lidocaine', 200, '14:05'), local('Bupivacaine, heavy', 60, '14:20', { drugKey: 'bupivacaine_heavy' })];
    const check = checkCase(STATPEARLS_TABLE, doses, 60)!;
    expect(check.drugs.every((d) => !isOver(d.fraction))).toBe(true);
    expect(togetherLine(check)).toBe('Together: 115% (percentages added)');
    expect(anyOver(check)).toBe(true);
  });

  test('one local anesthetic alone has no "together" line', () => {
    const check = checkLimits(STATPEARLS_TABLE, [local('Lidocaine', 10, '14:05'), dose('Bupivacaine', 5, 'ml', '14:06')], 60)!;
    expect(check.drugs).toHaveLength(2);
    expect(check.togetherFraction).toBeNull();
  });
});

describe('percent of the limit', () => {
  test('reads above 100 exactly when the limit is passed', () => {
    expect(percentOf(0.5)).toBe(50);
    expect(percentOf(0.996)).toBe(99);
    expect(percentOf(1)).toBe(100);
    expect(isOver(1)).toBe(false);
    expect(percentOf(1.002)).toBe(101);
    expect(isOver(1.002)).toBe(true);
    expect(percentOf(1.08)).toBe(108);
    expect(percentOf(0.58)).toBe(58);
    expect(isOver(null)).toBe(false);
  });
});

describe('the dose form', () => {
  const lidocaine = (mg: number, withEpinephrine = false) => ({
    drug: 'Lidocaine',
    drugKey: 'lidocaine',
    dose: mg,
    unit: 'mg',
    withEpinephrine,
  });

  test('before a number is typed it shows the limit and adds nothing', () => {
    const preview = previewCheck(LOAD_CALC_TABLE, [], lidocaine(0), 60)!;
    expect(drugCheckLines(preview.check, preview.drug)).toEqual([
      'Lidocaine: none counted yet',
      'Limit: 180 mg (3 mg per kg × 60 kg)',
    ]);
    const epi = previewCheck(LOAD_CALC_TABLE, [], lidocaine(0, true), 60)!;
    expect(drugCheckLines(epi.check, epi.drug)[1]).toBe("Limit with epinephrine: 400 mg (the table's maximum)");
  });

  test('with a number it shows the total with this dose', () => {
    const preview = previewCheck(LOAD_CALC_TABLE, [local('Lidocaine', 100, '14:05')], lidocaine(50), 60)!;
    expect(drugCheckLines(preview.check, preview.drug, 'with this dose')).toEqual([
      'Lidocaine: 150 mg with this dose (2.5 mg per kg)',
      'Limit: 180 mg (3 mg per kg × 60 kg)',
      '83% of the limit',
    ]);
  });

  test('a drug outside the table: no check and no message', () => {
    const ketamine = { drug: 'Ketamine', drugKey: 'ketamine', dose: 5000, unit: 'mg', withEpinephrine: false };
    expect(previewCheck(LOAD_CALC_TABLE, [], ketamine, 60)).toBeNull();
    expect(overLimitQuestion(LOAD_CALC_TABLE, [], ketamine, 60)).toBeNull();
    expect(overLimitQuestion(null, [], lidocaine(5000), 60)).toBeNull();
  });

  test('asks before a dose that passes the limit, and not before one that reaches it', () => {
    const given = [local('Lidocaine', 100, '14:05')];
    expect(overLimitQuestion(LOAD_CALC_TABLE, given, lidocaine(80), 60)).toBeNull();
    expect(overLimitQuestion(LOAD_CALC_TABLE, given, lidocaine(94), 60)).toBe(
      'This takes lidocaine to 108% of the limit in your table. Save anyway?',
    );
    expect(overLimitQuestion(LOAD_CALC_TABLE, given, lidocaine(0), 60)).toBeNull();
    // The same dose with epinephrine counts against the higher limit.
    expect(overLimitQuestion(LOAD_CALC_TABLE, given, lidocaine(94, true), 60)).toBeNull();
    // A struck dose is not part of the sum.
    const struck = [local('Lidocaine', 100, '14:05', { status: 'entered_in_error' })];
    expect(overLimitQuestion(LOAD_CALC_TABLE, struck, lidocaine(94), 60)).toBeNull();
  });

  test('asks when two drugs together pass the limit', () => {
    const given = [local('Lidocaine', 200, '14:05')];
    const bupivacaine = { drug: 'Bupivacaine', drugKey: 'bupivacaine', dose: 60, unit: 'mg', withEpinephrine: false };
    expect(overLimitQuestion(STATPEARLS_TABLE, given, bupivacaine, 60)).toBe(
      'This takes the local anesthetics together to 115% of the limit in your table (percentages added). Save anyway?',
    );
  });
});

describe('the setting', () => {
  test('off until a table is chosen', () => {
    expect(DEFAULT_LIMIT_SETTINGS).toEqual({ tableId: null, ownRows: [] });
    expect(activeTable(DEFAULT_LIMIT_SETTINGS)).toBeNull();
    expect(parseLimitSettings(null)).toEqual(DEFAULT_LIMIT_SETTINGS);
    expect(parseLimitSettings('')).toEqual(DEFAULT_LIMIT_SETTINGS);
    expect(parseLimitSettings('{not json')).toEqual(DEFAULT_LIMIT_SETTINGS);
    expect(parseLimitSettings('{"tableId":"something else"}')).toEqual(DEFAULT_LIMIT_SETTINGS);
  });

  test('survives being stored', () => {
    const settings = { tableId: 'own' as const, ownRows: [{ ...emptyOwnRow(), name: 'Lidocaine', mgPerKg: '4', maxMg: '280' }] };
    expect(parseLimitSettings(serializeLimitSettings(settings))).toEqual(settings);
    expect(parseLimitSettings('{"tableId":"statpearls","ownRows":[{"name":7}]}')).toEqual({
      tableId: 'statpearls',
      ownRows: [emptyOwnRow()],
    });
    expect(activeTable({ tableId: 'load_calc', ownRows: [] })).toBe(LOAD_CALC_TABLE);
    expect(activeTable({ tableId: 'statpearls', ownRows: [] })).toBe(STATPEARLS_TABLE);
  });

  test('typed numbers', () => {
    expect(readPositive('4.5')).toBe(4.5);
    expect(readPositive(' 300 ')).toBe(300);
    expect(readPositive('2,5')).toBe(2.5);
    expect(readPositive('0')).toBeNull();
    expect(readPositive('-3')).toBeNull();
    expect(readPositive('3 mg')).toBeNull();
    expect(readPositive('')).toBeNull();
  });

  test('our own table: rows the team types', () => {
    expect(readOwnRow({ name: ' Lidocaine ', mgPerKg: '4', maxMg: '280', epiMgPerKg: '6', epiMaxMg: '' })).toEqual({
      ok: true,
      row: { key: 'lidocaine', name: 'Lidocaine', plain: { mgPerKg: 4, maxMg: 280 }, withEpinephrine: { mgPerKg: 6, maxMg: null } },
    });
    expect(readOwnRow({ ...emptyOwnRow(), name: 'Prilocaine', maxMg: '400' })).toEqual({
      ok: true,
      row: { key: 'prilocaine', name: 'Prilocaine', plain: { mgPerKg: null, maxMg: 400 }, withEpinephrine: null },
    });
    expect(readOwnRow(emptyOwnRow())).toEqual({ ok: false, error: 'Type the drug.' });
    expect(readOwnRow({ ...emptyOwnRow(), name: 'Lidocaine' })).toEqual({
      ok: false,
      error: 'Lidocaine: type mg per kg, a maximum in mg, or both.',
    });
    expect(readOwnRow({ ...emptyOwnRow(), name: 'Lidocaine', mgPerKg: 'four' })).toEqual({
      ok: false,
      error: 'Lidocaine: use numbers above 0.',
    });
  });

  test('our own table is off until it has a complete row; a drug listed twice uses the first', () => {
    expect(activeTable({ tableId: 'own', ownRows: [] })).toBeNull();
    expect(activeTable({ tableId: 'own', ownRows: [emptyOwnRow()] })).toBeNull();
    const rows = [
      { ...emptyOwnRow(), name: 'Lidocaine', mgPerKg: '4' },
      { ...emptyOwnRow(), name: 'lidocaine', mgPerKg: '9' },
      { ...emptyOwnRow(), name: '' },
    ];
    expect(readOwnRows(rows)).toEqual({
      rows: [{ key: 'lidocaine', name: 'Lidocaine', plain: { mgPerKg: 4, maxMg: null }, withEpinephrine: null }],
      errors: ['lidocaine: listed twice. The first row is used.', 'Type the drug.'],
    });
    const table = activeTable({ tableId: 'own', ownRows: rows })!;
    expect(table.name).toBe('Our own table');
    expect(table.sourceUrl).toBeNull();
    expect(rowText(table.rows[0])).toEqual(['Lidocaine: 4 mg per kg']);
    // A row typed as "Bupivacaine, heavy" is bupivacaine.
    expect(readOwnRows([{ ...emptyOwnRow(), name: 'Bupivacaine, heavy', maxMg: '20' }]).rows[0].key).toBe('bupivacaine');
  });
});

describe('on the record', () => {
  test('a dose keeps its epinephrine answer and its volume entry', () => {
    const statement = doseStatement({
      id: 'dose-1',
      caseId: 'case-1',
      value: {
        drug: 'Lidocaine',
        drugKey: 'lidocaine',
        strength: '1%',
        dose: 200,
        unit: 'mg',
        route: 'Local',
        withEpinephrine: true,
        volumeMl: 20,
        mgPerMl: 10,
      },
      happenedAt: '2026-03-03T14:05:00.000Z',
      author: { id: 'user-1', name: 'Dr Test', deviceId: 'device-1' },
      nowIso: '2026-03-03T14:05:10.000Z',
    });
    const columns = statement.sql.slice(statement.sql.indexOf('(') + 1, statement.sql.indexOf(')')).split(',').map((c) => c.trim());
    const row: Record<string, unknown> = {};
    columns.forEach((c, i) => (row[c] = statement.params[i]));
    expect(row).toMatchObject({ with_epinephrine: 1, volume_ml: 20, mg_per_ml: 10, dose: 200, unit: 'mg', strength: '1%' });
    const [read] = dosesFromRows([row]);
    expect(read).toMatchObject({ withEpinephrine: true, volumeMl: 20, mgPerMl: 10 });
    expect(doseLine(read)).toBe('Lidocaine 200 mg Local · 20 mL × 1% (10 mg/mL) · with epinephrine');
  });

  test('a dose charted before the check existed reads as plain, typed in mg', () => {
    const [read] = dosesFromRows([
      { id: 'd', case_id: 'c', happened_at: '2026-03-03T14:05:00.000Z', entered_at: '2026-03-03T14:05:00.000Z', drug: 'Lidocaine', dose: 50, unit: 'mg' },
    ]);
    expect(read).toMatchObject({ withEpinephrine: false, volumeMl: null, mgPerMl: null });
  });
});
