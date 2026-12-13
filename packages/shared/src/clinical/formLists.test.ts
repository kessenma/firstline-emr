// Moved with the helpers from apps/mobile/src/utils/__tests__/patientFormListItems.test.ts.
import { describe, expect, it } from "bun:test";
import { NO_KNOWN_ALLERGIES } from "./constants";
import { validateCreateListItems } from "./api";
import {
  allergyItemsFromText,
  csvRowListItems,
  csvRowPreview,
  draftTextToFormLists,
  draftTextToListItems,
  emptyFormLists,
  formListItems,
  formListsToDraftText,
  hasListContent,
  isNoMedicationAnswer,
  isUnansweredAllergies,
  listItemsError,
  uniqueEntries,
  type FormLists,
} from "./formLists";

const lists = (over: Partial<FormLists>): FormLists => ({ ...emptyFormLists(), ...over });
const nka = expect.objectContaining({
  kind: 'allergy',
  code: NO_KNOWN_ALLERGIES.code,
  codeSystem: NO_KNOWN_ALLERGIES.codeSystem,
  text: NO_KNOWN_ALLERGIES.text,
});

describe('uniqueEntries', () => {
  it('trims, drops empties and case-folded repeats, keeps order', () => {
    expect(uniqueEntries([' Metformin ', '', 'metformin', 'Aspirin', '  '])).toEqual([
      'Metformin',
      'Aspirin',
    ]);
  });
});

describe('formListItems', () => {
  it('makes one row per entry of each kind, in the chart order', () => {
    const items = formListItems(
      lists({
        problems: ['Hypertension'],
        surgeries: ['Appendectomy'],
        familyHistory: ['Diabetes (mother)'],
        allergyAnswer: 'yes',
        allergies: ['Penicillin'],
        medicationAnswer: 'yes',
        medications: ['Metformin 500 mg', 'Aspirin'],
      }),
    );
    expect(items.map((i) => [i.kind, i.text])).toEqual([
      ['problem', 'Hypertension'],
      ['surgery', 'Appendectomy'],
      ['family_history', 'Diabetes (mother)'],
      ['allergy', 'Penicillin'],
      ['medication', 'Metformin 500 mg'],
      ['medication', 'Aspirin'],
    ]);
    expect(items.every((i) => i.status === 'active')).toBe(true);
    expect(validateCreateListItems({ items }).ok).toBe(true);
  });

  it('an empty form makes no rows', () => {
    expect(formListItems(emptyFormLists())).toEqual([]);
    expect(formListItems(lists({ problems: ['', '  '], medicationAnswer: 'yes', medications: [''] }))).toEqual([]);
  });

  it('"No allergies" is the no-known-allergies row', () => {
    expect(formListItems(lists({ allergyAnswer: 'none' }))).toEqual([nka]);
  });

  it('"No allergies" typed into the list means the same as the answer', () => {
    expect(formListItems(lists({ allergyAnswer: 'yes', allergies: ['no allergies'] }))).toEqual([nka]);
  });

  it('a real allergy wins over a typed "none"', () => {
    const items = formListItems(lists({ allergyAnswer: 'yes', allergies: ['None', 'Latex'] }));
    expect(items.map((i) => i.text)).toEqual(['Latex']);
  });

  it('entries kept while the answer is "No" or unanswered make no rows', () => {
    expect(formListItems(lists({ medicationAnswer: 'no', medications: ['Aspirin'] }))).toEqual([]);
    expect(formListItems(lists({ allergyAnswer: '', allergies: ['Latex'] }))).toEqual([]);
  });
});

