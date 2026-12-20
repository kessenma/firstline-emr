// The pure parts of two known problems fixed in package P5 (utils/anesthesia: doseForm.ts,
// limitGaps.ts): what the dose form holds as the drug changes and what a correction opens with,
// and a local anesthetic the limit table in use has no row for.
// Made-up drugs and numbers only: a number stands for "what someone typed".
import {
  DRUG_LIST,
  LOAD_CALC_TABLE,
  PUBLISHED_TABLES,
  STATPEARLS_TABLE,
  activeTable,
  checkCase,
  doseDraftFor,
  emptyDoseDraft,
  type DoseDraft,
} from '@firstline/shared/anesthesia';
import { dose } from '@firstline/shared/anesthesia/testing';
import { draftAfterPick, draftAfterTyping, draftForCorrection, draftHasDrug } from '../anesthesia/doseForm';
import { doseNotCheckedLine, dosesNotCheckedLines, localAnestheticWithoutRow } from '../anesthesia/limitGaps';
import { BUILT_IN_LISTS, drugIn, resolveLists } from '../anesthesia/lists';

describe('the dose form: the number belongs to the drug it was typed under', () => {
  const morphine = drugIn(BUILT_IN_LISTS, 'morphine')!;
  const fentanyl = drugIn(BUILT_IN_LISTS, 'fentanyl')!;
  const typedFirst: DoseDraft = { ...emptyDoseDraft(), dose: '5' };

  test('a number typed while no drug was chosen survives picking the drug', () => {
    expect(draftHasDrug(typedFirst)).toBe(false);
    expect(draftAfterPick(typedFirst, morphine)).toEqual({ ...doseDraftFor(morphine), dose: '5' });
  });

  test('so does a strength typed, and a unit or route chosen first is not swapped under the number', () => {
    const before: DoseDraft = { ...emptyDoseDraft(), dose: '50', unit: 'mcg', route: 'IM', strength: 'as on the vial' };
    // Morphine's usual unit is mg: the person chose mcg before picking, and mcg it stays.
    expect(draftAfterPick(before, morphine)).toEqual({ ...doseDraftFor(morphine), dose: '50', unit: 'mcg', route: 'IM', strength: 'as on the vial' });
    // With nothing chosen the drug fills in its usual unit and route, as before.
    expect(draftAfterPick(emptyDoseDraft(), fentanyl)).toEqual(doseDraftFor(fentanyl));
  });

  test('changing from one drug to another empties the number', () => {
    const onMorphine = { ...doseDraftFor(morphine), dose: '5', strength: '10 mg/ml' };
    expect(draftAfterPick(onMorphine, fentanyl)).toEqual(doseDraftFor(fentanyl));
    expect(draftAfterPick(onMorphine, fentanyl).dose).toBe('');
    // From a typed drug to one of the list, too.
    const typedDrug = { ...emptyDoseDraft(), drug: 'Madeupine', dose: '7', unit: 'mg', route: 'IV' };
    expect(draftAfterPick(typedDrug, morphine)).toEqual(doseDraftFor(morphine));
  });

  test('the same drug tapped again changes nothing', () => {
    const onMorphine = { ...doseDraftFor(morphine), dose: '5' };
    expect(draftAfterPick(onMorphine, morphine)).toBe(onMorphine);
  });

  test('typing a name: after a drug of the list it is another drug; spelled out letter by letter it is the same one', () => {
    const onMorphine = { ...doseDraftFor(morphine), dose: '5' };
    const k = draftAfterTyping(onMorphine, 'K');
    expect(k).toEqual({ ...emptyDoseDraft(), drug: 'K' });
    // A number typed before the name was, with no drug chosen, stays as the name is typed.
    const first = draftAfterTyping(typedFirst, 'M');
    expect(first).toEqual({ ...emptyDoseDraft(), drug: 'M', dose: '5' });
    expect(draftAfterTyping(first, 'Ma').dose).toBe('5');
  });

  test('a typed name erased takes its number with it, so it cannot reach the next drug', () => {
    const typedDrug = { ...emptyDoseDraft(), drug: 'Madeupine', dose: '7', unit: 'mg', route: 'IV' };
    const erased = draftAfterTyping(typedDrug, '');
    expect(erased.dose).toBe('');
    expect(draftHasDrug(erased)).toBe(false);
    expect(draftAfterPick(erased, morphine).dose).toBe('');
  });

  test('none of this ever writes a number: the dose is what was typed, or empty', () => {
    for (const d of DRUG_LIST) {
      const def = drugIn(BUILT_IN_LISTS, d.key)!;
      expect(draftAfterPick(emptyDoseDraft(), def).dose).toBe('');
      expect(draftAfterPick({ ...doseDraftFor(fentanyl), dose: '9' }, def).dose).toBe(d.key === 'fentanyl' ? '9' : '');
    }
  });
});

