// The pure parts of the four fixes of package F1 (utils/anesthesia: lists.ts, running.ts,
// doseForm.ts, keyboard.ts): an antibiotic the organization marked counts, a correction's form
// leaves out the entry it replaces, and where a form sits against the keyboard.
// Made-up drugs and numbers only: a number here stands for "what someone typed".
import {
  DRUG_LIST,
  LOAD_CALC_TABLE,
  overLimitQuestion,
  perKgText,
  percentOf,
  previewCheck,
  templateByKey,
  totalForDrug,
} from '@firstline/shared/anesthesia';
import { anesCase, at, dose, event, reading, record } from '@firstline/shared/anesthesia/testing';
import { dosesCounted, replacedDose } from '../anesthesia/doseForm';
import { REVEAL_MARGIN, fieldWithButton, keyboardOverlap, revealOffset } from '../anesthesia/keyboard';
import { BUILT_IN_LISTS, drugMarksFromRows, resolveLists } from '../anesthesia/lists';
import { runningNow } from '../anesthesia/running';

describe('the marks of the drug list in use', () => {
  const ownRows = [
    { id: 'd1', key: 'samplecillin', name: 'Samplecillin', unit: 'g', route: 'IV', antibiotic: 1, active: 1, position: 1 },
    { id: 'd2', key: 'keta', name: 'Ketamine', unit: 'mg', route: 'IV', antibiotic: 0, controlled: 1, active: 1, position: 2 },
    { id: 'd3', key: 'old_abx', name: 'Old antibiotic', unit: 'g', route: 'IV', antibiotic: true, active: 0, position: 3 },
    { id: 'd4', name: 'No key', unit: 'g', route: 'IV', antibiotic: 1, active: 1 },
  ];

  test('no list of its own: the built-in drafts, with the built-in Antibiotic marked', () => {
    expect(BUILT_IN_LISTS.drugMarks).toBe(DRUG_LIST);
    expect(resolveLists([], undefined).drugMarks).toBe(DRUG_LIST);
    expect(BUILT_IN_LISTS.drugMarks.filter((d) => d.antibiotic).map((d) => d.key)).toEqual(['antibiotic']);
  });

  test('its own list: every row with a key, retired ones too, each with its mark', () => {
    expect(drugMarksFromRows(ownRows)).toEqual([
      { key: 'samplecillin', antibiotic: true },
      { key: 'keta', antibiotic: false },
      { key: 'old_abx', antibiotic: true },
    ]);
    const lists = resolveLists([], ownRows);
    expect(lists.drugMarks).toEqual(drugMarksFromRows(ownRows));
    // The pick list itself still offers active drugs only.
    expect(lists.drugs.map((d) => d.key)).toEqual(['samplecillin', 'keta']);
    expect(drugMarksFromRows(undefined)).toEqual([]);
  });

  test('the handover summary stops reminding once an organization-marked antibiotic is charted', () => {
    const lists = resolveLists([], ownRows);
    const running = (doses: ReturnType<typeof dose>[]) =>
      runningNow({
        anesCase: anesCase({ technique: 'Spinal' }),
        template: templateByKey('spinal')!,
        record: record({ events: [event('anesthesia_start', '14:00')], readings: [reading('14:18')], doses }),
        drugs: lists.drugMarks,
        nowMs: at('14:20'),
      }).reminders;
    expect(running([])).toEqual(['Antibiotic not charted yet']);
    expect(running([dose('Samplecillin', 2, 'g', '14:05', { drugKey: 'samplecillin' })])).toEqual([]);
    // Typed free: no drug key, so the app cannot know it was an antibiotic.
    expect(running([dose('Samplecillin', 2, 'g', '14:05')])).toEqual(['Antibiotic not charted yet']);
    // A drug since retired from the list still counts for the dose charted from it.
    expect(running([dose('Old antibiotic', 1, 'g', '14:05', { drugKey: 'old_abx' })])).toEqual([]);
    // The built-in button still counts.
    expect(running([dose('Antibiotic: cefazolin', 1, 'g', '14:05', { drugKey: 'antibiotic' })])).toEqual([]);
  });
});