describe('drafts keep text', () => {
  const full = lists({
    problems: ['Hypertension', 'Asthma'],
    surgeries: ['Appendectomy'],
    familyHistory: ['Heart disease'],
    allergyAnswer: 'yes',
    allergies: ['Penicillin'],
    medicationAnswer: 'yes',
    medications: ['Metformin 500 mg, twice daily', 'Aspirin'],
  });

  it('joins each list with newlines', () => {
    expect(formListsToDraftText(full)).toEqual({
      pmhx: 'Hypertension\nAsthma',
      pshx: 'Appendectomy',
      famhx: 'Heart disease',
      allergies: 'Penicillin',
      current_meds: 'Metformin 500 mg, twice daily\nAspirin',
    });
  });

  it('stores "No allergies" for the no-known-allergies answer and null for empty lists', () => {
    expect(formListsToDraftText(lists({ allergyAnswer: 'none' }))).toEqual({
      pmhx: null,
      pshx: null,
      famhx: null,
      allergies: 'No allergies',
      current_meds: null,
    });
  });

  it('reads back into the same lists', () => {
    expect(draftTextToFormLists(formListsToDraftText(full))).toEqual(full);
    expect(draftTextToFormLists({ allergies: 'No allergies' })).toEqual(lists({ allergyAnswer: 'none' }));
  });

  it('reads an old draft without the history columns', () => {
    expect(draftTextToFormLists({ current_meds: 'Aspirin', allergies: null })).toEqual(
      lists({ medicationAnswer: 'yes', medications: ['Aspirin'] }),
    );
  });

  it('a draft converts to the same rows as the form on publish', () => {
    expect(draftTextToListItems(formListsToDraftText(full))).toEqual(formListItems(full));
    expect(draftTextToListItems(formListsToDraftText(full))).toHaveLength(7);
  });

  it('old free text in a draft splits on newline and ";"', () => {
    expect(draftTextToListItems({ current_meds: 'Ibuprofen; Paracetamol\nAspirin' }).map((i) => i.text)).toEqual([
      'Ibuprofen',
      'Paracetamol',
      'Aspirin',
    ]);
  });

  it('hasListContent sees any filled list', () => {
    expect(hasListContent(emptyFormLists())).toBe(false);
    expect(hasListContent(lists({ familyHistory: ['Asthma'] }))).toBe(true);
    expect(hasListContent(lists({ allergyAnswer: 'none' }))).toBe(true);
  });
});

describe('allergyItemsFromText', () => {
  it.each(['No allergies', 'none', 'NKA', 'no known allergies'])('%s → no-known-allergies row', (cell) => {
    expect(allergyItemsFromText(cell)).toEqual([nka]);
  });

  it('empty → no rows', () => {
    expect(allergyItemsFromText('')).toEqual([]);
    expect(allergyItemsFromText(null)).toEqual([]);
  });
});

describe('csvRowListItems', () => {
  it('a cell with two medicines split on ";" gives two rows', () => {
    expect(csvRowListItems({ currentMeds: 'Ibuprofen; Paracetamol', allergies: '' })).toEqual([
      { kind: 'medication', text: 'Ibuprofen', status: 'active' },
      { kind: 'medication', text: 'Paracetamol', status: 'active' },
    ]);
  });

  it('empty cells make no rows (no "Unknown" allergy)', () => {
    expect(csvRowListItems({ currentMeds: '', allergies: '' })).toEqual([]);
    expect(csvRowListItems({})).toEqual([]);
  });

  it.each(['None', 'none', 'N/A', '-'])('"%s" in medicines makes no row', (cell) => {
    expect(csvRowListItems({ currentMeds: cell })).toEqual([]);
  });

  it('"No allergies" is the no-known-allergies row', () => {
    expect(csvRowListItems({ allergies: 'No allergies' })).toEqual([nka]);
  });

  it('"Unknown" (what old phone builds wrote for an empty cell) makes no allergy row', () => {
    expect(csvRowListItems({ allergies: 'Unknown' })).toEqual([]);
    expect(csvRowListItems({ allergies: ' unknown ' })).toEqual([]);
    expect(csvRowListItems({ allergies: 'Unknown; Latex' }).map((i) => i.text)).toEqual(['Unknown', 'Latex']);
  });

  it('the whole-cell answers are exported for the server bridge', () => {
    expect(isNoMedicationAnswer('None')).toBe(true);
    expect(isNoMedicationAnswer('Aspirin')).toBe(false);
    expect(isNoMedicationAnswer(null)).toBe(false);
    expect(isUnansweredAllergies('UNKNOWN')).toBe(true);
    expect(isUnansweredAllergies('None')).toBe(false);
    expect(isUnansweredAllergies(undefined)).toBe(false);
  });

  it('"No allergies; Penicillin" keeps the allergy and drops the "no"', () => {
    expect(csvRowListItems({ allergies: 'No allergies; Penicillin' })).toEqual([
      { kind: 'allergy', text: 'Penicillin', status: 'active' },
    ]);
  });

  it('previews what the row creates', () => {
    expect(csvRowPreview({ currentMeds: 'Ibuprofen; Paracetamol', allergies: 'nkda' })).toEqual({
      medicines: 'Ibuprofen; Paracetamol',
      allergies: 'No known allergies',
    });
    expect(csvRowPreview({ currentMeds: 'None', allergies: '' })).toEqual({ medicines: '', allergies: '' });
  });
});

describe('listItemsError', () => {
  it('null for valid or no items', () => {
    expect(listItemsError([])).toBeNull();
    expect(listItemsError([{ kind: 'problem', text: 'Asthma' }])).toBeNull();
  });

  it('reports what the API would refuse', () => {
    expect(listItemsError([{ kind: 'problem', text: 'x'.repeat(2001) }])).toMatch(/text/);
  });
});