describe('strike and chart the right one: what the dose form opens with', () => {
  const find = (lists = BUILT_IN_LISTS) => (key: string | null) => drugIn(lists, key);

  test('the struck entry’s drug and route are chosen, and the dose is empty', () => {
    const struck = dose('Ketamine', 300, 'mg', '14:05', { drugKey: 'ketamine', route: 'IM', strength: '50 mg/ml' });
    expect(draftForCorrection(struck, find())).toEqual({
      drugKey: 'ketamine', drug: 'Ketamine', which: '', strength: '', dose: '', unit: 'mg', route: 'IM',
    });
  });

  test('every drug of the list: never a number, whatever the struck entry held', () => {
    for (const d of DRUG_LIST) {
      const draft = draftForCorrection(dose(d.name, 123, d.unit, '14:05', { drugKey: d.key, route: d.route }), find());
      expect(draft.dose).toBe('');
      expect(draft.strength).toBe('');
      expect(draft.drugKey).toBe(d.key);
      expect(draft.route).toBe(d.route);
    }
  });

  test('an antibiotic keeps which one it was', () => {
    const struck = dose('Antibiotic: Madeupcillin', 11, 'g', '14:05', { drugKey: 'antibiotic' });
    expect(draftForCorrection(struck, find())).toMatchObject({ drugKey: 'antibiotic', which: 'Madeupcillin', dose: '', route: 'IV' });
  });

  test('a drug typed by hand opens as that typed name with its route; the unit is chosen again', () => {
    const struck = dose('Madeupine', 4, 'mg', '14:05', { route: 'Local' });
    expect(draftForCorrection(struck, find())).toEqual({ ...emptyDoseDraft(), drug: 'Madeupine', route: 'Local' });
  });

  test('a drug of the organization’s own list, and one whose row is gone', () => {
    const own = resolveLists([], [{ id: 'd1', key: 'keta', name: 'Ketamine', unit: 'mg', route: 'IV', active: 1, position: 1 }]);
    expect(draftForCorrection(dose('Ketamine', 3, 'mg', '14:05', { drugKey: 'keta', route: 'IM' }), find(own))).toMatchObject({
      drugKey: 'keta', drug: 'Ketamine', unit: 'mg', route: 'IM', dose: '',
    });
    // Charted from a row that is no longer in the list: the name is kept, as typed text.
    expect(draftForCorrection(dose('Old drug', 3, 'mg', '14:05', { drugKey: 'gone', route: null }), find(own))).toEqual({
      ...emptyDoseDraft(), drug: 'Old drug',
    });
  });
});