describe('a correction leaves the entry it replaces out of the sums', () => {
  const wrong = dose('Antibiotic: Cefazolin', 11, 'g', '14:05', { id: 'dose-wrong', drugKey: 'antibiotic' });
  const earlier = dose('Antibiotic: Cefazolin', 1, 'g', '13:40', { id: 'dose-earlier', drugKey: 'antibiotic' });
  const antibiotic = { drug: 'Antibiotic', drugKey: 'antibiotic' };

  test('the total: an 11 g slip being corrected does not show as given', () => {
    // As the form was: the slip counted until the new entry was saved.
    expect(totalForDrug([wrong], antibiotic)).toBe('11 g');
    expect(totalForDrug(dosesCounted([wrong], 'dose-wrong'), antibiotic)).toBe('');
    expect(totalForDrug(dosesCounted([earlier, wrong], 'dose-wrong'), antibiotic)).toBe('1 g');
    // Not a correction: everything counts, and the list is handed back as it is.
    const all = [earlier, wrong];
    expect(dosesCounted(all, null)).toBe(all);
    expect(dosesCounted(all, undefined)).toBe(all);
    expect(dosesCounted(all, '')).toBe(all);
    expect(totalForDrug(dosesCounted(all, 'someone-else'), antibiotic)).toBe('12 g');
    // The record's own list is not changed.
    expect(all).toHaveLength(2);
  });

  test('the entry being replaced can be named on the form', () => {
    expect(replacedDose([earlier, wrong], 'dose-wrong')).toBe(wrong);
    expect(replacedDose([earlier, wrong], null)).toBeUndefined();
    expect(replacedDose([earlier], 'dose-wrong')).toBeUndefined();
  });

  test('per kg is the typed dose over the weight: the replaced entry was never part of it', () => {
    expect(perKgText(1, 'g', 50)).toBe('0.02 g per kg');
    // 11 g / 50 kg would read 0.22: the slip is not added to the dose being typed.
    expect(perKgText(1, 'g', 50)).not.toBe(perKgText(11 + 1, 'g', 50));
  });

  test('the limit check: only what stays on the record is added to the dose being typed', () => {
    const slip = dose('Lidocaine', 200, 'mg', '14:05', { id: 'la-wrong', drugKey: 'lidocaine', route: 'Local' });
    const kept = dose('Lidocaine', 40, 'mg', '13:50', { id: 'la-kept', drugKey: 'lidocaine', route: 'Local' });
    const typing = { drug: 'Lidocaine', drugKey: 'lidocaine', dose: 20, unit: 'mg', withEpinephrine: false };
    const percent = (doses: readonly (typeof slip)[]) => {
      const fraction = previewCheck(LOAD_CALC_TABLE, doses, typing, 60)?.drug.fraction ?? null;
      return fraction === null ? null : percentOf(fraction);
    };
    // 60 kg, 3 mg per kg: the limit is 180 mg. With the slip counted, 20 mg reads as 260 of 180.
    expect(percent([kept, slip])).toBe(145);
    expect(percent(dosesCounted([kept, slip], 'la-wrong'))).toBe(33);
    expect(previewCheck(LOAD_CALC_TABLE, dosesCounted([kept, slip], 'la-wrong'), typing, 60)?.drug.givenMg).toBe(60);
    // And "Save anyway?" is asked only when what stays on the record passes the limit.
    expect(overLimitQuestion(LOAD_CALC_TABLE, [kept, slip], typing, 60)).not.toBeNull();
    expect(overLimitQuestion(LOAD_CALC_TABLE, dosesCounted([kept, slip], 'la-wrong'), typing, 60)).toBeNull();
  });
});

describe('a form against the keyboard', () => {
  test('how much of the form the keyboard covers', () => {
    // A form from y 120 to 840 on a screen whose keyboard top is at 538.
    expect(keyboardOverlap({ y: 120, height: 720 }, 538)).toBe(302);
    // Hidden, or below the form (the system resized the window around it): nothing to add.
    expect(keyboardOverlap({ y: 120, height: 720 }, null)).toBe(0);
    expect(keyboardOverlap({ y: 120, height: 400 }, 538)).toBe(0);
    expect(keyboardOverlap({ y: 120, height: 418 }, 538)).toBe(0);
    expect(keyboardOverlap({ y: Number.NaN, height: 400 }, 538)).toBe(0);
  });

  const view = { y: 200, height: 300 }; // visible from 200 to 500

  test('a field in sight is left where it is', () => {
    expect(revealOffset({ view, field: { y: 260, height: 48 }, offset: 80 })).toBeNull();
    expect(revealOffset({ view, field: { y: 200 + REVEAL_MARGIN, height: 300 - 2 * REVEAL_MARGIN }, offset: 80 })).toBeNull();
  });

  test('a field under the visible part is brought up until its bottom shows', () => {
    // Bottom at 560, visible bottom less the margin is 488: scroll 72 further.
    expect(revealOffset({ view, field: { y: 512, height: 48 }, offset: 80 })).toBe(152);
  });

  test('a field above the visible part is brought down to the top', () => {
    // Top at 150, visible top plus the margin is 212: scroll back 62.
    expect(revealOffset({ view, field: { y: 150, height: 48 }, offset: 80 })).toBe(18);
    expect(revealOffset({ view, field: { y: 100, height: 48 }, offset: 20 })).toBe(0);
  });

  test('something taller than the visible part shows its top, where the typing is', () => {
    // 400 high from 300: bringing the bottom up fully would push the top out, so the top wins.
    expect(revealOffset({ view, field: { y: 300, height: 400 }, offset: 0 })).toBe(88);
  });

  test('a field with the button under it is revealed down to the button', () => {
    const field = { y: 380, height: 72 };
    const holder = { y: 300, height: 260 }; // the box ends at 560, with Save in it
    expect(fieldWithButton(field, holder)).toEqual({ y: 380, height: 180 });
    expect(fieldWithButton(field, null)).toBe(field);
    // The field alone is in sight (bottom 452), but the button is not: scroll 72 for it.
    expect(revealOffset({ view, field, offset: 0 })).toBeNull();
    expect(revealOffset({ view, field: fieldWithButton(field, holder), offset: 0 })).toBe(72);
  });

  test('nothing measurable: no scroll', () => {
    expect(revealOffset({ view: { y: 0, height: 0 }, field: { y: 10, height: 10 }, offset: 0 })).toBeNull();
    expect(revealOffset({ view, field: { y: Number.NaN, height: 10 }, offset: 0 })).toBeNull();
  });
});
