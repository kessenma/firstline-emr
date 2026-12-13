// Moved with the helpers from apps/mobile/src/utils/__tests__/patientFormListItems.test.ts.
import { describe, expect, it } from "bun:test";
import { NO_KNOWN_ALLERGIES } from "./constants";
import { validateCreateListItems } from "./api";
import {
  CSV_LIST_COLUMNS,
  CSV_OPTIONAL_LIST_COLUMNS,
  allergyItemsFromText,
  csvListCells,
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
      problems: '',
      surgeries: '',
      familyHistory: '',
      medicines: 'Ibuprofen; Paracetamol',
      allergies: 'No known allergies',
    });
    expect(csvRowPreview({ currentMeds: 'None', allergies: '' })).toMatchObject({ medicines: '', allergies: '' });
    expect(csvRowPreview({ problems: 'Asthma; Gout', familyHistory: 'Diabetes (father)' })).toMatchObject({
      problems: 'Asthma; Gout',
      surgeries: '',
      familyHistory: 'Diabetes (father)',
    });
  });

  it('problems, surgeries and family history cells split like medicines, in chart order (Q67)', () => {
    expect(
      csvRowListItems({
        problems: 'Asthma; Type 2 diabetes',
        surgeries: 'Appendectomy',
        familyHistory: 'Diabetes (father)\nHypertension (mother)',
        currentMeds: 'Ibuprofen',
        allergies: 'Penicillin',
      }),
    ).toEqual([
      { kind: 'problem', text: 'Asthma', status: 'active' },
      { kind: 'problem', text: 'Type 2 diabetes', status: 'active' },
      { kind: 'surgery', text: 'Appendectomy', status: 'active' },
      { kind: 'family_history', text: 'Diabetes (father)', status: 'active' },
      { kind: 'family_history', text: 'Hypertension (mother)', status: 'active' },
      { kind: 'allergy', text: 'Penicillin', status: 'active' },
      { kind: 'medication', text: 'Ibuprofen', status: 'active' },
    ]);
  });

  it.each(['', 'None', 'n/a', '-'])('a history cell of "%s" makes no row', (cell) => {
    expect(csvRowListItems({ problems: cell, surgeries: cell, familyHistory: cell })).toEqual([]);
  });

  it('the same row from the web and phone forms and from the CSV gives the same items', () => {
    const fromCsv = csvRowListItems({ problems: 'Asthma', surgeries: 'Appendectomy', familyHistory: 'Gout' });
    const fromForm = formListItems(lists({ problems: ['Asthma'], surgeries: ['Appendectomy'], familyHistory: ['Gout'] }));
    expect(fromCsv).toEqual(fromForm);
  });

  it('csvListCells reads the five columns; missing ones are empty', () => {
    expect(csvListCells({ problems: 'Asthma', currentMeds: 'A', firstName: 'X' })).toEqual({
      problems: 'Asthma',
      surgeries: '',
      familyHistory: '',
      currentMeds: 'A',
      allergies: '',
    });
    expect([...CSV_OPTIONAL_LIST_COLUMNS]).toEqual(['problems', 'surgeries', 'familyHistory']);
    expect(CSV_LIST_COLUMNS.filter((c) => !(CSV_OPTIONAL_LIST_COLUMNS as readonly string[]).includes(c))).toEqual([
      'currentMeds',
      'allergies',
    ]);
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