describe('a local anesthetic the limit table in use has no row for', () => {
  const bupivacaine = { drug: 'Bupivacaine', drugKey: 'bupivacaine' };

  test('bupivacaine under the LoAD Calc table, as its source prints it: said in a sentence', () => {
    expect(LOAD_CALC_TABLE.rows.map((r) => r.key)).not.toContain('bupivacaine');
    expect(doseNotCheckedLine(LOAD_CALC_TABLE, bupivacaine)).toBe(
      'The limit table in use has no row for bupivacaine. This dose is not checked.',
    );
    // Typed by hand, in any case, and the spinal kind count as the same drug.
    expect(localAnestheticWithoutRow(LOAD_CALC_TABLE, { drug: ' BUPIVACAINE ', drugKey: null })).toBe('Bupivacaine');
    expect(localAnestheticWithoutRow(LOAD_CALC_TABLE, { drug: 'Bupivacaine, heavy', drugKey: 'bupivacaine_heavy' })).toBe('Bupivacaine');
  });

  test('the other way round: the StatPearls table has no row for ropivacaine or levobupivacaine', () => {
    expect(doseNotCheckedLine(STATPEARLS_TABLE, { drug: 'Ropivacaine', drugKey: null })).toBe(
      'The limit table in use has no row for ropivacaine. This dose is not checked.',
    );
    expect(localAnestheticWithoutRow(STATPEARLS_TABLE, { drug: 'levobupivacaine', drugKey: null })).toBe('Levobupivacaine');
  });

  test('nothing to say for a drug the table has, with the check off, or for a drug that is no local anesthetic', () => {
    expect(doseNotCheckedLine(STATPEARLS_TABLE, bupivacaine)).toBeNull();
    expect(doseNotCheckedLine(LOAD_CALC_TABLE, { drug: 'Lidocaine', drugKey: 'lidocaine' })).toBeNull();
    expect(doseNotCheckedLine(null, bupivacaine)).toBeNull();
    for (const d of DRUG_LIST.filter((x) => !['lidocaine', 'bupivacaine', 'bupivacaine_heavy'].includes(x.key))) {
      expect(doseNotCheckedLine(LOAD_CALC_TABLE, { drug: d.name, drugKey: d.key })).toBeNull();
      expect(doseNotCheckedLine(STATPEARLS_TABLE, { drug: d.name, drugKey: d.key })).toBeNull();
    }
    expect(doseNotCheckedLine(LOAD_CALC_TABLE, { drug: '', drugKey: null })).toBeNull();
  });

  test('the drugs it knows are exactly the ones a published table has a row for', () => {
    const known = [...new Set(PUBLISHED_TABLES.flatMap((t) => t.rows.map((r) => r.name)))];
    const none = { id: 'own' as const, name: 'Our own table', source: '', sourceUrl: null, notes: [], rows: [] };
    for (const name of known) expect(localAnestheticWithoutRow(none, { drug: name, drugKey: null })).toBe(name);
    expect(known.sort()).toEqual(['Bupivacaine', 'Levobupivacaine', 'Lidocaine', 'Ropivacaine']);
  });

  test('our own table: a row typed for the drug is a row; without one the notice shows', () => {
    const own = activeTable({ tableId: 'own', ownRows: [{ name: 'Lidocaine', mgPerKg: '4', maxMg: '', epiMgPerKg: '', epiMaxMg: '' }] });
    expect(doseNotCheckedLine(own, { drug: 'Lidocaine', drugKey: 'lidocaine' })).toBeNull();
    expect(doseNotCheckedLine(own, bupivacaine)).toBe('The limit table in use has no row for bupivacaine. This dose is not checked.');
  });

  test('for the case: one line per such drug on the record, struck entries left out', () => {
    const doses = [
      dose('Lidocaine', 100, 'mg', '14:05', { drugKey: 'lidocaine' }),
      dose('Bupivacaine', 50, 'mg', '14:10', { drugKey: 'bupivacaine' }),
      dose('Bupivacaine, heavy', 12, 'mg', '14:12', { drugKey: 'bupivacaine_heavy' }),
      dose('Ropivacaine', 40, 'mg', '14:15', { status: 'entered_in_error' }),
      dose('Ketamine', 7, 'mg', '14:20', { drugKey: 'ketamine' }),
    ];
    expect(dosesNotCheckedLines(LOAD_CALC_TABLE, doses)).toEqual([
      'The limit table in use has no row for bupivacaine. Its doses are not checked.',
    ]);
    expect(dosesNotCheckedLines(STATPEARLS_TABLE, doses)).toEqual([]);
    expect(dosesNotCheckedLines(null, doses)).toEqual([]);
  });

  test('it changes nothing in the check itself: the same numbers with and without the notice', () => {
    const doses = [dose('Lidocaine', 100, 'mg', '14:05', { drugKey: 'lidocaine' }), dose('Bupivacaine', 50, 'mg', '14:10', { drugKey: 'bupivacaine' })];
    const check = checkCase(LOAD_CALC_TABLE, doses, 60)!;
    expect(check.drugs.map((d) => [d.key, d.givenMg])).toEqual([['lidocaine', 100]]);
    expect(check.togetherFraction).toBeNull();
  });
});
